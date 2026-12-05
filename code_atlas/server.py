"""Config-driven Code Atlas HTTP + SSE Server (Engine/Content Decoupled)."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
import uuid
from dataclasses import dataclass, field
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from code_atlas.i18n import Translator, inject_web_i18n
from code_atlas.inspector import iter_repo_files, parse_python_symbols
from code_atlas.validator import RE_BLOCK, normalize_file_entry

WEB_DIR = Path(__file__).resolve().parent / "web"
AGY_DIR = Path.home() / ".gemini" / "antigravity-cli"
AGY_SETTINGS = AGY_DIR / "settings.json"
AGY_BRAIN = AGY_DIR / "brain"

_ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}
_WILDCARD_BINDS = {"", "0.0.0.0", "::"}
_models_lock = threading.Lock()
_models_cache: list[dict[str, str]] = []


def detect_git_commit(repo: Path) -> str:
    try:
        return subprocess.check_output(
            ["git", "-C", str(repo), "rev-parse", "--short", "HEAD"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=3,
        ).strip()
    except Exception:  # noqa: BLE001
        return "HEAD"


def fetch_agy_models(force: bool = False) -> list[dict[str, str]]:
    global _models_cache
    with _models_lock:
        if _models_cache and not force:
            return list(_models_cache)
    agy = shutil.which("agy") or str(Path.home() / ".local/bin/agy")
    try:
        out = subprocess.check_output(
            [agy, "models"], stdin=subprocess.DEVNULL, stderr=subprocess.STDOUT, text=True, timeout=45
        )
    except Exception as exc:  # noqa: BLE001
        print(f"[code-atlas] fetch_agy_models skipped/failed: {exc}", flush=True)
        return list(_models_cache)
    parsed: list[dict[str, str]] = []
    seen: set[str] = set()
    for raw_line in out.splitlines():
        seg = _ANSI_RE.sub("", raw_line).strip()
        if not seg or "Fetching available models" in seg or seg.startswith(("ERROR:", "I1", "E1", "W1")):
            continue
        parts = seg.split(None, 1)
        if len(parts) >= 1 and "-" in parts[0] and re.fullmatch(r"[a-z0-9][a-z0-9._-]+", parts[0]):
            mid = parts[0]
            label = parts[1].strip() if len(parts) == 2 else mid
            if mid not in seen:
                seen.add(mid)
                parsed.append({"id": mid, "label": label})
    if parsed:
        with _models_lock:
            _models_cache = parsed
        print(f"[code-atlas] cached {len(parsed)} models from agy", flush=True)
    return list(_models_cache)


def model_label_of(model_id: str | None) -> str | None:
    if not model_id:
        return None
    for m in _models_cache:
        if m["id"] == model_id:
            return m["label"]
    return model_id


def read_cli_default_model() -> str | None:
    try:
        cfg = json.loads(AGY_SETTINGS.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None
    for key in ("model", "defaultModel", "selectedModel", "modelSelection"):
        val = cfg.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def detect_turn_model(cid: str | None) -> str | None:
    if not cid:
        return None
    tp = AGY_BRAIN / cid / ".system_generated" / "logs" / "transcript.jsonl"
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


def _hostname(netloc: str | None) -> str:
    """Host part of a ``Host`` header / URL netloc, lower-cased, without port or IPv6 brackets."""
    value = (netloc or "").strip().lower()
    if value.startswith("["):
        return value[1 : value.find("]")]
    return value.rsplit(":", 1)[0] if value.count(":") == 1 else value


def parse_annotation_blocks(ann_text: str) -> list[dict]:
    blocks: list[dict] = []
    cur: dict | None = None
    in_fence = False
    for raw in ann_text.splitlines():
        if raw.lstrip().startswith("```"):
            in_fence = not in_fence
        m = (not in_fence) and RE_BLOCK.match(raw)
        if m:
            cur = {
                "start": int(m.group(1)),
                "end": int(m.group(2) or m.group(1)),
                "title": m.group(3).strip(),
                "lines": [],
            }
            blocks.append(cur)
            continue
        if cur is not None:
            cur["lines"].append(raw)
    for b in blocks:
        b["body"] = "\n".join(b.pop("lines")).strip()
    return blocks


@dataclass
class SiteContext:
    cfg_path: Path
    site_dir: Path = field(init=False)
    cfg: dict = field(default_factory=dict, init=False)
    repo: Path = field(init=False)
    ann_dir: Path = field(init=False)
    viz_dir: Path = field(init=False)
    demos_dir: Path = field(init=False)
    data_dir: Path = field(init=False)
    state_file: Path = field(init=False)
    history_file: Path = field(init=False)
    commit_sha: str = field(default="HEAD", init=False)
    tr: Translator = field(init=False)
    manifest_files: dict[str, dict] = field(default_factory=dict, init=False)
    repo_index: list[str] = field(default_factory=list, init=False)
    state_lock: threading.Lock = field(default_factory=threading.Lock, init=False)
    ask_lock: threading.Lock = field(default_factory=threading.Lock, init=False)
    index_lock: threading.Lock = field(default_factory=threading.Lock, init=False)

    def __post_init__(self) -> None:
        self.cfg_path = self.cfg_path.expanduser().resolve()
        self.site_dir = self.cfg_path.parent
        self.reload()

    def reload(self) -> None:
        self.cfg = json.loads(self.cfg_path.read_text(encoding="utf-8"))
        self.tr = Translator.for_site(self.cfg)
        raw_repo = Path(self.cfg["repo_path"]).expanduser()
        self.repo = (self.site_dir / raw_repo).resolve() if not raw_repo.is_absolute() else raw_repo.resolve()
        self.ann_dir = self.site_dir / self.cfg.get("annotations_dir", "annotations")
        self.viz_dir = self.site_dir / self.cfg.get("visuals_dir", "visuals")
        self.demos_dir = self.site_dir / self.cfg.get("demos_dir", "demos")
        self.data_dir = self.site_dir / self.cfg.get("data_dir", "data")
        self.state_file = self.data_dir / "tutor_state.json"
        self.history_file = self.data_dir / "qa_history.jsonl"
        c = str(self.cfg.get("commit") or "auto").strip()
        self.commit_sha = detect_git_commit(self.repo) if c in ("", "auto") else c

        mfiles: dict[str, dict] = {}
        for ch in self.cfg.get("chapters", []):
            ch_slice = ch.get("slice")
            for raw_f in ch.get("files", []):
                norm = normalize_file_entry(raw_f, default_slice=ch_slice)
                p = norm["path"]
                if p not in mfiles:
                    mfiles[p] = norm
                elif norm.get("focus") and mfiles[p].get("focus"):
                    mfiles[p]["focus"] = list(mfiles[p]["focus"]) + list(norm["focus"])
        self.manifest_files = mfiles

    def get_repo_index(self) -> list[str]:
        with self.index_lock:
            if not self.repo_index:
                self.repo_index = [p.relative_to(self.repo).as_posix() for p in iter_repo_files(self.repo)]
            return self.repo_index

    def resolve_repo_path(self, raw_rel: str) -> tuple[str, Path] | None:
        cleaned = raw_rel.strip().lstrip("/")
        if not cleaned:
            return None
        direct = (self.repo / cleaned).resolve()
        if direct.is_relative_to(self.repo) and direct.is_file() and direct.stat().st_size < 3_500_000:
            return direct.relative_to(self.repo).as_posix(), direct
        # Fallback: suffix match against manifest files first, then repo index
        for mf in self.manifest_files:
            if mf.endswith("/" + cleaned) or mf == cleaned:
                p = (self.repo / mf).resolve()
                if p.is_file():
                    return mf, p
        for rf in self.get_repo_index():
            if rf.endswith("/" + cleaned) or rf == cleaned:
                p = (self.repo / rf).resolve()
                if p.is_file():
                    return rf, p
        return None

    def load_state(self) -> dict:
        try:
            return json.loads(self.state_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}

    def save_state(self, state: dict) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    def append_history(self, record: dict) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        with self.history_file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

    def read_history(self, file_filter: str | None = None) -> list[dict]:
        if not self.history_file.exists():
            return []
        out = []
        for line in self.history_file.read_text(encoding="utf-8").splitlines():
            try:
                rec = json.loads(line)
            except json.JSONDecodeError:
                continue
            if file_filter is None or rec.get("file") == file_filter:
                out.append(rec)
        return out

    def build_manifest_payload(self) -> dict:
        self.reload()
        chapters = []
        for ch in self.cfg.get("chapters", []):
            ch_slice = ch.get("slice")
            files = []
            for raw_f in ch.get("files", []):
                norm = normalize_file_entry(raw_f, default_slice=ch_slice)
                f_rel = norm["path"]
                src = self.repo / f_rel
                ann = self.ann_dir / f"{f_rel}.md"
                n_lines = len(src.read_text(encoding="utf-8", errors="replace").splitlines()) if src.is_file() else 0
                files.append(
                    {
                        "path": f_rel,
                        "lines": n_lines,
                        "annotated": ann.is_file() and ann.stat().st_size > 0,
                        "focus": norm.get("focus"),
                        "note": norm.get("note", ""),
                        "slice": norm.get("slice"),
                        "mode": norm.get("mode") or ("sliced" if norm.get("focus") else self.cfg.get("mode", "full")),
                    }
                )
            chapters.append({**ch, "files": files})

        wiki_items = []
        for w in self.cfg.get("wiki", []):
            wp = self.site_dir / w.get("file", "")
            wiki_items.append(
                {
                    "id": w["id"],
                    "title": w["title"],
                    "subtitle": w.get("subtitle", ""),
                    "badge": w.get("badge", ""),
                    "slice": w.get("slice"),
                    "exists": wp.is_file(),
                }
            )

        ov_path = self.site_dir / self.cfg.get("overview_file", "overview.md")
        ov_md = ov_path.read_text(encoding="utf-8") if ov_path.is_file() else ""
        return {
            "schema_version": 2,
            "static_mode": False,
            "lang": self.tr.lang,
            "i18n": self.tr.web_payload(),
            "mode": self.cfg.get("mode", "full"),
            "title": self.cfg.get("title") or self.tr.t("site.title", brand=self.repo.name),
            "brand_main": self.cfg.get("brand_main") or self.repo.name,
            "brand_sub": self.cfg.get("brand_sub") or self.tr.t("site.brand_sub"),
            "repo_name": self.repo.name,
            "commit": self.commit_sha,
            "overview_md": ov_md,
            "slices": self.cfg.get("slices", []),
            "wiki": wiki_items,
            "chapters": chapters,
        }

    def build_auto_site_index(self) -> str:
        t = self.tr.t
        lines = [t("tutor.site_index_hdr", dir=self.site_dir)]
        if self.cfg.get("wiki"):
            lines.append(t("tutor.site_index_wiki"))
            for w in self.cfg["wiki"]:
                lines.append(
                    t("tutor.site_index_wiki_item", file=w.get("file"), title=w.get("title"), subtitle=w.get("subtitle", ""))
                )
        if self.cfg.get("chapters"):
            lines.append(t("tutor.site_index_chapters"))
            for ch in self.cfg["chapters"]:
                f_list = [f["path"] if isinstance(f, dict) else f for f in ch.get("files", [])]
                lines.append(t("tutor.site_index_chapter_item", title=ch.get("title"), files=", ".join(f_list[:8])))
        return "\n".join(lines)

    def load_atlas_context(self) -> str:
        ctx_name = self.cfg.get("context_file", "atlas_context.md")
        ctx_p = self.site_dir / ctx_name
        if ctx_p.is_file():
            txt = ctx_p.read_text(encoding="utf-8").strip()
            if txt:
                return txt[:9500]
        return self.build_auto_site_index()

    def build_preamble(self) -> str:
        persona = self.cfg.get("tutor") or {}
        t = self.tr.t
        return t(
            "tutor.preamble",
            role=persona.get("role") or t("tutor.role"),
            title=self.cfg.get("title") or self.repo.name,
            repo=self.repo,
            commit=self.commit_sha,
            site_dir=self.site_dir,
            profile=persona.get("reader_profile") or t("tutor.reader_profile"),
            anchor=persona.get("example_anchor") or t("tutor.example_anchor"),
            lang_name=self.tr.language_name,
        )

    def format_source_context(self, rel_path: str, start: int | None, end: int | None) -> str:
        resolved = self.resolve_repo_path(rel_path)
        if not resolved:
            return ""
        canon_rel, src_path = resolved
        text = src_path.read_text(encoding="utf-8", errors="replace")
        lines = text.splitlines()
        n = len(lines)
        if n <= 680:
            numbered = "\n".join(f"{i}: {ln}" for i, ln in enumerate(lines, 1))
            hdr = self.tr.t("tutor.hdr_full_source", path=canon_rel, n=n)
            return f"{hdr}\n```\n{numbered}\n```"

        s_center = start or 1
        e_center = end or min(n, s_center + 80)
        win_s = max(1, s_center - 150)
        win_e = min(n, max(e_center + 150, win_s + 260))
        window_str = "\n".join(f"{i}: {lines[i - 1]}" for i in range(win_s, win_e + 1))

        sym_summary = ""
        if src_path.suffix.lower() == ".py":
            syms = parse_python_symbols(text)
            if syms:
                sym_lines = [f"  - {s['kind']} {s['name']} [L{s['start']}-L{s['end']}]" for s in syms[:60]]
                idx_hdr = self.tr.t("tutor.hdr_symbol_index", path=canon_rel, n=n)
                sym_summary = f"{idx_hdr}\n" + "\n".join(sym_lines) + "\n\n"
        win_hdr = self.tr.t("tutor.hdr_source_window", path=canon_rel, start=win_s, end=win_e, n=n)
        return f"{sym_summary}{win_hdr}\n```\n{window_str}\n```"

    def format_multi_refs(self, refs: list[str], skip_full_file: str | None = None) -> str:
        if not refs:
            return ""
        chunks: list[str] = []
        seen_keys: set[str] = set()
        for raw_ref in refs[:7]:
            m = re.match(r"^([^:#\s]+)(?:[:#]L?(\d+)(?:-L?(\d+))?)?$", str(raw_ref).strip())
            if not m:
                continue
            resolved = self.resolve_repo_path(m.group(1))
            if not resolved:
                continue
            canon_rel, src_p = resolved
            lines = src_p.read_text(encoding="utf-8", errors="replace").splitlines()
            n = len(lines)
            if skip_full_file and canon_rel == skip_full_file and n <= 680:
                continue
            s = max(1, min(n, int(m.group(2) or 1)))
            e = max(s, min(n, int(m.group(3) or min(n, s + 24))))
            key = f"{canon_rel}:{s}-{e}"
            if key in seen_keys:
                continue
            seen_keys.add(key)
            pad_s = max(1, s - 6)
            pad_e = min(n, min(e + 8, pad_s + 52))
            numbered = "\n".join(f"{ln}: {lines[ln - 1]}" for ln in range(pad_s, pad_e + 1))
            ann_p = self.ann_dir / f"{canon_rel}.md"
            blk_hint = ""
            if ann_p.is_file():
                blks = parse_annotation_blocks(ann_p.read_text(encoding="utf-8"))
                hit = next((b for b in blks if b["start"] <= e and b["end"] >= s), None)
                if hit:
                    blk_hint = self.tr.t("tutor.ref_block_hint", start=hit["start"], end=hit["end"], title=hit["title"])
            chunks.append(f"#### `{canon_rel}:{s}-{e}` {blk_hint}\n```\n{numbered}\n```")
            if len(chunks) >= 5:
                break
        if not chunks:
            return ""
        return self.tr.t("tutor.hdr_multi_refs") + "\n" + "\n\n".join(chunks)

    def build_prompt(self, body: dict, first_turn: bool, is_followup: bool = False) -> str:
        t = self.tr.t
        parts: list[str] = []

        def section(key: str, content: str, **values) -> None:
            parts.append(f"{t(key, **values)}\n{content}")

        file = body.get("file")
        start, end = body.get("start"), body.get("end")
        code = (body.get("code") or "").rstrip()
        quote = (body.get("quote") or "").strip()
        quote_label = (body.get("quote_label") or t("tutor.quote_label")).strip()
        note_ctx = (body.get("note_context") or "").strip()
        viz_ctx = (body.get("viz_context") or "").strip()
        page_digest = (body.get("page_visuals_digest") or "").strip()
        refs = body.get("refs") if isinstance(body.get("refs"), list) else []
        page_ctx = (body.get("page_title") or "").strip()
        question = (body.get("question") or "").strip()
        loc = f"{file}:{start}" + (f"-{end}" if end and end != start else "") if (file and start) else (file or "")
        quoted_block = "\n".join(f"> {ln}" for ln in quote.splitlines()) if quote else ""
        code_block = f"```\n{code}\n```" if code.strip() else ""

        if first_turn:
            parts.append(self.build_preamble())
            atlas_ctx = self.load_atlas_context()
            if atlas_ctx:
                section("tutor.hdr_atlas_context", atlas_ctx)
            parts.append("---")

        if first_turn or not is_followup:
            if page_ctx:
                parts.append(t("tutor.hdr_page" if first_turn else "tutor.hdr_page_switched", page=page_ctx))
            attached_canon = None
            if file:
                resolved = self.resolve_repo_path(file)
                if resolved:
                    attached_canon = resolved[0]
                src_ctx = self.format_source_context(file, start, end)
                if src_ctx:
                    parts.append(src_ctx)
            multi_ctx = self.format_multi_refs(refs, skip_full_file=attached_canon)
            if multi_ctx:
                parts.append(multi_ctx)
            if loc:
                parts.append(t("tutor.hdr_focus", loc=loc))
            if code_block:
                section("tutor.hdr_code", code_block)
            if viz_ctx:
                section("tutor.hdr_viz", viz_ctx[:8000])
            elif page_digest:
                section("tutor.hdr_page_digest", page_digest[:6000])
            if note_ctx and note_ctx != quote:
                section("tutor.hdr_note", note_ctx[:3800])
            if quoted_block:
                section("tutor.hdr_quote", quoted_block, label=quote_label)
            section("tutor.hdr_question" if first_turn else "tutor.hdr_question_next", question)
        else:
            if body.get("attach_context") and loc:
                parts.append(t("tutor.hdr_focus_extra", loc=loc))
                if code_block:
                    section("tutor.hdr_code_new", code_block)
            if viz_ctx:
                section("tutor.hdr_viz_updated", viz_ctx[:6500])
                multi_ctx = self.format_multi_refs(refs, skip_full_file=None)
                if multi_ctx:
                    parts.append(multi_ctx)
            if note_ctx and body.get("attach_context") and note_ctx != quote:
                section("tutor.hdr_note_extra", note_ctx[:2500])
            if quoted_block:
                section("tutor.hdr_quote_followup", quoted_block, label=quote_label)
            section("tutor.hdr_followup", question)
        return "\n\n".join(parts)


def make_handler(ctx: SiteContext):
    class AtlasHandler(BaseHTTPRequestHandler):
        server_version = "CodeAtlas/0.2"

        def log_message(self, fmt, *args):
            if "/api/ask" in (args[0] if args else ""):
                super().log_message(fmt, *args)

        def send_json(self, obj, status=HTTPStatus.OK):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def send_text(self, text: str, ctype="text/plain; charset=utf-8", status=HTTPStatus.OK):
            data = text.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def request_allowed(self) -> bool:
            """Guard the loopback server against DNS rebinding and cross-site requests.

            The API reads the whole repo and drives a local agent, so only answer requests
            addressed to this server, and only accept POSTs a page from another origin
            cannot forge without a CORS preflight (which is never granted).
            """
            bind = self.server.server_address[0]
            host = _hostname(self.headers.get("Host"))
            if bind not in _WILDCARD_BINDS and host not in _LOOPBACK_HOSTS | {bind.lower()}:
                return False
            if self.command == "POST":
                origin = self.headers.get("Origin")
                if origin and _hostname(urlparse(origin).netloc) != host:
                    return False
                if not (self.headers.get("Content-Type") or "").lower().startswith("application/json"):
                    return False
            return True

        def read_body(self) -> dict:
            n = int(self.headers.get("Content-Length") or 0)
            return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}

        def serve_file(self, p: Path, ctype: str):
            if not p.is_file():
                return self.send_json({"error": f"missing {p.name}"}, HTTPStatus.NOT_FOUND)
            self.send_text(p.read_text(encoding="utf-8"), ctype)

        def do_GET(self):
            if not self.request_allowed():
                return self.send_json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
            url = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(url.query).items()}

            if url.path in ("/", "/index.html"):
                html = (WEB_DIR / "index.html").read_text(encoding="utf-8")
                return self.send_text(inject_web_i18n(html, ctx.tr), "text/html; charset=utf-8")
            if url.path in ("/style.css", "/atlas-ui.css"):
                return self.serve_file(WEB_DIR / url.path[1:], "text/css; charset=utf-8")
            if url.path in ("/atlas-sdk.js", "/app.js"):
                return self.serve_file(WEB_DIR / url.path[1:], "application/javascript; charset=utf-8")

            if url.path.startswith(("/visuals/", "/demos/")):
                rel_name = url.path.split("/", 2)[2]
                for folder in (ctx.viz_dir, ctx.demos_dir):
                    if not folder.is_dir():
                        continue
                    cand = (folder / rel_name).resolve()
                    if cand.is_relative_to(folder.resolve()) and cand.suffix == ".js" and cand.is_file():
                        return self.serve_file(cand, "application/javascript; charset=utf-8")
                return self.send_json({"error": "visual script not found"}, HTTPStatus.NOT_FOUND)

            if url.path == "/api/manifest":
                return self.send_json(ctx.build_manifest_payload())

            if url.path == "/api/wiki":
                wid = q.get("id", "")
                w_entry = next((w for w in ctx.cfg.get("wiki", []) if w.get("id") == wid), None)
                if not w_entry:
                    return self.send_json({"error": f"wiki {wid} not found"}, HTTPStatus.NOT_FOUND)
                wp = ctx.site_dir / w_entry["file"]
                md_txt = wp.read_text(encoding="utf-8") if wp.is_file() else ""
                return self.send_json({**w_entry, "markdown": md_txt})

            if url.path == "/api/file":
                raw_path = q.get("path", "")
                resolved = ctx.resolve_repo_path(raw_path)
                if not resolved:
                    return self.send_json({"error": f"file not found in repo: {raw_path}"}, HTTPStatus.NOT_FOUND)
                canon_rel, src_p = resolved
                ann_p = ctx.ann_dir / f"{canon_rel}.md"
                meta = ctx.manifest_files.get(canon_rel)
                return self.send_json(
                    {
                        "path": canon_rel,
                        "in_manifest": meta is not None,
                        "focus": meta.get("focus") if meta else None,
                        "note": meta.get("note", "") if meta else "",
                        "slice": meta.get("slice") if meta else None,
                        "mode": (meta.get("mode") if meta else None)
                        or ("sliced" if (meta and meta.get("focus")) else ctx.cfg.get("mode", "full")),
                        "source": src_p.read_text(encoding="utf-8", errors="replace"),
                        "annotation": ann_p.read_text(encoding="utf-8") if ann_p.is_file() else "",
                    }
                )

            if url.path == "/api/source":
                resolved = ctx.resolve_repo_path(q.get("path", ""))
                if not resolved:
                    return self.send_json({"error": "not found"}, HTTPStatus.NOT_FOUND)
                return self.send_text(resolved[1].read_text(encoding="utf-8", errors="replace"))

            if url.path == "/api/annotation":
                resolved = ctx.resolve_repo_path(q.get("path", ""))
                if not resolved:
                    return self.send_text("")
                ann_p = ctx.ann_dir / f"{resolved[0]}.md"
                return self.send_text(ann_p.read_text(encoding="utf-8") if ann_p.is_file() else "")

            if url.path == "/api/snippet":
                resolved = ctx.resolve_repo_path(q.get("path", ""))
                if not resolved:
                    return self.send_json({"error": "file not found"}, HTTPStatus.NOT_FOUND)
                canon_rel, src_p = resolved
                lines = src_p.read_text(encoding="utf-8", errors="replace").splitlines()
                n = len(lines)
                s = max(1, min(n, int(q.get("start") or 1)))
                e = max(s, min(n, int(q.get("end") or min(n, s + 24))))
                pad_s = max(1, s - 3)
                pad_e = min(n, e + 3)
                ann_p = ctx.ann_dir / f"{canon_rel}.md"
                matched_block = None
                if ann_p.is_file():
                    blocks = parse_annotation_blocks(ann_p.read_text(encoding="utf-8"))
                    matched_block = next(
                        (b for b in blocks if b["start"] <= e and b["end"] >= s),
                        None,
                    )
                return self.send_json(
                    {
                        "path": canon_rel,
                        "start": s,
                        "end": e,
                        "pad_start": pad_s,
                        "pad_end": pad_e,
                        "total_lines": n,
                        "lines": lines[pad_s - 1 : pad_e],
                        "block": matched_block,
                    }
                )

            if url.path == "/api/repo_files":
                sub = q.get("q", "").strip().lower()
                idx = ctx.get_repo_index()
                matched = [p for p in idx if not sub or sub in p.lower()][:60]
                return self.send_json(
                    [{"path": p, "in_manifest": p in ctx.manifest_files} for p in matched]
                )

            if url.path == "/api/history":
                return self.send_json(ctx.read_history(q.get("file")))

            if url.path == "/api/models":
                models = fetch_agy_models(force=q.get("refresh") == "1")
                cli_def = read_cli_default_model()
                return self.send_json(
                    {
                        "models": models,
                        "cli_default": cli_def,
                        "cli_default_label": model_label_of(cli_def),
                    }
                )

            if url.path == "/api/session":
                with ctx.state_lock:
                    st = ctx.load_state()
                cli_def = read_cli_default_model()
                return self.send_json(
                    {
                        "mode": st.get("session_mode") or "per_question",
                        "continuous_cid": st.get("continuous_cid"),
                        "conversation_id": st.get("conversation_id"),
                        "agy": shutil.which("agy"),
                        "cli_default": cli_def,
                        "cli_default_label": model_label_of(cli_def),
                    }
                )

            return self.send_json({"error": "not found"}, HTTPStatus.NOT_FOUND)

        def do_POST(self):
            if not self.request_allowed():
                return self.send_json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
            url = urlparse(self.path)
            if url.path == "/api/session":
                body = self.read_body()
                act = body.get("action") or ""
                with ctx.state_lock:
                    st = ctx.load_state()
                    if act == "set_mode":
                        st["session_mode"] = "continuous" if body.get("mode") == "continuous" else "per_question"
                    elif act == "reset_continuous":
                        st["session_mode"] = "continuous"
                        st["continuous_cid"] = None
                    elif "conversation_id" in body:
                        cid = (body.get("conversation_id") or "").strip()
                        st["conversation_id"] = cid or None
                        if cid:
                            st["session_mode"] = "continuous"
                            st["continuous_cid"] = cid
                    ctx.save_state(st)
                return self.send_json(
                    {
                        "mode": st.get("session_mode") or "per_question",
                        "continuous_cid": st.get("continuous_cid"),
                        "conversation_id": st.get("conversation_id"),
                    }
                )
            if url.path == "/api/ask":
                return self.handle_ask(self.read_body())
            return self.send_json({"error": "not found"}, HTTPStatus.NOT_FOUND)

        def sse(self, event: str, data) -> bool:
            try:
                payload = json.dumps(data, ensure_ascii=False)
                self.wfile.write(f"event: {event}\ndata: {payload}\n\n".encode("utf-8"))
                self.wfile.flush()
                return True
            except (BrokenPipeError, ConnectionResetError):
                return False

        def handle_ask(self, body: dict):
            question = (body.get("question") or "").strip()
            if not question:
                return self.send_json({"error": "empty question"}, HTTPStatus.BAD_REQUEST)
            agy = shutil.which("agy") or str(Path.home() / ".local/bin/agy")

            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()

            t = ctx.tr.t
            if not ctx.ask_lock.acquire(blocking=False):
                self.sse("status", {"text": t("tutor.status_queued")})
                ctx.ask_lock.acquire()
            try:
                with ctx.state_lock:
                    st = ctx.load_state()
                sess_mode = body.get("session_mode") or st.get("session_mode") or "per_question"
                cont_cid = (st.get("continuous_cid") or "").strip()
                pinned_cid = (st.get("conversation_id") or "").strip()
                req_cid = (body.get("conversation_id") or "").strip()
                is_followup = bool(body.get("is_followup"))
                if is_followup and req_cid:
                    cid = req_cid
                elif sess_mode == "continuous":
                    cid = cont_cid or None
                else:
                    cid = pinned_cid or None
                thread_id = (body.get("thread_id") or "").strip() or uuid.uuid4().hex[:12]
                first_turn = not cid
                prompt = ctx.build_prompt(body, first_turn=first_turn, is_followup=is_followup)

                cmd = [
                    agy,
                    "--output-format",
                    "stream-json",
                    "--disable-slash-commands",
                    "--add-dir",
                    str(ctx.site_dir),
                ]
                if cid:
                    cmd += ["--conversation", cid]
                req_model = (body.get("model") or "").strip()
                if req_model and re.fullmatch(r"[A-Za-z0-9._-]+", req_model):
                    cmd += ["--model", req_model]
                effort = body.get("effort")
                if effort in ("low", "medium", "high", "xhigh", "max"):
                    cmd += ["--effort", effort]
                cmd.append("-p=" + prompt)

                m_hint = (
                    t("tutor.status_model", model=model_label_of(req_model)) if req_model else t("tutor.status_model_cli")
                )
                if is_followup and cid:
                    mode_hint = t("tutor.status_mode_followup", cid=cid[:8])
                elif sess_mode == "continuous":
                    mode_hint = (
                        t("tutor.status_mode_continuous", cid=cid[:8]) if cid else t("tutor.status_mode_continuous_new")
                    )
                else:
                    mode_hint = t("tutor.status_mode_isolated")
                start_msg = t("tutor.status_start", mode=mode_hint, model=m_hint)
                self.sse("status", {"text": start_msg})
                t0 = time.time()
                proc = subprocess.Popen(
                    cmd,
                    cwd=str(ctx.repo),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL,
                    text=True,
                    bufsize=1,
                )
                answer_parts: list[str] = []
                log_tail: list[str] = []
                final_text = None
                new_cid = cid
                client_alive = True
                last_step_type = None
                assert proc.stdout is not None
                for raw in proc.stdout:
                    line = raw.strip()
                    if not line:
                        continue
                    try:
                        ev = json.loads(line)
                    except json.JSONDecodeError:
                        log_tail.append(line[:500])
                        continue
                    kind = ev.get("event")
                    if kind == "init":
                        new_cid = ev.get("conversation_id") or new_cid
                        if client_alive:
                            client_alive = self.sse("session", {"conversation_id": new_cid})
                    elif kind == "step_update":
                        su = ev.get("step_update", {})
                        stype = su.get("step_type")
                        delta = su.get("text_delta")
                        if stype == "agent_response" and delta:
                            if (
                                last_step_type not in (None, "agent_response")
                                and answer_parts
                                and not answer_parts[-1].endswith("\n")
                            ):
                                answer_parts.append("\n\n")
                            answer_parts.append(delta)
                            if client_alive:
                                client_alive = self.sse("delta", {"text": delta})
                        elif stype and stype not in ("user_input", "agent_response") and su.get("state") == "ACTIVE":
                            if client_alive:
                                client_alive = self.sse("status", {"text": t("tutor.status_tool", step=stype)})
                        if stype:
                            last_step_type = stype
                    elif kind == "result":
                        res = ev.get("result", {})
                        new_cid = res.get("conversation_id") or new_cid
                        final_text = res.get("response")
                        if res.get("status") != "SUCCESS" and client_alive:
                            client_alive = self.sse("log", {"text": t("tutor.log_agy_status", status=res.get("status"))})
                proc.wait()
                answer = "".join(answer_parts) or (final_text or "")
                if not answer:
                    tail = "\n".join(log_tail[-6:])
                    self.sse("error", {"text": t("tutor.err_no_answer", code=proc.returncode, tail=tail)})
                    return

                if sess_mode == "continuous" and new_cid:
                    with ctx.state_lock:
                        st_upd = ctx.load_state()
                        if st_upd.get("session_mode") == "continuous" and not st_upd.get("continuous_cid"):
                            st_upd["continuous_cid"] = new_cid
                            ctx.save_state(st_upd)

                used_model = detect_turn_model(new_cid) or (req_model or read_cli_default_model())
                used_label = model_label_of(used_model)
                quote = (body.get("quote") or "").strip()
                quote_label = (body.get("quote_label") or t("tutor.quote_label")).strip()
                rec = {
                    "id": uuid.uuid4().hex[:12],
                    "thread_id": thread_id,
                    "turn": int(body.get("turn") or 1),
                    "ts": time.strftime("%Y-%m-%d %H:%M:%S"),
                    "file": body.get("file"),
                    "start": body.get("start"),
                    "end": body.get("end"),
                    "page_title": body.get("page_title") or "",
                    "code": body.get("code"),
                    "quote": quote,
                    "quote_label": quote_label if quote else "",
                    "question": question,
                    "answer": answer,
                    "conversation_id": new_cid,
                    "model": used_model,
                    "model_label": used_label,
                    "seconds": round(time.time() - t0, 1),
                    "session_mode": sess_mode,
                    "continuous_cid": new_cid if sess_mode == "continuous" else None,
                    "exit_code": proc.returncode,
                }
                ctx.append_history(rec)
                if client_alive:
                    self.sse("done", rec)
            except Exception as exc:  # noqa: BLE001
                self.sse("error", {"text": f"{type(exc).__name__}: {exc}"})
            finally:
                ctx.ask_lock.release()

    return AtlasHandler


def run_server(site_target: Path, host: str = "127.0.0.1", port: int | None = None) -> None:
    cfg_path = site_target / "site.json" if site_target.is_dir() else site_target
    if not cfg_path.is_file():
        raise SystemExit(f"[ERR] site.json not found at: {cfg_path}")
    ctx = SiteContext(cfg_path)
    if not ctx.repo.is_dir():
        raise SystemExit(f"[ERR] Target repo_path not found: {ctx.repo}")
    listen_port = port or int(ctx.cfg.get("port") or 8778)
    threading.Thread(target=fetch_agy_models, daemon=True).start()
    threading.Thread(target=ctx.get_repo_index, daemon=True).start()
    srv = ThreadingHTTPServer((host, listen_port), make_handler(ctx))
    srv.daemon_threads = True
    print(
        f"code-atlas serving http://{host}:{listen_port}  "
        f"(site={ctx.site_dir.name}, mode={ctx.cfg.get('mode', 'full')}, repo={ctx.repo.name}@{ctx.commit_sha})",
        flush=True,
    )
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
