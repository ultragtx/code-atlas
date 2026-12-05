# Freeform HTML/SVG Visual & State-Machine Primitives (`atlas-ui.css` + `window.Atlas`)

Code Atlas deliberately avoids rigid diagram schemas and flat Mermaid charts. Every visual is **native HTML + SVG + JS** using theme-aware CSS classes from `atlas-ui.css` and interactive helpers on `window.Atlas`.

---

## 1. Two Ways to Embed Visuals in `overview.md` / `wiki/*.md` / `annotations/*.md`

### Option A (Recommended for Interactive State Machines & Multi-Tab Visuals): `:::viz <id>` + `visuals/<id>.js`
In Markdown, place a single line:
```markdown
:::viz kv-scheduler-fsm
```
Then create `<site>/visuals/kv-scheduler-fsm.js`:
```js
Atlas.register('kv-scheduler-fsm', (el, Atlas) => {
  // Render arbitrary HTML/SVG or mount Atlas.createStepper(el, { ... })
});
```
Benefits: clean JS file, validated automatically by `node --check` and `code-atlas validate`.

### Option B (Lightweight Inline Multi-Column / SVG Cards): ```` ```html-viz ````
Inside Markdown, write raw HTML/SVG directly inside a fenced `html-viz` block:
````markdown
```html-viz
<div class="viz-grid-2">
  <div class="v-node active">
    <div class="v-node-hdr">Producer <a class="code-ref" data-ref="pkg/prod.py:12-30">prod.py:12-30</a></div>
    <div class="v-node-sub">Pushes 80ms PCM frames into ring buffer</div>
  </div>
  ...
</div>
```
````

---

## 2. `window.Atlas` JavaScript SDK Reference

- **`Atlas.esc(str)`**: HTML-escapes dynamic strings.
- **`Atlas.hl(codeStr)`**: Returns syntax-highlighted HTML for code snippets inside cards.
- **`Atlas.ref('path/to/file.py:42-68', 'Optional Label')`**:
  Returns `<a class="code-ref" data-ref="path/to/file.py:42-68" href="#/file/path/to/file.py:42-68">...</a>`.
  - **Hovering** shows a live repo code preview popover!
  - **Clicking** opens the bottom Slide-Over Code Peek Drawer (with L3 explanation) without losing diagram scroll/step state!
  - On SVG `<g>` or `<rect>` elements, adding `class="clickable" data-ref="path/to/file.py:42-68"` also opens the Code Peek Drawer on click!
- **`Atlas.diffVal(prevVal, currVal)`**:
  Renders `<code>currVal</code>` when unchanged, or `<span class="val-diff"><span class="val-old">prev</span> → <span class="val-new">curr</span></span>` when mutated in the current step!
- **`Atlas.ask({ vizEl, label, vizContext, refs, file, start, end })`**:
  Opens the right-hand AI Tutor panel pre-loaded with **full live diagram context**:
  - **Auto-Ask Button Injection**: Every `.viz-card` header (and standalone `html-viz` card) automatically receives a `💬 问当前视图` / `💬 问这张图` button via `Atlas.enhanceVisuals` + `MutationObserver`, and drag-selecting any text inside a `.viz-card` / `.ca-stepper` pops up `💬 结合此图提问`!
  - **Automatic Live State Extraction (`Atlas.captureVizContext(vizEl)`)**: Whenever the user asks about a diagram (via button or text selection), the SDK automatically serializes the live DOM state — active `.ca-scen-btn.active` / `.ca-step-pill.active` toggles, slider values, `.q-lane` queues, `.swim-row` timelines, `.mem-block` cells, `.v-node` cards, `table.snap-tbl` matrices, `<svg>` `<g>` node states, AND all `[data-ref]` coordinates (resolved across multiple source files on the backend!).
  - **Best Practice for Rich AI Grounding**: Put `data-ref="pkg/file.py:L1-L2"` (or `Atlas.ref(...)`) on key nodes/branches, use `.ca-scen-btn.active` / `.ca-step-pill.active` on mode toggles, and optionally attach `cardEl._atlasDescribe = () => '...'` if a custom canvas/chart computes hidden mathematical state not shown in DOM text.
- **`Atlas.createStepper(mountEl, config)`**:
  Mounts a complete **Interactive Concrete-Example State Machine / Trace Player** with scenario tabs, reset / prev / auto-play / next controls, clickable step timeline pills, `←/→` keyboard shortcuts, active step explanation banner, and an ask-this-step button (control labels follow the site `lang`) (which sends the full trajectory summary + current step's live FSM/queue/block/table DOM + multi-file source snippets)!

### `Atlas.createStepper` Pattern (Copy & Customize)

```js
Atlas.register('my-state-machine', (el, Atlas) => {
  Atlas.createStepper(el, {
    title: 'Scheduler × BlockManager 耦合状态机推演',
    badge: 'Concrete Trace FSM',
    subtitle: '物理池 4 块 · block_size=4 tokens',
    scenarios: [
      {
        id: 'prefix-hit',
        title: '场景 A：共享前缀命中与引用计数',
        steps: [
          {
            short: 'T0 入队',
            title: 'Seq A 与 Seq B 提交进入 waiting 队列',
            stateTag: 'NEW → WAITING',
            badgeTone: 'blue',
            refs: ['nanovllm/engine/llm_engine.py:48-55', 'nanovllm/engine/sequence.py:24-45'],
            explain: '两条请求都携带前缀 `[10,11,12,13]`，此时尚未分配任何物理 KV 块。',
            snapshot: { waiting: ['SeqA(6 tok)', 'SeqB(6 tok)'], running: [], free: [0, 1, 2, 3] },
            fsmActive: 'WAITING',
            blocks: [
              { id: 0, st: 'free', ref: 0, hash: '-' },
              { id: 1, st: 'free', ref: 0, hash: '-' },
            ],
          },
          // ... T1, T2, T3 ...
        ],
      },
    ],
    render(step, idx, stageEl, scenario, prevStep) {
      // Render 100% custom HTML + SVG combining:
      // 1. Left: SVG or HTML State Machine graph highlighting `step.fsmActive`
      // 2. Right: Live queues + `.mem-grid` physical blocks + `Atlas.diffVal` table!
      stageEl.innerHTML = `<div class="viz-split">...</div>`;
    },
  });
});
```

---

## 3. Ready-to-Use CSS Primitives (`atlas-ui.css`) & Global SVG Markers

### Layout & Cards
- `.viz-card` > `.viz-head` (`.viz-title`, `.viz-sub`) + `.viz-body` + `.viz-foot`
- `.viz-split` (2-column asymmetric `1fr : 1.15fr`), `.viz-grid-2`, `.viz-grid-3`, `.viz-grid-4`
- Badges: `.v-badge.blue` | `.green` | `.amber` | `.purple` | `.red` | `.gray`

### Topology & FSM Nodes
- `.v-node` + state modifiers: `.active` (blue glow), `.ok` (green), `.warn` (amber), `.err` (red), `.purple`, `.dim` (faded 42%)
- Inside `.v-node`: `.v-node-hdr`, `.v-node-sub`, `.v-kv` (key-value monospace row)

### Memory, Tensor, Slot, & Queue Strips
- `.mem-grid` > `.mem-block` (`.free`, `.used`, `.shared`, `.evicted`, `.mutated` pulse animation)
- `.slot-strip` > `.slot-cell` (`.hi`, `.cached`, `.pad`)
- `.q-lane` > `.q-lbl` + `.q-item`
- `.snap-tbl` (clean bordered table for variable/register snapshots + `Atlas.diffVal(prev, curr)`)

### Multi-Process / CPU-GPU / Duplex Audio Swimlanes
- `.swim-table` > `.swim-row` > `.swim-label` + `.swim-track` > `.swim-seg` (`.blue`, `.green`, `.amber`, `.purple`, `.red`, `.idle` with `style="flex: <weight>"` or `width: <pct>%`)

### SVG Classes & Pre-Injected Arrow Markers
Every page pre-injects `<defs>` arrow markers that automatically adapt to Light & Dark themes:
- `marker-end="url(#ca-arrow)"` (neutral)
- `marker-end="url(#ca-arrow-accent)"` (blue)
- `marker-end="url(#ca-arrow-green)"` (green)
- `marker-end="url(#ca-arrow-amber)"` (amber)
- `marker-end="url(#ca-arrow-red)"` (red)
- `marker-end="url(#ca-arrow-purple)"` (purple)

SVG helper classes on `<svg class="ca-svg" viewBox="0 0 820 300">`:
- Shapes: `.box`, `.box-active`, `.box-ok`, `.box-warn`, `.box-err`, `.box-purple`
- Paths/Lines: `.edge`, `.edge-active` (animated dashed flow!), `.edge-green`, `.edge-amber`, `.edge-red`
- Text: `.strong-txt`, `.muted-txt`, `.mono`
- Interactivity: `<g class="clickable" data-ref="pkg/file.py:20-40">` (hover highlights stroke, click opens Code Peek Drawer!)
