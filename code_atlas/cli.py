"""Command-Line Interface for Code Atlas (`code-atlas`)."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from code_atlas import __version__
from code_atlas.exporter import export_static_site
from code_atlas.i18n import DEFAULT_LANG, Translator, available_locales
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


# Local runtime state of a site: tutor session ids and the private Q&A log never belong in git.
SITE_GITIGNORE = ("data/tutor_state.json", "data/qa_history.jsonl", "__pycache__/")


def ensure_site_gitignore(site_dir: Path) -> None:
    """Create or top up ``<site>/.gitignore`` so it covers every entry in ``SITE_GITIGNORE``."""
    gi = site_dir / ".gitignore"
    text = gi.read_text(encoding="utf-8") if gi.exists() else ""
    present = {ln.strip() for ln in text.splitlines()}
    missing = [entry for entry in SITE_GITIGNORE if entry not in present]
    if missing:
        sep = "" if not text or text.endswith("\n") else "\n"
        gi.write_text(text + sep + "\n".join(missing) + "\n", encoding="utf-8")


def cmd_init(args: argparse.Namespace) -> int:
    repo = Path(args.repo).expanduser().resolve()
    if not repo.is_dir():
        print(f"[ERR] Target --repo directory does not exist: {repo}")
        return 1
    out_dir = Path(args.out).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    for sub in ("wiki", "visuals", "annotations", "data"):
        (out_dir / sub).mkdir(parents=True, exist_ok=True)

    tr = Translator(args.lang)
    t = tr.t
    lang = tr.lang
    brand = args.brand.strip() or repo.name
    brand_sub = args.brand_sub.strip() or t("site.brand_sub")
    mode = args.mode
    slice_id = args.slice_id.strip() if args.slice_id else ""
    slice_title = args.slice_title or slice_id
    title = args.title.strip() or (
        t("site.title_slice", brand=brand, slice=slice_title) if slice_id else t("site.title", brand=brand)
    )
    wiki_title = t("scaffold.wiki_title")

    site_json = out_dir / "site.json"
    if not site_json.exists() or args.force:
        slices = []
        if slice_id:
            slices.append({"id": slice_id, "title": slice_title, "summary": t("scaffold.slice_summary")})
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
            "tutor": {
                "role": t("tutor.role"),
                "reader_profile": t("tutor.reader_profile"),
                "example_anchor": t("tutor.example_anchor"),
            },
            "slices": slices,
            "wiki": [
                {
                    "id": f"{slice_id}-mechanism" if slice_id else "core-mechanism",
                    "title": wiki_title,
                    "subtitle": t("scaffold.wiki_subtitle"),
                    "badge": t("scaffold.wiki_badge"),
                    "file": f"wiki/01-{slice_id or 'core-mechanism'}.md",
                    **({"slice": slice_id} if slice_id else {}),
                }
            ],
            "chapters": [
                {
                    "id": f"{slice_id}-ch1" if slice_id else "ch1",
                    "title": t("scaffold.chapter_title"),
                    "desc": t("scaffold.chapter_desc"),
                    "files": starter_files,
                    **({"slice": slice_id} if slice_id else {}),
                }
            ],
        }
        site_json.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    starters = {
        out_dir / "overview.md": t("scaffold.overview_md", title=title),
        out_dir / "wiki" / f"01-{slice_id or 'core-mechanism'}.md": t("scaffold.wiki_md", title=wiki_title),
        out_dir / "atlas_context.md": t("scaffold.context_md", title=title),
    }
    for path, body in starters.items():
        if not path.exists() or args.force:
            path.write_text(body, encoding="utf-8")

    ensure_site_gitignore(out_dir)

    print(f"[OK] Initialized Code Atlas site at: {out_dir} (mode={mode}, lang={lang}, pure-content folder)")
    if not tr.has_builtin_catalog:
        print(
            f"[i]  No built-in '{lang}' locale (bundled: {', '.join(available_locales())}); web UI and tutor chrome "
            f"fall back to English. Translate them via site.json \"i18n\" (see `code-atlas validate`)."
        )
    print(f"     Repo   : {repo}")
    print(f"     Config : {site_json}")
    print(f"     Serve  : code-atlas serve {out_dir}")
    return 0


def cmd_add_slice(args: argparse.Namespace) -> int:
    cfg_path = resolve_site_json(Path(args.site))
    base = cfg_path.parent
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    t = Translator.for_site(cfg).t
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
            "title": t("scaffold.slice_wiki_title", title=args.title),
            "subtitle": args.summary or "",
            "badge": t("scaffold.slice_badge"),
            "slice": sid,
            "file": wiki_rel,
        }
    )
    cfg.setdefault("chapters", []).append(
        {
            "id": f"{sid}-ch1",
            "slice": sid,
            "title": t("scaffold.slice_chapter_title", title=args.title),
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
    ensure_site_gitignore(base)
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
    p_init.add_argument(
        "--lang",
        default=DEFAULT_LANG,
        help=f"Site language matching the user's conversation (BCP 47, e.g. zh, en, ja; bundled: {', '.join(available_locales())})",
    )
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
