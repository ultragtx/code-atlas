"""Static Offline Bundle Exporter for Code Atlas Sites."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from code_atlas.i18n import inject_web_i18n
from code_atlas.server import WEB_DIR, SiteContext, parse_annotation_blocks


def export_static_site(site_target: Path, out_dir: Path) -> int:
    cfg_path = site_target / "site.json" if site_target.is_dir() else site_target
    if not cfg_path.is_file():
        print(f"[ERR] site.json not found at: {cfg_path}")
        return 1
    ctx = SiteContext(cfg_path)
    out_dir = out_dir.expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    manifest = ctx.build_manifest_payload()
    manifest["static_mode"] = True

    wiki_map: dict[str, dict] = {}
    for w in ctx.cfg.get("wiki", []):
        wp = ctx.site_dir / w["file"]
        wiki_map[w["id"]] = {**w, "markdown": wp.read_text(encoding="utf-8") if wp.is_file() else ""}

    files_map: dict[str, dict] = {}
    for rel, meta in ctx.manifest_files.items():
        src_p = ctx.repo / rel
        ann_p = ctx.ann_dir / f"{rel}.md"
        if not src_p.is_file():
            continue
        ann_txt = ann_p.read_text(encoding="utf-8") if ann_p.is_file() else ""
        files_map[rel] = {
            "path": rel,
            "in_manifest": True,
            "focus": meta.get("focus"),
            "note": meta.get("note", ""),
            "slice": meta.get("slice"),
            "mode": meta.get("mode") or ("sliced" if meta.get("focus") else ctx.cfg.get("mode", "full")),
            "source": src_p.read_text(encoding="utf-8", errors="replace"),
            "annotation": ann_txt,
            "blocks": parse_annotation_blocks(ann_txt) if ann_txt else [],
        }

    bundle = {
        "manifest": manifest,
        "wiki": wiki_map,
        "files": files_map,
        "history": ctx.read_history(),
    }

    for asset in ("style.css", "atlas-ui.css", "atlas-sdk.js", "app.js"):
        shutil.copy2(WEB_DIR / asset, out_dir / asset)

    (out_dir / "atlas-bundle.js").write_text(
        "window.ATLAS_STATIC_BUNDLE = " + json.dumps(bundle, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )

    idx_html = inject_web_i18n((WEB_DIR / "index.html").read_text(encoding="utf-8"), ctx.tr)
    idx_html = idx_html.replace(
        '<script src="/atlas-sdk.js"></script>',
        '<script src="./atlas-bundle.js"></script>\n<script src="./atlas-sdk.js"></script>',
    ).replace('href="/', 'href="./').replace('src="/', 'src="./')
    (out_dir / "index.html").write_text(idx_html, encoding="utf-8")

    if ctx.viz_dir.is_dir():
        dst_viz = out_dir / "visuals"
        dst_viz.mkdir(parents=True, exist_ok=True)
        for jf in ctx.viz_dir.glob("*.js"):
            shutil.copy2(jf, dst_viz / jf.name)

    print(f"[OK] Exported static offline site to: {out_dir} ({len(wiki_map)} wiki, {len(files_map)} files)")
    return 0
