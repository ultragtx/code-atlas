# L3 Source Annotation Specification (`annotations/<relpath>.md`)

Code Atlas supports **two modes** for L3 source annotations:
1. **`full` mode** (for compact repos or self-contained core files): covers `>= 98%` of non-empty lines in the file.
2. **`sliced` (`focus` range) mode** (for large files like a 5,000-line scheduler where only specific classes/methods belong to the current Feature Slice): covers `>= 98%` of non-empty lines inside the declared `focus` ranges `[[start1, end1], [start2, end2]]`, while the UI automatically collapses unannotated non-focus intervals into expandable context bars.

---

## Strict Structural Rules (Parsed by Regex & Checked by `code-atlas validate`)

1. **File Path Mapping**:
   - Source `<repo>/<relpath>` maps to `<site>/annotations/<relpath>.md` (e.g., `sglang_omni/scheduling/session.py` → `annotations/sglang_omni/scheduling/session.py.md`).
2. **Top-of-File Header & Overview**:
   - Line 1: `# <relpath> — <One-line core responsibility in site's target lang>`
   - Overview section (before the first `## L...` block): 3–6 concise bullets (in the site's target `lang`) explaining this file's role in the call chain, key invariants, and upstream/downstream links (`pkg/caller.py:42-55`).
   - Do **NOT** use any `## ` headings in the overview section.
3. **Block Header Syntax (Strict Regex `^## L(\d+)(?:-L?(\d+))?\s*\|\s*(.+)$`)**:
   - Range block: `## L12-L28 | <Symbol or Phase>: <Concise summary in site's target lang>`
   - Single-line block: `## L5 | <Concise summary in site's target lang>`
   - Rules:
     - `1 <= start <= end <= total_lines` (verify exact line numbers first!).
     - Strictly ascending and **never overlapping** (`next.start > prev.end`).
     - Granularity: **3–25 lines per block** (never lump a 90-line method into one giant block — split by logical phase: guard checks → fast path → core loop → fallback/cleanup).
     - Inside block bodies, **NEVER** use `# ` or `## ` headings (use `###` or bold bullets instead). Always close triple-backtick code fences.
4. **Depth & Content Quality**:
   - Explain **Why & How** (design trade-offs, invariants, edge cases), never restate syntax.
   - Include **concrete tensor shapes, byte layouts, or toy numeric traces** where applicable.
   - Cross-link callers/callees with backtick refs like `` `nanovllm/engine/block_manager.py:64-82` `` (which automatically become hover-preview + click-peek chips!).
   - You can even embed a `:::viz <id>` or ```` ```html-viz ```` card inside a complex block if a mini memory/bitfield diagram clarifies tricky pointer math!
