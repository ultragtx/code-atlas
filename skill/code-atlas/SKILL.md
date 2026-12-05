---
name: code-atlas
description: >-
  Builds 3-layer interactive codebase explorations using the standalone `code-atlas` CLI engine:
  (L1) interactive HTML/SVG architecture topology, (L2) DeepWiki-style cross-file mechanism pages
  powered by multi-view native HTML/SVG diagrams and concrete example-driven state machine steppers
  (instead of flat Mermaid), and (L3) side-by-side line-by-line or Feature-Slice (`focus` range)
  code walkthroughs with a local AI tutor (Claude Code or `agy`). Use this skill whenever the user wants to understand,
  visualize, or build an interactive web guide for either an entire repo or a specific feature slice
  of a large codebase.
---

# Code Atlas Skill (`code-atlas`)

`code-atlas` pairs a **standalone engine CLI** (`code-atlas`, decoupled from site content folders) with a **3-layer visual + source methodology** designed to surpass static Mermaid wikis:

1. **L1 · Panorama & Scope Map (`overview.md`)**: Interactive HTML/SVG system topology + scope boundaries + reading route.
2. **L2 · Cross-File Mechanism Wiki (`wiki/*.md` + `visuals/*.js`)**:
   - Synthesizes cross-file flows with structured tables, inline `file.py:Lx-Ly` hover/peek code chips, and **multiple complementary native HTML/SVG diagrams** (never single-dimensional Mermaid).
   - **Concrete Example State Machines (`Atlas.createStepper`)**: Steps through concrete toy traces (`T0 → T1 → ...`), updating FSM state nodes, queue/buffer/memory tables with diff highlights (`Atlas.diffVal`), and active `file:line` references in lockstep.
3. **L3 · Source Walkthrough (`annotations/<relpath>.md`)**:
   - Supports **`mode: "full"`** (100% line-by-line coverage for compact repos `< 2.5k` LOC) AND **`mode: "sliced"`** (`focus` line-range deep dives for huge repos `10k–500k` LOC, automatically folding unrelated code intervals while keeping real editor line numbers, symbol outline, and on-demand repo file browsing).

---

## Core Authoring Principles

1. **Engine / Data Separation**: Never copy server or frontend engine files into a site directory. Site directories contain ONLY `site.json`, `overview.md`, `wiki/*.md`, `visuals/*.js`, `annotations/**/*.md`, and `data/`.
2. **Multi-Diagram Native HTML/SVG Over Mermaid**:
   - Read [references/visual_primitives.md](./references/visual_primitives.md) before writing visuals.
   - Combine **2+ visual perspectives** per core mechanism (e.g., *Interactive State-Machine Stepper* + *Physical Memory / Tensor Layout*, or *Layered Topology* + *Multi-Process / Stream Swimlane Timeline*).
   - Every visual node or step MUST bind real repo coordinates via `Atlas.ref('pkg/mod.py:42-68', 'label')` or `data-ref="pkg/mod.py:42-68"` so readers can hover-preview or open the Code Peek Drawer without losing their place.
3. **Concrete Trace State Machines**:
   - Whenever code has states, queues, caches, refcounts, frame buffers, or protocol phases, design a **concrete numeric/token trace** (e.g., `block_size=4, pool=4 blocks` or `3×80ms audio frames + barge-in`) and mount it with `Atlas.createStepper(...)`.
4. **Smart Scoping (`full` vs `sliced`)**:
   - Compact repo (`<= 2,500` LOC): use `--mode full` and cover `>= 98%` of non-empty lines across core files.
   - Large repo (`> 2,500` LOC): **DO NOT boil the ocean**. Use `--mode sliced --slice-id <slug>` focused on the requested feature or call chain! Use `code-atlas inspect` to find exact class/method `[Lstart-Lend]` spans and declare `"focus": [[s1, e1], ...]` in `site.json` (see [references/site_schema.md](./references/site_schema.md)).
5. **Follow Conversation Language (Single-Language Site)**:
   - Each generated site uses **one consistent natural language** matching the language the user is conversing in (`zh`, `en`, `ja`, `ko`, `fr`, `de`, etc.), unless the user explicitly requests a different output language. Never build a runtime language switcher on the finished site.
   - Pass `--lang <code>` to `code-atlas init` and set `"lang": "<code>"` in `site.json`.
   - Write **all** generated prose in that language — `site.json` titles/subtitles/badges/`tutor` persona, `overview.md`, `wiki/*.md`, all node/step labels and explanations in `visuals/*.js`, every `annotations/<relpath>.md` block, `atlas_context.md`, and subagent prompts — while keeping file paths, code identifiers, and AST symbol names in their exact original source form.
   - The web shell and AI tutor ship with built-in locales for `zh`, `en`, and `ja` (`code-atlas init --help` lists them). For any other language (e.g., `ko`, `de`, `fr`), translate the UI and tutor strings under `"i18n": {"web": {...}, "tutor": {...}}` in `site.json` (keys and English source text: `code_atlas/locales/en.json`; see [references/site_schema.md](./references/site_schema.md)), then run `code-atlas validate` — it reports how many strings still fall back to English and flags mistyped keys.

---

## 5-Step Execution Workflow

### Step 1: Inspect Target Repo & Map Call-Chain Spans

Use the `code-atlas` CLI inspector to get exact file line counts and AST symbol `[Lstart-Lend]` spans:

```bash
code-atlas inspect /path/to/repo --path optional/subdir
code-atlas inspect /path/to/repo --grep "TargetClass|target_hook"
```

Decide `mode: "full"` vs `mode: "sliced"`, design **2–5 L2 Wiki mechanism pages** (each planning 1–2 interactive HTML/SVG visuals or state machines), and group target files/focus-ranges into logical chapters.

### Step 2: Initialize Site Skeleton (or Add a Slice)

```bash
# New full-repo site (set --lang to match user conversation language, e.g. zh / en / ja):
code-atlas init --repo /path/to/repo --out guide/<name> --lang zh --mode full --port 8777

# New feature-slice site on a large repo:
code-atlas init --repo /path/to/repo --out guide/<name> --lang en --mode sliced \
  --slice-id duplex-session --slice-title "Duplex Session Scheduling" --port 8778

# Add another slice later to an existing site:
code-atlas add-slice guide/<name> --id barge-in --title "Barge-in & Control Fencing"
```

Curate `<site>/site.json` following [references/site_schema.md](./references/site_schema.md).

### Step 3: Author L1/L2 Wiki, Freeform HTML/SVG Visuals, & L3 Annotations in Parallel

Read [references/visual_primitives.md](./references/visual_primitives.md) and [references/annotation_spec.md](./references/annotation_spec.md).

For non-trivial sites, **parallelize across `self` subagents** with disjoint file ownership:
- **Visual & Wiki Subagent(s)**: Author `overview.md`, `wiki/*.md`, and interactive `visuals/*.js` (`Atlas.register('<id>', ...)`).
- **Annotation Subagent(s)**: Author `annotations/<relpath>.md` (100% coverage of full files in `full` mode, or 100% coverage of declared `focus` ranges in `sliced` mode).
- **Distilled Build Context (`<site>/atlas_context.md`)**: At the end of authoring, distill a concise **1,000–1,500 word Author's Mental Model & Gotchas Note** (`atlas_context.md`) summarizing the site's file/wiki map, cross-file invariants, and non-obvious implementation traps. `code-atlas serve` automatically mounts `<site>` via `--add-dir` and injects `atlas_context.md` into Turn 1 of every new Q&A session so the AI tutor inherits the site-builder's global insight at minimal token cost.

### Step 4: Validate Zero Broken Refs, JS Syntax, & Coverage

Always run validation inside the sandbox before serving:

```bash
code-atlas validate guide/<name>
```

`code-atlas validate` verifies:
- Every `:::viz <id>` has `visuals/<id>.js` and passes `node --check`;
- Every `file:Lx-Ly` reference across `overview.md`, `wiki/*.md`, and `visuals/*.js` points to an existing file in `repo_path` with `1 <= x <= y <= actual_line_count`;
- Every `annotations/<relpath>.md` satisfies strict `## Lx-Ly | Title` formatting, non-overlap, and `>= 95%` coverage of full files or `focus` ranges.

### Step 5: Serve Live (with AI Tutor) or Export Offline HTML

Because `code-atlas serve` bridges Q&A to a local agent CLI — `claude` by default, or `agy` — which writes session state under your home directory (`~/.claude/`, `~/.gemini/antigravity-cli/`), start it outside the sandbox (`BypassSandbox: true`, `IsDaemon: true`) or provide the command to the user:

```bash
code-atlas serve guide/<name> --port 8778
```

To export a zero-server static HTML bundle for sharing:

```bash
code-atlas export guide/<name> --out dist/<name>
```
