"""Site, Wiki, Visual Component, and Full/Sliced Annotation Validator for Code Atlas."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

from code_atlas.i18n import Translator, audit_site_locale

RE_BLOCK = re.compile(r"^## L(\d+)(?:-L?(\d+))?\s*\|\s*(.+)$")
RE_VIZ_DIRECTIVE = re.compile(r"^\s*:::viz\s+([A-Za-z0-9_.-]+)\s*$", re.MULTILINE)
RE_DATA_REF = re.compile(r"""(?:data-ref|Atlas\.ref\()\s*[=({\['"]*\s*['"]?([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):L?(\d+)(?:-L?(\d+))?""")
RE_INLINE_REF = re.compile(r"`([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):L?(\d+)(?:-L?(\d+))?`")
RE_HASH_REF = re.compile(r"#/file/([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)(?::L?(\d+)(?:-L?(\d+))?)?")


def normalize_file_entry(entry: str | dict, default_slice: str | None = None) -> dict:
    if isinstance(entry, str):
        return {"path": entry, "focus": None, "note": "", "slice": default_slice, "mode": None}
    return {
        "path": entry["path"],
        "focus": entry.get("focus"),
        "note": entry.get("note", ""),
        "slice": entry.get("slice", default_slice),
        "mode": entry.get("mode"),
    }


def resolve_site_json(target: Path) -> Path:
    p = target.expanduser().resolve()
    if p.is_dir():
        p = p / "site.json"
    if not p.is_file():
        raise SystemExit(f"[ERR] site.json not found at: {p}")
    return p


def check_code_refs_in_text(
    label: str,
    text: str,
    repo: Path,
    line_count_cache: dict[str, int],
    problems: list[str],
) -> int:
    checked = 0
    candidates: list[tuple[str, int | None, int | None]] = []
    for m in RE_DATA_REF.finditer(text):
        candidates.append((m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))))
    for m in RE_INLINE_REF.finditer(text):
        candidates.append((m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))))
    for m in RE_HASH_REF.finditer(text):
        s = int(m.group(2)) if m.group(2) else None
        e = int(m.group(3)) if m.group(3) else s
        candidates.append((m.group(1), s, e))

    for rel, start, end in candidates:
        src = (repo / rel).resolve()
        if not src.is_relative_to(repo) or not src.is_file():
            # Allow short suffix references only if unambiguous inside repo is NOT needed; prefer exact repo-relative paths:
            matches = list(repo.glob(f"**/{rel}"))
            if len(matches) == 1 and matches[0].is_file():
                src = matches[0].resolve()
                rel_key = src.relative_to(repo).as_posix()
            else:
                problems.append(f"{label}: broken file ref `{rel}` (not found in {repo.name})")
                continue
        else:
            rel_key = rel

        if rel_key not in line_count_cache:
            line_count_cache[rel_key] = len(src.read_text(encoding="utf-8", errors="replace").splitlines())
        n_lines = line_count_cache[rel_key]
        checked += 1
        if start is not None and end is not None:
            if start < 1 or start > end or end > n_lines:
                problems.append(f"{label}: out-of-bounds line ref `{rel}:{start}-{end}` (file has {n_lines} lines)")
    return checked


def validate_annotation_file(
    entry: dict,
    site_mode: str,
    repo: Path,
    ann_dir: Path,
    min_cov: float,
    allow_missing: bool,
) -> tuple[bool, float, int]:
    rel = entry["path"]
    src_path = repo / rel
    ann_path = ann_dir / f"{rel}.md"
    file_mode = entry.get("mode") or ("sliced" if entry.get("focus") else site_mode)

    if not src_path.is_file():
        print(f"[ERR] {rel}: source file missing at {src_path}")
        return False, 0.0, 0

    src_lines = src_path.read_text(encoding="utf-8", errors="replace").splitlines()
    total_lines = len(src_lines)

    if not ann_path.is_file():
        tag = "WRN" if allow_missing else "ERR"
        print(f"[{tag}] {rel:48s} annotation missing ({ann_path.name})")
        return allow_missing, 0.0, 0

    ann_lines = ann_path.read_text(encoding="utf-8").splitlines()
    blocks: list[tuple[int, int, str]] = []
    problems: list[str] = []
    in_fence = False
    seen_block = False

    for line_no, raw in enumerate(ann_lines, 1):
        if raw.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = RE_BLOCK.match(raw)
        if m:
            seen_block = True
            s, e = int(m.group(1)), int(m.group(2) or m.group(1))
            blocks.append((s, e, m.group(3).strip()))
        elif raw.startswith("## ") or (raw.startswith("# ") and seen_block):
            problems.append(f"ann L{line_no}: illegal heading outside fence (use ### inside blocks): {raw[:68]}")

    if in_fence:
        problems.append("unclosed ``` code fence in annotation file")

    non_empty_all = [i for i, ln in enumerate(src_lines, 1) if ln.strip()]
    if non_empty_all and not blocks:
        problems.append("no `## Lx-Ly | Title` blocks found")

    covered: set[int] = set()
    prev_end = 0
    for s, e, _ in blocks:
        if s < 1 or s > e or e > total_lines:
            problems.append(f"out-of-bounds range L{s}-L{e} (source has {total_lines} lines)")
        if s <= prev_end:
            problems.append(f"overlapping or unsorted range L{s}-L{e} (previous block ended at L{prev_end})")
        prev_end = max(prev_end, e)
        covered.update(range(s, e + 1))

    focus_ranges = entry.get("focus")
    if file_mode == "sliced":
        if focus_ranges:
            target_non_empty: list[int] = []
            for rng in focus_ranges:
                fs, fe = int(rng[0]), int(rng[1])
                if fs < 1 or fs > fe or fe > total_lines:
                    problems.append(f"site.json focus range [{fs}, {fe}] out of bounds (source has {total_lines} lines)")
                    continue
                target_non_empty.extend(i for i in range(fs, fe + 1) if src_lines[i - 1].strip())
            uncovered = [ln for ln in target_non_empty if ln not in covered]
            cov_pct = 100.0 * (1.0 - len(uncovered) / max(1, len(target_non_empty)))
            if cov_pct < min_cov:
                problems.append(f"focus-range coverage {cov_pct:.1f}% < {min_cov:.1f}% (uncovered: {uncovered[:10]})")
            mode_tag = f"slice({len(covered)}/{total_lines}L)"
        else:
            # Implicit sliced file: blocks themselves define the focus windows; still report file ratio cleanly
            cov_pct = 100.0 if blocks else 0.0
            uncovered = []
            mode_tag = f"slice({len(covered)}/{total_lines}L)"
    else:
        uncovered = [ln for ln in non_empty_all if ln not in covered]
        cov_pct = 100.0 * (1.0 - len(uncovered) / max(1, len(non_empty_all)))
        if cov_pct < min_cov:
            problems.append(f"full-file coverage {cov_pct:.1f}% < {min_cov:.1f}%")
        mode_tag = "full"

    ok = len(problems) == 0
    status = "OK " if ok and (file_mode == "sliced" or cov_pct >= 98.0) else ("WRN" if ok else "ERR")
    tail = f"  uncovered: {uncovered[:10]}" if uncovered else ""
    print(f"[{status}] {rel:46s} [{mode_tag:15s}] {len(blocks):3d} blk  cov {cov_pct:5.1f}%{tail}")
    for p in problems:
        print(f"       - {p}")
    return ok, cov_pct, len(blocks)


def validate_site(site_target: Path, min_coverage: float = 95.0, allow_missing: bool = False) -> int:
    cfg_path = resolve_site_json(site_target)
    base = cfg_path.parent
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    site_mode = cfg.get("mode", "full")

    raw_repo = Path(cfg["repo_path"]).expanduser()
    repo = (base / raw_repo).resolve() if not raw_repo.is_absolute() else raw_repo.resolve()
    if not repo.is_dir():
        print(f"[ERR] Target repo_path does not exist: {repo}")
        return 1

    ann_dir = base / cfg.get("annotations_dir", "annotations")
    viz_dir = base / cfg.get("visuals_dir", "visuals")
    line_count_cache: dict[str, int] = {}
    doc_problems: list[str] = []
    referenced_viz: set[str] = set()
    total_refs = 0

    # 1. Validate overview.md + wiki/*.md
    docs_to_check: list[tuple[str, Path]] = []
    ov_file = cfg.get("overview_file", "overview.md")
    if ov_file:
        docs_to_check.append((ov_file, base / ov_file))
    ctx_file = cfg.get("context_file", "atlas_context.md")
    if ctx_file and (base / ctx_file).is_file():
        docs_to_check.append((ctx_file, base / ctx_file))
    for w in cfg.get("wiki", []):
        wfile = w.get("file", "")
        docs_to_check.append((f"wiki:{w.get('id', wfile)}", base / wfile))

    for label, doc_path in docs_to_check:
        if not doc_path.is_file():
            if label != "overview.md" or cfg.get("overview_file"):
                doc_problems.append(f"{label}: markdown file missing at {doc_path}")
            continue
        txt = doc_path.read_text(encoding="utf-8")
        for m in RE_VIZ_DIRECTIVE.finditer(txt):
            referenced_viz.add(m.group(1))
        total_refs += check_code_refs_in_text(label, txt, repo, line_count_cache, doc_problems)

    # 2. Validate visuals/*.js (existence + node --check + embedded code refs)
    node_bin = shutil.which("node")
    all_js_files: dict[str, Path] = {}
    if viz_dir.is_dir():
        for jf in sorted(viz_dir.glob("*.js")):
            all_js_files[jf.stem] = jf
    for vid in sorted(referenced_viz):
        if vid not in all_js_files:
            doc_problems.append(f"visuals/{vid}.js missing (referenced via `:::viz {vid}`)")

    for vid, jf in sorted(all_js_files.items()):
        jtxt = jf.read_text(encoding="utf-8")
        total_refs += check_code_refs_in_text(f"visuals/{jf.name}", jtxt, repo, line_count_cache, doc_problems)
        if node_bin:
            proc = subprocess.run([node_bin, "--check", str(jf)], capture_output=True, text=True)
            if proc.returncode != 0:
                err_line = (proc.stderr or proc.stdout).strip().splitlines()[0] if (proc.stderr or proc.stdout) else "syntax error"
                doc_problems.append(f"visuals/{jf.name}: JS syntax error: {err_line}")

    if docs_to_check or all_js_files:
        d_status = "OK " if not doc_problems else "ERR"
        print(
            f"[{d_status}] Wiki & Visuals: {len(docs_to_check)} docs, {len(all_js_files)} JS visuals, "
            f"{total_refs} code refs verified against {repo.name}"
        )
        for p in doc_problems:
            print(f"       - {p}")

    # 3. Locale: bundled catalog coverage + site.json i18n overrides (warnings only)
    tr = Translator.for_site(cfg)
    locale_notes = audit_site_locale(cfg)
    source = "bundled catalog" if tr.has_builtin_catalog else "no bundled catalog, English fallback"
    print(f"[{'OK ' if not locale_notes else 'WRN'}] Locale: lang={tr.lang} ({source})")
    for note in locale_notes:
        print(f"       - {note}")

    # 4. Validate chapter source files & annotations
    entries: list[dict] = []
    seen_paths: set[str] = set()
    for ch in cfg.get("chapters", []):
        ch_slice = ch.get("slice")
        for raw_f in ch.get("files", []):
            norm = normalize_file_entry(raw_f, default_slice=ch_slice)
            if norm["path"] not in seen_paths:
                seen_paths.add(norm["path"])
                entries.append(norm)
            elif norm.get("focus"):
                # Merge focus ranges if same file appears in multiple slices
                existing = next(e for e in entries if e["path"] == norm["path"])
                if existing.get("focus") is not None:
                    existing["focus"] = list(existing["focus"]) + list(norm["focus"])

    all_ok = len(doc_problems) == 0
    covs: list[float] = []
    total_blocks = 0
    for entry in entries:
        ok, cov, n_blk = validate_annotation_file(entry, site_mode, repo, ann_dir, min_coverage, allow_missing)
        all_ok = all_ok and ok
        covs.append(cov)
        total_blocks += n_blk

    avg_cov = sum(covs) / max(1, len(covs))
    summary = "PASSED" if all_ok else "FAILED"
    print(
        f"\n[{summary}] mode={site_mode} · {len(entries)} source files ({total_blocks} blocks, mean cov {avg_cov:.1f}%) "
        f"· {len(cfg.get('wiki', []))} wiki pages · {len(all_js_files)} visuals"
    )
    return 0 if all_ok else 1
