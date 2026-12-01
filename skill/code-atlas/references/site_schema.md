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
  "repo_path": "../../study/repos/sglang-omni",
  "commit": "auto",
  "port": 8778,
  "overview_file": "overview.md",
  "tutor": {
    "role": "资深多模态与全双工推理基础设施导师",
    "reader_profile": "熟悉 PyTorch、vLLM/SGLang 与流式语音/Omni 模型，关注帧级双工状态机、KV 保持与低延迟调度。",
    "example_anchor": "结合具体帧周期（如 80ms/1000ms unit）、队列状态与张量 shape 手算推演"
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
- `lang`: Natural language code matching the user's conversation language (`"zh"`, `"en"`, `"ja"`, `"ko"`, `"fr"`, `"de"`, etc.; defaults to `"zh"` if omitted for backward compatibility). Controls both Web UI chrome (`zh` / `en` built in) and the `agy` AI Tutor system prompt & response language rule.
- `ui` *(optional object)*: Overrides any Web UI chrome label when `lang` is a third language other than `zh` or `en` (e.g., `"ja"` or `"ko"`). Key labels you can override in ~20 lines:
  `toggle_nav`, `mode_sliced`, `mode_full`, `quick_open_label`, `sess_isolated`, `sess_cont_label`, `sess_cont_pending`, `sess_reset`, `theme_dark`, `theme_light`, `tutor_btn`, `slice_lens`, `explorer_hdr`, `nav_home`, `nav_wiki_sec`, `nav_code_sec`, `nav_slice_tag`, `nav_all_hist`, `outline_symbols_hdr`, `outline_toc_hdr`, `outline_filter_ph`, `crumb_home`, `viz_ask_view`, `viz_ask_diag`, `step_scen_lbl`, `step_prev`, `step_play`, `step_pause`, `step_next`, `step_ask`, `peek_badge`, `peek_ask_btn`, `peek_jump_btn`, `ask_title`, `hist_btn_label`, `new_q_btn`, `send_ask`, `send_followup`, `inp_ph_ask`, `badge_isolated`, `badge_cont_first`.
- `mode`: `"full"` (expects ~100% coverage on every file in `chapters[].files`) or `"sliced"` (supports per-file `"focus": [[s1, e1], ...]` ranges for large files while still allowing full-file strings for small self-contained files by setting `"mode": "full"` on that file entry or covering its core functions).
- `chapters[].files[]`: Either a string `"rel/path.py"` or an object `{"path": "rel/path.py", "focus": [[start, end], ...], "note": "...", "mode": "sliced" | "full"}`.
