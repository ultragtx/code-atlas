"""Fast structural symbol & line-span inspector for scoping full or sliced walkthroughs."""

from __future__ import annotations

import ast
import json
import os
import re
from pathlib import Path

IGNORE_DIRS = {
    ".git",
    ".hg",
    ".svn",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "node_modules",
    "venv",
    ".venv",
    "env",
    "build",
    "dist",
    "target",
    "third_party",
    ".agents",
    ".gemini",
}

SOURCE_EXTS = {
    ".py",
    ".cu",
    ".cuh",
    ".cpp",
    ".cc",
    ".c",
    ".h",
    ".hpp",
    ".rs",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".go",
}

_NON_PY_CLASS = re.compile(r"^\s*(?:export\s+)?(?:pub\s+)?(?:class|struct|interface|enum|trait)\s+([A-Za-z_]\w*)")
_NON_PY_FN = re.compile(
    r"^\s*(?:export\s+)?(?:pub\s+)?(?:async\s+)?(?:fn|func|function|__global__\s+\w+|__device__\s+\w+)\s+([A-Za-z_]\w*)"
)


def iter_repo_files(repo: Path, subpath: str | None = None, exts: set[str] | None = None) -> list[Path]:
    allowed_exts = exts or SOURCE_EXTS
    root_target = (repo / subpath).resolve() if subpath else repo
    if root_target.is_file():
        return [root_target]
    if not root_target.is_dir():
        return []
    results: list[Path] = []
    for root, dirs, files in os.walk(root_target):
        dirs[:] = sorted(
            d for d in dirs if d not in IGNORE_DIRS and not d.endswith(".egg-info") and not d.startswith(".")
        )
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            p = Path(root) / fname
            if p.suffix.lower() in allowed_exts:
                results.append(p)
    return results


def parse_python_symbols(text: str) -> list[dict]:
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return []
    syms: list[dict] = []

    def visit_body(nodes: list[ast.stmt], prefix: str = "", depth: int = 0) -> None:
        for node in nodes:
            if isinstance(node, ast.ClassDef):
                name = f"{prefix}{node.name}" if prefix else node.name
                syms.append(
                    {
                        "kind": "class",
                        "name": name,
                        "start": node.lineno,
                        "end": getattr(node, "end_lineno", node.lineno),
                        "depth": depth,
                    }
                )
                visit_body(node.body, prefix=f"{name}.", depth=depth + 1)
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                name = f"{prefix}{node.name}" if prefix else node.name
                syms.append(
                    {
                        "kind": "method" if depth > 0 else "func",
                        "name": name,
                        "start": node.lineno,
                        "end": getattr(node, "end_lineno", node.lineno),
                        "depth": depth,
                    }
                )

    visit_body(tree.body)
    return syms


def parse_generic_symbols(lines: list[str]) -> list[dict]:
    syms: list[dict] = []
    for idx, raw in enumerate(lines, 1):
        m = _NON_PY_CLASS.match(raw)
        if m:
            syms.append({"kind": "class", "name": m[1], "start": idx, "end": idx, "depth": 0})
            continue
        m = _NON_PY_FN.match(raw)
        if m:
            syms.append({"kind": "func", "name": m[1], "start": idx, "end": idx, "depth": 0})
    return syms


def inspect_file(repo: Path, file_path: Path, grep_re: re.Pattern[str] | None = None) -> dict | None:
    try:
        text = file_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    lines = text.splitlines()
    rel = file_path.relative_to(repo).as_posix()
    syms = parse_python_symbols(text) if file_path.suffix.lower() == ".py" else parse_generic_symbols(lines)

    matches: list[dict] = []
    if grep_re is not None:
        for ln, raw in enumerate(lines, 1):
            if grep_re.search(raw):
                enclosing = None
                for s in syms:
                    if s["start"] <= ln <= s["end"]:
                        enclosing = s
                matches.append(
                    {
                        "line": ln,
                        "text": raw.strip()[:120],
                        "symbol": enclosing["name"] if enclosing else None,
                        "symbol_span": [enclosing["start"], enclosing["end"]] if enclosing else None,
                    }
                )
        if not matches:
            return None

    return {
        "path": rel,
        "lines": len(lines),
        "non_empty_lines": sum(1 for x in lines if x.strip()),
        "symbols": syms,
        "matches": matches,
    }


def run_inspect(
    repo: Path,
    subpath: str | None = None,
    grep: str | None = None,
    max_files: int = 80,
    as_json: bool = False,
) -> int:
    repo = repo.expanduser().resolve()
    if not repo.is_dir():
        print(f"[ERR] Repository directory not found: {repo}")
        return 1
    grep_re = re.compile(grep, re.IGNORECASE) if grep else None
    files = iter_repo_files(repo, subpath=subpath)
    records: list[dict] = []
    for p in files:
        rec = inspect_file(repo, p, grep_re=grep_re)
        if rec is not None:
            records.append(rec)
            if len(records) >= max_files:
                break

    if as_json:
        print(json.dumps({"repo": str(repo), "files": records}, ensure_ascii=False, indent=2))
        return 0

    total_lines = sum(r["lines"] for r in records)
    print(f"Repo: {repo}  ({len(records)} files shown, {total_lines} lines)")
    for r in records:
        print(f"\n  {r['path']}  ({r['lines']} lines, {len(r['symbols'])} symbols)")
        if grep_re:
            seen_syms: set[str] = set()
            for m in r["matches"][:12]:
                sym_tag = ""
                if m["symbol"] and m["symbol_span"]:
                    sp = m["symbol_span"]
                    sym_tag = f"  in {m['symbol']} [L{sp[0]}-L{sp[1]}]"
                    seen_syms.add(m["symbol"])
                print(f"    L{m['line']:<5d}{sym_tag}: {m['text']}")
        else:
            for s in r["symbols"][:28]:
                indent = "  " * s["depth"]
                span = f"L{s['start']}-L{s['end']}" if s["end"] != s["start"] else f"L{s['start']}"
                print(f"    {indent}{s['kind']:6s} {s['name']} [{span}]")
            if len(r["symbols"]) > 28:
                print(f"    ... ({len(r['symbols']) - 28} more symbols)")
    return 0
