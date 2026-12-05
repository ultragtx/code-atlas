# `site.json` Schema Reference (v2)

Every Code Atlas site folder is pure data driven by `site.json`:

```json
{
  "schema_version": 2,
  "lang": "zh",
  "mode": "sliced",
  "title": "SGLang-Omni · 全双工模型与会话调度精读",
  "brand_main": "SGLang-Omni",
  "brand_sub": "Duplex Atlas",
  "repo_path": "../repos/sglang-omni",
  "commit": "auto",
  "port": 8778,
  "overview_file": "overview.md",
  "tutor": {
    "role": "资深多模态与全双工推理基础设施导师",
    "reader_profile": "熟悉 PyTorch、vLLM/SGLang 与流式语音/Omni 模型，关注帧级双工状态机、KV 保持与低延迟调度。",
    "example_anchor": "结合具体帧周期（如 80ms/1000ms unit）、队列状态与张量 shape 手算推演",
    "backend": "claude"
  },
  "slices": [
    {
      "id": "duplex-session",
      "title": "Duplex 帧级会话与双工模型推理",
      "summary": "从 Realtime SessionBridge、SessionGraph 有状态流式 DAG 到 Thinker/Talker 原生双工步进"
    }
  ],
  "wiki": [
    {
      "id": "duplex-architecture",
      "title": "全双工架构全景与流式 DAG",
      "subtitle": "Realtime WebSocket ↔ Coordinator SessionGraph ↔ Stage SessionScheduler",
      "badge": "多图联动",
      "slice": "duplex-session",
      "file": "wiki/01-duplex-architecture.md"
    },
    {
      "id": "unit-step-fsm",
      "title": "帧级会话状态机与 Thinker/Talker 协同",
      "subtitle": "按具体帧序列推演 LISTEN / SPEAK / BYPASS / BARGE-IN 状态跃迁",
      "badge": "样例状态机",
      "slice": "duplex-session",
      "file": "wiki/02-unit-step-fsm.md"
    }
  ],
  "chapters": [
    {
      "id": "ch1",
      "slice": "duplex-session",
      "title": "第 1 章 · 会话图与跨阶段双工调度",
      "desc": "追踪一个全双工 Session 如何跨 Stage 建立持久化状态并按帧推进。",
      "files": [
        {
          "path": "sglang_omni/pipeline/session_graph.py",
          "focus": [[1, 145], [260, 420]],
          "note": "聚焦 SessionGraph 拓扑构建与双工帧路由"
        },
        "sglang_omni/models/nemotron_voicechat/duplex_ar.py"
      ]
    }
  ]
}
```

## Field Notes
- `lang`: BCP 47 language tag matching the user's conversation language (`"zh"`, `"en"`, `"ja"`, `"ko"`, `"fr"`, `"de"`, …; defaults to `"zh"` if omitted for backward compatibility). Selects the locale for the web UI chrome, the live diagram snapshots sent to the tutor, and the `agy` tutor system prompt / response-language rule. Built-in catalogs live in `code_atlas/locales/<lang>.json` (currently `zh`, `en`, `ja`); lookup falls back from the most specific tag to English (`ja-JP` → `ja` → `en`).
- `i18n` *(optional object)*: Per-site string overrides by namespace — `"web"` (UI labels, tooltips, snapshot labels) and `"tutor"` (prompt section headers, persona defaults, status messages). Use it to translate a language without a built-in catalog or to reword individual labels. Keys and `{placeholder}` names must match `code_atlas/locales/en.json`; a translation may omit a placeholder but never add a new one. `code-atlas validate` lists untranslated strings and unknown keys.
  ```json
  "i18n": {
    "web":   { "tutor_btn": "💬 AI 튜터", "send_ask": "질문하기", "step_next": "다음 ▶" },
    "tutor": { "hdr_question": "[질문]", "status_queued": "이전 질문에 답변 중입니다. 대기 중…" }
  }
  ```
- `ui` *(legacy)*: Same as `"i18n": {"web": {...}}`; still honoured for older sites.
- `tutor.backend` *(optional)*: Default tutor engine for this site, `"claude"` (Claude Code, the default) or `"agy"`. Readers can still switch engines in the tutor panel; if the chosen CLI is not installed the server falls back to the other one.
- `mode`: `"full"` (expects ~100% coverage on every file in `chapters[].files`) or `"sliced"` (supports per-file `"focus": [[s1, e1], ...]` ranges for large files while still allowing full-file strings for small self-contained files by setting `"mode": "full"` on that file entry or covering its core functions).
- `chapters[].files[]`: Either a string `"rel/path.py"` or an object `{"path": "rel/path.py", "focus": [[start, end], ...], "note": "...", "mode": "sliced" | "full"}`.
