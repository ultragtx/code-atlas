"""Tutor CLI backends: how to launch each agent CLI and read its streaming output.

Each backend turns the CLI's own stream into a few normalized events so the server
does not care which agent answers:

- ``("session", id)``  conversation / session id to resume later
- ``("model", id)``    model that actually served the turn
- ``("delta", text)``  answer text chunk
- ``("break", None)``  a new answer message starts (after tool use); separate paragraphs
- ``("tool", name)``   the agent started a tool call
- ``("final", text, ok)`` end of turn: full answer text (if any) and success flag
- ``("log", line)``    unparsed output, kept for error reports
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

EFFORT_LEVELS = ("low", "medium", "high", "xhigh", "max")
_MODEL_ID_RE = re.compile(r"[A-Za-z0-9._\[\]-]+")
_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")

Event = tuple[Any, ...]


def _which(name: str) -> str | None:
    return shutil.which(name) or (str(p) if (p := Path.home() / ".local/bin" / name).is_file() else None)


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


class Backend:
    id = ""
    label = ""

    def executable(self) -> str | None:
        return _which(self.id)

    def available(self) -> bool:
        return self.executable() is not None

    def models(self, force: bool = False) -> list[dict[str, str]]:
        """Selectable models; ``force`` may run a slow refresh."""
        return []

    def cached_models(self) -> list[dict[str, str]]:
        """Models known right now, never blocking."""
        return self.models()

    def cli_default_model(self) -> str | None:
        return None

    def model_label(self, model_id: str | None) -> str | None:
        if not model_id:
            return None
        return next((m["label"] for m in self.cached_models() if m["id"] == model_id), model_id)

    def command(self, *, prompt: str, cid: str | None, model: str | None, effort: str | None, site_dir: Path) -> tuple[list[str], str | None]:
        """argv and optional stdin text for one turn."""
        raise NotImplementedError

    def parse(self, line: str) -> Iterator[Event]:
        raise NotImplementedError

    def served_model(self, cid: str | None) -> str | None:
        """Model that served the last turn, when the stream did not say."""
        return None

    def describe(self) -> dict[str, Any]:
        default = self.cli_default_model()
        return {
            "id": self.id,
            "label": self.label,
            "available": self.available(),
            "models": self.cached_models(),
            "cli_default": default,
            "cli_default_label": self.model_label(default),
        }


class ClaudeBackend(Backend):
    """Claude Code (`claude -p`). Read-only is enforced by tool permissions, not just the prompt."""

    id = "claude"
    label = "Claude"
    MODELS = [
        {"id": "fable", "label": "Fable (latest)"},
        {"id": "opus", "label": "Opus (latest)"},
        {"id": "sonnet", "label": "Sonnet (latest)"},
        {"id": "haiku", "label": "Haiku (latest)"},
    ]
    READ_TOOLS = "Read,Grep,Glob"
    DENIED_TOOLS = "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch"

    def models(self, force: bool = False) -> list[dict[str, str]]:
        return list(self.MODELS)

    def cli_default_model(self) -> str | None:
        val = _read_json(Path.home() / ".claude" / "settings.json").get("model")
        return val.strip() if isinstance(val, str) and val.strip() else None

    def command(self, *, prompt, cid, model, effort, site_dir):
        cmd = [
            self.executable() or "claude",
            "-p",
            "--output-format", "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--permission-mode", "dontAsk",
            "--allowedTools", self.READ_TOOLS,
            "--disallowedTools", self.DENIED_TOOLS,
            "--disable-slash-commands",
            "--strict-mcp-config",
            "--add-dir", str(site_dir),
        ]
        if cid:
            cmd += ["--resume", cid]
        if model:
            cmd += ["--model", model]
        if effort:
            cmd += ["--effort", effort]
        return cmd, prompt

    def __init__(self) -> None:
        self._open_block = None  # type of the content block being streamed
        self._text_seen = False

    def parse(self, line):
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            yield ("log", line)
            return
        kind = ev.get("type")
        if kind == "system" and ev.get("subtype") == "init":
            if ev.get("session_id"):
                yield ("session", ev["session_id"])
            if ev.get("model"):
                yield ("model", ev["model"])
        elif kind == "stream_event":
            se = ev.get("event") or {}
            st = se.get("type")
            if st == "content_block_start":
                block = se.get("content_block") or {}
                self._open_block = block.get("type")
                if block.get("type") == "tool_use":
                    yield ("tool", block.get("name") or "tool")
                elif block.get("type") == "text" and self._text_seen:
                    yield ("break", None)
            elif st == "content_block_delta":
                delta = se.get("delta") or {}
                if delta.get("type") == "text_delta" and delta.get("text"):
                    self._text_seen = True
                    yield ("delta", delta["text"])
        elif kind == "result":
            if ev.get("session_id"):
                yield ("session", ev["session_id"])
            ok = ev.get("subtype") == "success" and not ev.get("is_error")
            yield ("final", ev.get("result") if isinstance(ev.get("result"), str) else None, ok, ev.get("subtype"))


class AgyBackend(Backend):
    """Antigravity CLI (`agy`)."""

    id = "agy"
    label = "agy"
    HOME = Path.home() / ".gemini" / "antigravity-cli"

    _models_lock = threading.Lock()
    _models_cache: list[dict[str, str]] = []  # shared across instances; `agy models` takes seconds

    def models(self, force: bool = False) -> list[dict[str, str]]:
        cached = self.cached_models()
        return self.fetch_models() if force or not cached else cached

    def cached_models(self) -> list[dict[str, str]]:
        with self._models_lock:
            return list(AgyBackend._models_cache)

    def fetch_models(self) -> list[dict[str, str]]:
        agy = self.executable()
        if not agy:
            return []
        try:
            out = subprocess.check_output([agy, "models"], stdin=subprocess.DEVNULL, stderr=subprocess.STDOUT, text=True, timeout=45)
        except Exception as exc:  # noqa: BLE001
            print(f"[code-atlas] agy models skipped/failed: {exc}", flush=True)
            return self.cached_models()
        parsed: list[dict[str, str]] = []
        for raw_line in out.splitlines():
            seg = _ANSI_RE.sub("", raw_line).strip()
            if not seg or "Fetching available models" in seg or seg.startswith(("ERROR:", "I1", "E1", "W1")):
                continue
            parts = seg.split(None, 1)
            if "-" in parts[0] and re.fullmatch(r"[a-z0-9][a-z0-9._-]+", parts[0]) and all(m["id"] != parts[0] for m in parsed):
                parsed.append({"id": parts[0], "label": parts[1].strip() if len(parts) == 2 else parts[0]})
        if parsed:
            with self._models_lock:
                AgyBackend._models_cache = parsed
            print(f"[code-atlas] cached {len(parsed)} models from agy", flush=True)
        return self.cached_models()

    def cli_default_model(self) -> str | None:
        cfg = _read_json(self.HOME / "settings.json")
        for key in ("model", "defaultModel", "selectedModel", "modelSelection"):
            val = cfg.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
        return None

    def command(self, *, prompt, cid, model, effort, site_dir):
        cmd = [self.executable() or "agy", "--output-format", "stream-json", "--disable-slash-commands", "--add-dir", str(site_dir)]
        if cid:
            cmd += ["--conversation", cid]
        if model:
            cmd += ["--model", model]
        if effort:
            cmd += ["--effort", effort]
        cmd.append("-p=" + prompt)
        return cmd, None

    def __init__(self) -> None:
        self._last_step = None
        self._text_seen = False

    def parse(self, line):
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            yield ("log", line[:500])
            return
        kind = ev.get("event")
        if kind == "init" and ev.get("conversation_id"):
            yield ("session", ev["conversation_id"])
        elif kind == "step_update":
            su = ev.get("step_update", {})
            stype, delta = su.get("step_type"), su.get("text_delta")
            if stype == "agent_response" and delta:
                if self._text_seen and self._last_step not in (None, "agent_response"):
                    yield ("break", None)
                self._text_seen = True
                yield ("delta", delta)
            elif stype and stype not in ("user_input", "agent_response") and su.get("state") == "ACTIVE":
                yield ("tool", stype)
            if stype:
                self._last_step = stype
        elif kind == "result":
            res = ev.get("result", {})
            if res.get("conversation_id"):
                yield ("session", res["conversation_id"])
            yield ("final", res.get("response"), res.get("status") == "SUCCESS", res.get("status"))

    def served_model(self, cid):
        if not cid:
            return None
        tp = self.HOME / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
        try:
            lines = tp.read_text(encoding="utf-8").splitlines()
        except OSError:
            return None
        for raw in reversed(lines[-12:]):
            try:
                step = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if step.get("type") == "PLANNER_RESPONSE" and step.get("model"):
                return str(step["model"])
        return None


BACKENDS: dict[str, type[Backend]] = {"claude": ClaudeBackend, "agy": AgyBackend}
DEFAULT_BACKEND = "claude"


def get_backend(backend_id: str | None) -> Backend:
    """A fresh backend instance (parsers keep per-turn state)."""
    return BACKENDS.get(backend_id or "", BACKENDS[DEFAULT_BACKEND])()


def resolve_default_backend(preferred: str | None = None) -> str:
    """Site/global preference, falling back to whichever CLI is installed."""
    order = [b for b in (preferred, DEFAULT_BACKEND, *BACKENDS) if b in BACKENDS]
    for bid in order:
        if get_backend(bid).available():
            return bid
    return order[0]


def valid_model(model: str | None) -> str | None:
    model = (model or "").strip()
    return model if model and _MODEL_ID_RE.fullmatch(model) else None
