"""Command-Line Interface for Code Atlas (`code-atlas`)."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from code_atlas import __version__
from code_atlas.exporter import export_static_site
from code_atlas.inspector import iter_repo_files, run_inspect
from code_atlas.server import run_server
from code_atlas.validator import resolve_site_json, validate_site


def compute_repo_ref(repo: Path, out_dir: Path) -> str:
    try:
        rel = os.path.relpath(repo, out_dir)
        if not rel.startswith("../../../../../"):
            return Path(rel).as_posix()
    except ValueError:
        pass
    return str(repo)


def cmd_init(args: argparse.Namespace) -> int:
    repo = Path(args.repo).expanduser().resolve()
    if not repo.is_dir():
        print(f"[ERR] Target --repo directory does not exist: {repo}")
        return 1
    out_dir = Path(args.out).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    for sub in ("wiki", "visuals", "annotations", "data"):
        (out_dir / sub).mkdir(parents=True, exist_ok=True)

    lang = (args.lang or "zh").strip() or "zh"
    zh = lang.lower().startswith("zh")
    brand = args.brand.strip() or repo.name
    brand_sub = args.brand_sub.strip() or ("Atlas 精读" if zh else "Code Atlas")
    mode = args.mode
    slice_id = args.slice_id.strip() if args.slice_id else ""
    if args.title.strip():
        title = args.title.strip()
    elif zh:
        title = f"{brand} · {args.slice_title or slice_id} 专题精读" if slice_id else f"{brand} 架构图解与逐行精读"
    else:
        title = f"{brand} · {args.slice_title or slice_id} Deep Dive" if slice_id else f"{brand} Architecture & Code Walkthrough"

    site_json = out_dir / "site.json"
    if not site_json.exists() or args.force:
        slices = []
        if slice_id:
            slices.append(
                {
                    "id": slice_id,
                    "title": args.slice_title or slice_id,
                    "summary": (
                        "聚焦核心调用链、交互状态机与关键源码区间的深度切片。"
                        if zh
                        else "Focused feature slice covering core call chains, interactive state machines, and key source spans."
                    ),
                }
            )
        starter_files: list[str] = []
        if mode == "full" and not slice_id:
            starter_files = [p.relative_to(repo).as_posix() for p in iter_repo_files(repo)[:25]]
        cfg = {
            "schema_version": 2,
            "lang": lang,
            "mode": mode,
            "title": title,
            "brand_main": brand,
            "brand_sub": brand_sub,
            "repo_path": compute_repo_ref(repo, out_dir),
            "commit": "auto",
            "port": args.port,
            "overview_file": "overview.md",
            "tutor": (
                {
                    "role": "资深系统架构与源码精读导师",
                    "reader_profile": "熟悉基础技术栈，希望结合交互式多维图表、样例状态机与逐行代码彻底吃透底层设计。",
                    "example_anchor": "结合具体小规模数值样例或真实状态转移步骤推演",
                }
                if zh
                else {
                    "role": "Senior Systems Architecture & Source Code Tutor",
                    "reader_profile": "Experienced developer aiming to master architecture, state transitions, and low-level implementation details through interactive diagrams and code.",
                    "example_anchor": "walk through concrete small-scale numeric traces or state transitions",
                }
            ),
            "slices": slices,
            "wiki": [
                {
                    "id": f"{slice_id}-mechanism" if slice_id else "core-mechanism",
                    "title": "核心机制与状态机推演" if zh else "Core Mechanism & State Machine",
                    "subtitle": "跨文件架构拓扑 + 样例状态机交互推演" if zh else "Cross-file topology + concrete trace state machine",
                    "badge": "多图+FSM" if zh else "Visuals+FSM",
                    "file": f"wiki/01-{slice_id or 'core-mechanism'}.md",
                    **({"slice": slice_id} if slice_id else {}),
                }
            ],
            "chapters": [
                {
                    "id": f"{slice_id}-ch1" if slice_id else "ch1",
                    "title": "第 1 章 · 核心链路入口" if zh else "Chapter 1 · Core Entry & Flow",
                    "desc": "按真实调用与数据流顺序精读关键模块。" if zh else "Read core modules in execution and data-flow order.",
                    "files": starter_files,
                    **({"slice": slice_id} if slice_id else {}),
                }
            ],
        }
        site_json.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    ov = out_dir / "overview.md"
    if not ov.exists() or args.force:
        ov_body = (
            f"# {title}\n\n"
            f"这里提供 **L1 全景拓扑 → L2 多图/样例状态机专题页 → L3 源码逐行/切片精读** 三层联动视图。\n\n"
            f"<!-- 在下方挂载交互式 HTML/SVG 拓扑或状态机组件，例如： -->\n"
            f"<!-- :::viz arch-topology -->\n"
            if zh
            else f"# {title}\n\n"
            f"Interactive 3-layer exploration: **L1 Architecture Panorama → L2 Multi-View & Concrete State-Machine Wiki → L3 Source Walkthrough**.\n\n"
            f"<!-- Mount interactive HTML/SVG visuals below, e.g.: -->\n"
            f"<!-- :::viz arch-topology -->\n"
        )
        ov.write_text(ov_body, encoding="utf-8")

    w1 = out_dir / "wiki" / f"01-{slice_id or 'core-mechanism'}.md"
    if not w1.exists() or args.force:
        w1_body = (
            "# 核心机制与状态机推演\n\n"
            "在此结合 HTML/SVG 多视图组件（`:::viz <id>`）与源码引用（如 `pkg/file.py:10-30`）拆解跨文件机制。\n"
            if zh
            else "# Core Mechanism & State Machine\n\n"
            "Combine multi-view HTML/SVG visuals (`:::viz <id>`) and interactive code refs (`pkg/file.py:10-30`) to unpack cross-file mechanics.\n"
        )
        w1.write_text(w1_body, encoding="utf-8")

    ctx_md = out_dir / "atlas_context.md"
    if not ctx_md.exists() or args.force:
        ctx_body = (
            f"# {title} · 建站作者内参\n\n"
            f"在此浓缩全站核心架构主线、跨文件隐式不变量与易踩坑点（约 1,000-1,500 字），新提问 Session 首轮将自动注入本文件。\n"
            if zh
            else f"# {title} · Distilled Architecture & Gotchas\n\n"
            f"Summarize the site's file/wiki map, cross-file invariants, and subtle implementation gotchas (~1,000-1,500 words). Automatically injected into Turn 1 of every new Q&A session.\n"
        )
        ctx_md.write_text(ctx_body, encoding="utf-8")

    gi = out_dir / ".gitignore"
    if not gi.exists():
        gi.write_text("data/tutor_state.json\n__pycache__/\n", encoding="utf-8")

    print(f"[OK] Initialized Code Atlas site at: {out_dir} (mode={mode}, lang={lang}, pure-content folder)")
    print(f"     Repo   : {repo}")
    print(f"     Config : {site_json}")
    print(f"     Serve  : code-atlas serve {out_dir}")
    return 0


def cmd_add_slice(args: argparse.Namespace) -> int:
    cfg_path = resolve_site_json(Path(args.site))
    base = cfg_path.parent
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    zh = str(cfg.get("lang") or "zh").lower().startswith("zh")
    sid = args.id.strip()
    slices = cfg.setdefault("slices", [])
    if any(s.get("id") == sid for s in slices):
        print(f"[ERR] Slice '{sid}' already exists in {cfg_path}")
        return 1
    slices.append({"id": sid, "title": args.title, "summary": args.summary or ""})
    wiki_rel = f"wiki/{sid}.md"
    cfg.setdefault("wiki", []).append(
        {
            "id": f"{sid}-overview",
            "title": f"{args.title} · 机制与状态机" if zh else f"{args.title} · Mechanism & State Machine",
            "subtitle": args.summary or "",
            "badge": "专题切片" if zh else "Feature Slice",
            "slice": sid,
            "file": wiki_rel,
        }
    )
    cfg.setdefault("chapters", []).append(
        {
            "id": f"{sid}-ch1",
            "slice": sid,
            "title": f"{args.title} · 关键源码区间" if zh else f"{args.title} · Key Source Spans",
            "desc": args.summary or "",
            "files": [],
        }
    )
    cfg["mode"] = "sliced"
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    wp = base / wiki_rel
    wp.parent.mkdir(parents=True, exist_ok=True)
    if not wp.exists():
        wp.write_text(f"# {args.title}\n\n{args.summary or ''}\n", encoding="utf-8")
    print(f"[OK] Added feature slice '{sid}' to {cfg_path}")
    return 0


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="code-atlas", description="Code Atlas: 3-Layer Interactive Codebase Explorer")
    ap.add_argument("--version", action="version", version=f"code-atlas {__version__}")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_ins = sub.add_parser("inspect", help="Inspect repository files, AST symbol line-spans, and grep matches")
    p_ins.add_argument("repo", type=Path, help="Path to source repository")
    p_ins.add_argument("--path", default=None, help="Optional relative subdirectory or file inside repo")
    p_ins.add_argument("--grep", default=None, help="Regex pattern to find matching lines and enclosing symbols")
    p_ins.add_argument("--max-files", type=int, default=80)
    p_ins.add_argument("--json", action="store_true", help="Output machine-readable JSON")

    p_init = sub.add_parser("init", help="Initialize a pure-content Code Atlas walkthrough directory")
    p_init.add_argument("--repo", required=True, help="Path to target source repository")
    p_init.add_argument("--out", required=True, help="Output site directory")
    p_init.add_argument("--lang", default="zh", help="Site natural language code matching user conversation (e.g. zh, en, ja, ko)")
    p_init.add_argument("--mode", choices=["full", "sliced"], default="full", help="Full repo vs Feature-Slice mode")
    p_init.add_argument("--slice-id", default="", help="Optional initial slice slug (e.g. 'duplex-session')")
    p_init.add_argument("--slice-title", default="", help="Optional initial slice title")
    p_init.add_argument("--title", default="", help="Site title")
    p_init.add_argument("--brand", default="", help="Topbar brand title")
    p_init.add_argument("--brand-sub", default="", help="Topbar brand subtitle")
    p_init.add_argument("--port", type=int, default=8778, help="Default HTTP server port")
    p_init.add_argument("--force", action="store_true", help="Overwrite existing site.json and starter markdown")

    p_slice = sub.add_parser("add-slice", help="Add a new focused feature slice to an existing site")
    p_slice.add_argument("site", help="Site directory or site.json")
    p_slice.add_argument("--id", required=True, help="Slice slug ID (e.g. 'barge-in')")
    p_slice.add_argument("--title", required=True, help="Human-readable slice title")
    p_slice.add_argument("--summary", default="", help="Short description of this feature slice")

    p_val = sub.add_parser("validate", help="Validate site.json, wiki code refs, JS visuals, and annotations")
    p_val.add_argument("site", type=Path, help="Site directory or site.json")
    p_val.add_argument("--min-coverage", type=float, default=95.0, help="Min coverage %% for full files or focus ranges")
    p_val.add_argument("--allow-missing", action="store_true", help="Warn instead of failing on missing annotations")

    p_srv = sub.add_parser("serve", help="Launch local HTTP + SSE tutor server for a site")
    p_srv.add_argument("site", type=Path, nargs="?", default=Path("."), help="Site directory or site.json")
    p_srv.add_argument("--host", default="127.0.0.1")
    p_srv.add_argument("--port", type=int, default=None)

    p_exp = sub.add_parser("export", help="Export standalone static HTML bundle (for offline reading / sharing)")
    p_exp.add_argument("site", type=Path, help="Site directory or site.json")
    p_exp.add_argument("--out", type=Path, required=True, help="Output static directory")

    args = ap.parse_args(argv)
    if args.cmd == "inspect":
        sys.exit(run_inspect(args.repo, subpath=args.path, grep=args.grep, max_files=args.max_files, as_json=args.json))
    elif args.cmd == "init":
        sys.exit(cmd_init(args))
    elif args.cmd == "add-slice":
        sys.exit(cmd_add_slice(args))
    elif args.cmd == "validate":
        sys.exit(validate_site(args.site, min_coverage=args.min_coverage, allow_missing=args.allow_missing))
    elif args.cmd == "serve":
        run_server(args.site, host=args.host, port=args.port)
    elif args.cmd == "export":
        sys.exit(export_static_site(args.site, args.out))


if __name__ == "__main__":
    main()
