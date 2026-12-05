# Code Atlas (`code-atlas`)

**Code Atlas** is a standalone, zero-dependency 3-layer interactive codebase comprehension engine & companion AI agent skill that combines:

1. **L1 · Interactive Architecture Panorama (`overview.md`)**: Native HTML/SVG system topology and scope maps with hover code previews.
2. **L2 · DeepWiki-Style Mechanism Pages Upgraded with Multi-View HTML/SVG & Concrete State Machines (`wiki/*.md` + `visuals/*.js`)**:
   - Replaces flat single-perspective Mermaid charts with **unconstrained HTML/SVG multi-diagram layouts** (memory/tensor layout inspectors, multi-process swimlanes, layered dataflow maps) and **example-driven interactive state-machine steppers (`Atlas.createStepper`)**.
   - Every `file:line` chip supports **hover code preview** and a **Slide-Over Code Peek Drawer** so you can inspect real source + L3 annotations without losing your step in a diagram.
3. **L3 · Full-Repo OR Scoped Feature-Slice Code Walkthrough (`annotations/*.md`)**:
   - **Full Mode (`mode: "full"`)**: 100% line-by-line side-by-side reader for compact repos (e.g., `nano-vllm`).
   - **Sliced Mode (`mode: "sliced"`)**: Focus-Range deep dives (`focus: [[L_start, L_end], ...]`) for massive production repos (e.g., `sglang-omni`, `vLLM`), automatically collapsing unrelated intervals into 1-click expandable context bars while enabling instant `⌘/Ctrl+K` browsing of any file in the repository.
4. **Embedded AI Tutor (Claude Code by default, or `agy`)**:
   - Ask about **code lines**, **explanation prose**, **Wiki sections**, or **individual state-machine steps** (`💬 Ask Step`), with independent by-the-way topic threads, multi-turn follow-ups, and CLI model sync.
   - The engine is picked in the tutor panel's options (`claude` is the default when installed; set `"tutor": {"backend": "agy"}` in `site.json` to change a site's default). The Claude backend runs `claude -p` with read-only tools only (Read / Grep / Glob).

## Languages

Each site is built in one language, set by `--lang` / `site.json` `"lang"`. All user-facing strings — web UI, live diagram snapshots, the tutor prompt, and `init` starter content — live in `code_atlas/locales/<lang>.json` (built in: `zh`, `en`, `ja`). Other languages fall back to English and can be translated per site via `site.json` `"i18n"`; `code-atlas validate` reports what is still untranslated. To add a bundled language, copy `en.json`, translate it, and run the tests:

```bash
python -m unittest discover tests
```

## Installation & Global Setup

```bash
# 1. Symlink standalone CLI (zero third-party pip packages required, Python >= 3.10):
mkdir -p ~/.local/bin
ln -sf "$(pwd)/bin/code-atlas" ~/.local/bin/code-atlas

# (Or editable pip install):
pip install -e .

# 2. Register companion skill globally for Antigravity:
mkdir -p ~/.gemini/config/skills
ln -sf "$(pwd)/skill/code-atlas" ~/.gemini/config/skills/code-atlas
```

## CLI Commands

```bash
# Inspect repository AST symbol line-spans & grep matches (for planning slices):
code-atlas inspect /path/to/repo --grep "Duplex|Session"

# Initialize a pure-content walkthrough site (zero engine duplication):
code-atlas init --repo /path/to/repo --out ./guide/my-site --mode sliced --slice-id core-flow

# Add a new feature slice to an existing site:
code-atlas add-slice ./guide/my-site --id barge-in --title "Interrupt & State Rollback"

# Validate site.json, Wiki/Visual code-ref bounds, JS syntax, and annotation coverage:
code-atlas validate ./guide/my-site

# Serve locally with the live AI Tutor SSE bridge (claude / agy):
code-atlas serve ./guide/my-site --port 8778

# Export standalone static offline HTML bundle:
code-atlas export ./guide/my-site --out ./dist/my-site
```
