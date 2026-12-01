/* ==========================================================================
   Code Atlas · Freeform Visual & State-Machine SDK (`window.Atlas`)
   Includes Build-Time Locale Dictionary, Live Visual Context Extractor & Auto-Ask
   ========================================================================== */
'use strict';

(function () {
  const registry = new Map();
  const loadingScripts = new Map();
  let lastInteractedEl = null;

  /* ------------------------------------------------------------------ */
  /* Build-Time Locale & UI Dictionary (`zh` / `en` + `site.json` `ui`)  */
  /* ------------------------------------------------------------------ */
  const I18N = {
    zh: {
      site_default_title: 'Code Atlas · 架构图解与源码精读',
      toggle_nav: '☰ 左栏',
      toggle_nav_tip: '折叠/展开左侧栏 (⌘/Ctrl+B)',
      mode_sliced: '局部切片精读',
      mode_full: '全仓全景精读',
      quick_open_label: '🔍 搜源码',
      quick_open_tip: '快速搜索并打开仓库内任意源文件 (⌘/Ctrl+K)',
      sess_isolated: '⚡ 按题全新',
      sess_isolated_tip: '每次发起新问题都创建彻底干净的独立 Session（双目录挂载 + 自动注入建站内参；同题内可追问）',
      sess_cont_label: '🔗 连续研读',
      sess_cont_pending: '(待建)',
      sess_cont_tip: '跨页面、跨图表提问共享同一个连续研读 Session，保留你之前的提问脉络',
      sess_reset: '🔄 新开',
      sess_reset_tip: '清空当前连续研读记忆，下一问起开启一个全新的连续 Session',
      static_bundle: '静态离线包',
      theme_dark: '🌙 暗色',
      theme_light: '☀️ 亮色',
      theme_tip: '切换亮色 / 暗色主题',
      tutor_btn: '💬 导师问答',
      slice_lens: '🎯 专题透镜',
      all_slices: '全部专题 ({n})',
      explorer_hdr: '专题图解与源码 · EXPLORER',
      nav_home: '🏠 架构全景与导读',
      nav_wiki_sec: '🗺️ 专题图解 · WIKI',
      nav_code_sec: '🔬 源码精读 · CODE',
      nav_slice_tag: '切片',
      nav_adhoc_sec: '📂 临时查阅源码',
      nav_res_sec: '资料',
      nav_all_hist: '🗂 全部问答记录',
      outline_filter_ph: '筛选章节 / 图表 / 函数名…',
      outline_symbols_hdr: '符号大纲 · SYMBOLS',
      outline_toc_hdr: '本页章节与图表 · TOC',
      outline_no_match: '无匹配符号',
      outline_no_sym: '本文件无类或函数定义',
      outline_focus_tag: '重点',
      outline_no_sec: '本页暂无小节标题',
      jump_sym_tip: '跳转到 {name} (L{line})',
      crumb_home: '架构全景',
      home_meta: '仓库：<code>{repo}</code> @ <code>{commit}</code> · 模式：<b>{mode}</b> · 已覆盖 {ann}/{totalFiles} 个核心文件 · 阅读进度 {done}/{totalLines} 行',
      home_mode_sliced: '局部功能深度切片 (Sliced)',
      home_mode_full: '全量逐行精读 (Full)',
      home_l2_hdr: '🗺️ 深度机制图解与交互状态机（L2 专题页）',
      home_l2_sub_default: '点击查看跨文件多维 HTML/SVG 架构图与样例状态机推演',
      home_l3_sliced_hdr: '🔬 源码关键切片精读（L3 代码阅读器）',
      home_l3_full_hdr: '🔬 源码逐行精读（L3 代码阅读器）',
      home_file_sliced_stat: '重点切片/{n}行',
      home_file_full_stat: '{n}行',
      loading_wiki: '加载专题图解页…',
      page_prefix_wiki: '专题：{title}',
      back_overview: '← 返回全景',
      back_arch: '← 架构全景',
      wiki_ref_tip: '提示：悬浮页面内任意 <code>⌗ 文件:行号</code> 可预览源码，点击可拉出底部源码对照抽屉',
      prev_wiki: '← 上一专题：{title}',
      next_wiki: '下一专题：{title} →',
      enter_l3: '进入源码逐行精读 →',
      loading_file: '加载源码与逐行讲解…',
      open_file_err: '无法打开文件',
      back_home: '返回首页',
      page_prefix_file: '源码：{path}',
      err_static_missing_file: '静态导出包仅包含当前切片内声明的源文件',
      err_file_not_found: '找不到源码文件: {path}',
      fold_collapsed: '⋯ 已折叠非当前切片代码 <b>L{s}–L{e}</b>（共 {n} 行）',
      fold_still: '⋯ 仍折叠 <b>L{s}–L{e}</b>（{n} 行）',
      unfold_all: '▾ 展开全部源码',
      unfold_rest: '▾ 展开剩余全部',
      unfold_ctx: '▾ 展开前后 22 行上下文',
      ctx_lines_lbl: '（上下文代码 L{s}-L{e}）',
      unfolded_lbl: '（已展开非焦点源码 L{s}-L{e}，可点行号直接向导师提问）',
      ask_seg_btn: '问这段',
      gap_code_lbl: '（间隔代码 / 导入与辅助声明）',
      unannotated_file_lbl: '（当前文件未预置静态讲解卡片，可直接点击左侧任意行号或划选代码向导师提问）',
      slice_banner_badge: '局部功能切片视图',
      slice_banner_body: '本文件共 <b>{total}</b> 行，当前仅展开与本专题直接相关的 <b>{blocks}</b> 个核心代码段{note}；折叠区随时可一键展开原代码。',
      expand_file_btn: '展开全文件源码',
      adhoc_badge: '仓库即时浏览',
      file_stat_bar: '<code>{file}</code> · {lines} 行{ch} · {blocks} 个精读块',
      finish_slice_nav: '读完本组切片 · 回到全景',
      peek_badge: '源码速览',
      peek_ask_btn: '💬 问这段代码',
      peek_jump_btn: '进入逐行精读 ↗',
      peek_loading: '读取源码片段…',
      peek_loc_total: '{path}:{rng} （全文件 {total} 行）',
      peek_l3_hdr: '对应 L3 精读卡片（L{s}-L{e}）',
      peek_no_card: '该区间暂无预置静态卡片，可点击上方「💬 问这段代码」直接向导师提问，或点击「进入逐行精读 ↗」查看完整上下文。',
      peek_err: '无法加载源码片段：{msg}',
      pop_click_hint: '点击打开速览抽屉',
      linked_viz_prefix: '关联图表：',
      qf_placeholder: '输入文件名或路径打开仓库内任意源文件（即便未列入当前切片也可直接阅读与提问）…',
      qf_empty: '没有匹配的仓库文件',
      qf_in_manifest: '已收录精读',
      qf_adhoc: '即时查阅',
      viz_default_title: '交互图表',
      viz_ask_view: '💬 问当前视图',
      viz_ask_view_tip: '自动提取当前图表的激活选项、数值状态与关联源码向 AI 导师提问',
      viz_ask_diag: '💬 问这张图',
      viz_inline_hint: '◈ 架构图解卡片（可划选图中任意文字或点右侧按钮结合上下文提问）',
      viz_loading: '加载交互图组件 <code>{id}</code>…',
      viz_err: '组件 <code>{id}</code> 渲染出错：{msg}',
      viz_missing: '未找到组件 <code>visuals/{id}.js</code>（请调用 <code>Atlas.register(\'{id}\', ...)</code>）。',
      step_default_title: '状态推演',
      step_scen_lbl: '样例场景：',
      step_reset_tip: '回到初始状态',
      step_prev: '◀ 上一步',
      step_prev_tip: '上一步 (←)',
      step_play: '▶ 自动推演',
      step_play_tip: '自动连续推演',
      step_pause: '⏸ 暂停',
      step_next: '下一步 ▶',
      step_next_tip: '下一步 (→)',
      step_ask: '💬 问这一步',
      step_ask_tip: '提取当前步骤完整状态机、队列/内存快照与多文件源码向导师提问',
      float_ask_lines: '💬 问这几行',
      float_ask_note: '📖 问这句讲解',
      float_ask_viz: '💬 结合此图提问',
      float_ask_doc: '📖 问这段讲解',
      float_followup: '↩ 追问这句',
      float_cancel_tip: '取消选择 (Esc)',
      quote_lbl_card: '讲解卡片',
      quote_lbl_note: '讲解原文',
      quote_lbl_viz: '图内划选内容',
      quote_lbl_wiki: '专题讲解',
      quote_lbl_overview: '导读原文',
      quote_lbl_answer: '导师回答摘录',
      quote_lbl_default: '讲解摘录',
      ask_title: '💬 导师问答',
      hist_btn_label: '🗂 历史',
      hist_btn_tip: '展开/收起历史话题列表',
      new_q_btn: '＋ 新问题',
      new_q_tip: '结束当前追问串，另起一个干净的新问题',
      close_tip: '关闭',
      hist_hdr: '话题记录',
      hist_sub: '点任意一条展开阅读或追问',
      hist_all_pages: '全部页面',
      comp_expand_bar: '✏️ 点击此处展开输入框提问…',
      comp_expand_followup: '↩ 点击此处继续追问当前话题（已聊 {n} 轮）…',
      expand_btn: '展开 ▴',
      collapse_btn: '收起 ▾',
      collapse_tip: '折叠输入区，放大上方回答阅读面积',
      opts_btn: '⚙️ 参数',
      opts_tip: '展开/收起模型与思考强度设置',
      opt_model: '模型',
      opt_follow_cli: '跟随 CLI',
      opt_cur_cli: '（当前：{m}）',
      opt_effort: '强度',
      opt_effort_def: '默认（跟随 CLI）',
      opt_withcode: '附带关联源码',
      send_ask: '发起提问',
      send_followup: '↩ 继续追问',
      send_offline: '静态离线模式',
      inp_ph_ask: '输入问题（自动附源码/专题/状态机上下文；⌘/Ctrl+Enter 发送）',
      inp_ph_followup: '针对上方回答继续追问…（⌘/Ctrl+Enter 发送）',
      inp_ph_offline: '静态离线包不支持实时调用本地 agy CLI（请用 code-atlas serve 启动）',
      badge_followup: '追问中 · {n} 轮',
      badge_cont_id: '🔗 连续 #{id}',
      badge_cont_first: '🔗 连续 · 首问',
      badge_isolated: '⚡ 全新会话',
      loc_global: '全局',
      loc_cur_topic: '当前话题',
      loc_wiki_fallback: '专题',
      clear_lbl: '清除',
      back_prev_thread: '↩ 回上一话题',
      merge_prev_thread: '↩ 并入上一话题追问',
      merge_prev_tip: '把当前新切换的图表/步骤快照带入上一个话题继续追问',
      ctx_selected_prefix: '划选：',
      ctx_viz_refs: '· 附带实时视图与 {n} 处源码',
      ctx_viz_only: '· 附带实时视图快照',
      ctx_preview_viz: '预览传给 AI 的图表上下文',
      ctx_preview_code: '预览代码',
      ctx_lines_n: '({n}行)',
      ctx_default: '当前 <b>{page}</b>（点行号问代码、点状态机「{askStep}」或划选讲解提问）',
      ctx_followup_quote: '📖 追问引用：',
      ctx_followup_viz: '◈ 附带状态机快照：',
      ctx_followup_on: '↩ 追问',
      thread_empty_html: '💡 支持四处直接提问：<br>1. <b>问代码</b>：点左侧行号或划选代码；<br>2. <b>问状态机</b>：在任意推演器点 <code>💬 问这一步</code>；<br>3. <b>问专题/讲解</b>：划选任意说明文字；<br>4. <b>追问回答</b>：在回答中划选文字点 <code>↩ 追问这句</code>。',
      thinking_new: '思考中… {s}s',
      thinking_followup: '追问思考中… {s}s',
      answering_status: '回答中… {s}s',
      done_status: '完成 {s}s{m}',
      err_prefix: '出错：{msg}',
      req_fail: '请求失败：{msg}',
      streaming_placeholder: '导师正在结合源码与状态上下文思考…',
      turn_session_lbl: '会话',
      turns_cnt: '{n} 轮',
      hist_click_sub: '点击展开阅读 / 追问',
      hist_empty: '当前上下文暂无记录{extra}。',
      hist_empty_extra: '（全站共 {n} 条，勾选「全部页面」查看）',
      all_hist_crumb: '全部问答',
      all_hist_hdr: '全部问答话题（{t} 个话题，共 {n} 轮）',
      all_hist_meta: '共 {n} 轮 · 会话 {cid}',
      all_hist_continue: '↩ 在侧栏继续追问',
      all_hist_none: '还没有问答记录。',
      status_switched_iso: '已切回「⚡ 按题全新 Session」：每次新问题将启动独立干净会话',
      status_switched_cont_id: '已切到「🔗 连续研读 Session #{id}」',
      status_switched_cont_new: '已切到「🔗 连续研读模式」：下一问起将跨页面保留上下文',
      status_reset_cont: '已清空旧的连续会话记忆，下一问将开启一个全新的连续研读 Session',
    },
    en: {
      site_default_title: 'Code Atlas · Interactive Architecture & Code Walkthrough',
      toggle_nav: '☰ Sidebar',
      toggle_nav_tip: 'Toggle left sidebar (⌘/Ctrl+B)',
      mode_sliced: 'Feature Slice',
      mode_full: 'Full Repo',
      quick_open_label: '🔍 Quick Open',
      quick_open_tip: 'Search and open any file in the repository (⌘/Ctrl+K)',
      sess_isolated: '⚡ Per-Question',
      sess_isolated_tip: 'Start a clean isolated session for each new question (dual-dir mounted + distilled site context injected; supports multi-turn follow-ups)',
      sess_cont_label: '🔗 Continuous',
      sess_cont_pending: '(new)',
      sess_cont_tip: 'Share one persistent session across pages and diagrams to retain prior context',
      sess_reset: '🔄 Reset',
      sess_reset_tip: 'Clear current continuous session memory and start fresh on the next question',
      static_bundle: 'Offline Bundle',
      theme_dark: '🌙 Dark',
      theme_light: '☀️ Light',
      theme_tip: 'Toggle light / dark theme',
      tutor_btn: '💬 AI Tutor',
      slice_lens: '🎯 Slice Lens',
      all_slices: 'All Slices ({n})',
      explorer_hdr: 'WIKI & SOURCE · EXPLORER',
      nav_home: '🏠 Architecture Overview',
      nav_wiki_sec: '🗺️ MECHANISM WIKI',
      nav_code_sec: '🔬 SOURCE WALKTHROUGH',
      nav_slice_tag: 'Slice',
      nav_adhoc_sec: '📂 AD-HOC FILE',
      nav_res_sec: 'RESOURCES',
      nav_all_hist: '🗂 Q&A History',
      outline_filter_ph: 'Filter sections / diagrams / symbols…',
      outline_symbols_hdr: 'SYMBOLS · OUTLINE',
      outline_toc_hdr: 'ON THIS PAGE · TOC',
      outline_no_match: 'No matching symbols',
      outline_no_sym: 'No classes or functions in this file',
      outline_focus_tag: 'Focus',
      outline_no_sec: 'No headings on this page',
      jump_sym_tip: 'Jump to {name} (L{line})',
      crumb_home: 'Overview',
      home_meta: 'Repo: <code>{repo}</code> @ <code>{commit}</code> · Mode: <b>{mode}</b> · Covered {ann}/{totalFiles} core files · Read {done}/{totalLines} lines',
      home_mode_sliced: 'Feature Slice (Sliced)',
      home_mode_full: 'Full Walkthrough (Full)',
      home_l2_hdr: '🗺️ Deep-Dive Visuals & State Machines (L2 Wiki)',
      home_l2_sub_default: 'Explore cross-file HTML/SVG architecture views and concrete state-machine traces',
      home_l3_sliced_hdr: '🔬 Focused Source Walkthrough (L3 Reader)',
      home_l3_full_hdr: '🔬 Line-by-Line Source Walkthrough (L3 Reader)',
      home_file_sliced_stat: 'slice/{n}L',
      home_file_full_stat: '{n}L',
      loading_wiki: 'Loading wiki page…',
      page_prefix_wiki: 'Wiki: {title}',
      back_overview: '← Overview',
      back_arch: '← Overview',
      wiki_ref_tip: 'Tip: Hover any <code>⌗ file:line</code> chip to preview source, or click to open the bottom Code Peek drawer',
      prev_wiki: '← Prev: {title}',
      next_wiki: 'Next: {title} →',
      enter_l3: 'Start Source Walkthrough →',
      loading_file: 'Loading source & walkthrough…',
      open_file_err: 'Unable to open file',
      back_home: 'Back to Overview',
      page_prefix_file: 'File: {path}',
      err_static_missing_file: 'Offline bundle only includes files declared in this slice',
      err_file_not_found: 'Source file not found: {path}',
      fold_collapsed: '⋯ Folded non-slice code <b>L{s}–L{e}</b> ({n} lines)',
      fold_still: '⋯ Still folded <b>L{s}–L{e}</b> ({n} lines)',
      unfold_all: '▾ Expand All',
      unfold_rest: '▾ Expand Remaining',
      unfold_ctx: '▾ Expand ±22 Context Lines',
      ctx_lines_lbl: '(Context lines L{s}-L{e})',
      unfolded_lbl: '(Expanded non-focus lines L{s}-L{e}; click any line number to ask AI Tutor)',
      ask_seg_btn: 'Ask',
      gap_code_lbl: '(Imports / boilerplate / helper declarations)',
      unannotated_file_lbl: '(No pre-built walkthrough cards for this file; click any line number or select code to ask AI Tutor)',
      slice_banner_badge: 'Feature Slice View',
      slice_banner_body: 'This file has <b>{total}</b> lines; showing <b>{blocks}</b> focused blocks for this slice{note}. Folded regions can be expanded anytime.',
      expand_file_btn: 'Expand Full File',
      adhoc_badge: 'Live Repo Browse',
      file_stat_bar: '<code>{file}</code> · {lines} lines{ch} · {blocks} walkthrough blocks',
      finish_slice_nav: 'Done · Back to Overview',
      peek_badge: 'Code Peek',
      peek_ask_btn: '💬 Ask Code',
      peek_jump_btn: 'Open Walkthrough ↗',
      peek_loading: 'Loading code snippet…',
      peek_loc_total: '{path}:{rng} ({total} lines total)',
      peek_l3_hdr: 'Walkthrough Card (L{s}-L{e})',
      peek_no_card: 'No pre-built card for this range. Click "💬 Ask Code" above to ask the AI Tutor, or "Open Walkthrough ↗" for full context.',
      peek_err: 'Failed to load snippet: {msg}',
      pop_click_hint: 'Click to open Code Peek',
      linked_viz_prefix: 'Diagram: ',
      qf_placeholder: 'Type file name or path to open any repository file (even outside current slice)…',
      qf_empty: 'No matching repository files',
      qf_in_manifest: 'Annotated',
      qf_adhoc: 'Live Source',
      viz_default_title: 'Interactive Visual',
      viz_ask_view: '💬 Ask View',
      viz_ask_view_tip: 'Ask AI Tutor with live diagram state, active controls, and linked source snippets',
      viz_ask_diag: '💬 Ask Diagram',
      viz_inline_hint: '◈ Architecture Visual (select any text inside or click right to ask with context)',
      viz_loading: 'Loading interactive visual <code>{id}</code>…',
      viz_err: 'Error rendering visual <code>{id}</code>: {msg}',
      viz_missing: 'Visual <code>visuals/{id}.js</code> not found (call <code>Atlas.register(\'{id}\', ...)</code>).',
      step_default_title: 'State Walkthrough',
      step_scen_lbl: 'Scenario:',
      step_reset_tip: 'Reset to initial step',
      step_prev: '◀ Prev',
      step_prev_tip: 'Previous step (←)',
      step_play: '▶ Auto',
      step_play_tip: 'Auto-step playback',
      step_pause: '⏸ Pause',
      step_next: 'Next ▶',
      step_next_tip: 'Next step (→)',
      step_ask: '💬 Ask Step',
      step_ask_tip: 'Ask AI Tutor with this step\'s FSM state, queue/memory snapshot, and source code',
      float_ask_lines: '💬 Ask Lines',
      float_ask_note: '📖 Ask Note',
      float_ask_viz: '💬 Ask with Diagram',
      float_ask_doc: '📖 Ask Passage',
      float_followup: '↩ Follow Up',
      float_cancel_tip: 'Clear selection (Esc)',
      quote_lbl_card: 'Walkthrough Card',
      quote_lbl_note: 'Walkthrough Excerpt',
      quote_lbl_viz: 'Diagram Selection',
      quote_lbl_wiki: 'Wiki Excerpt',
      quote_lbl_overview: 'Overview Excerpt',
      quote_lbl_answer: 'Tutor Answer Excerpt',
      quote_lbl_default: 'Excerpt',
      ask_title: '💬 AI Tutor',
      hist_btn_label: '🗂 History',
      hist_btn_tip: 'Toggle Q&A thread history',
      new_q_btn: '＋ New',
      new_q_tip: 'Start a clean new question thread',
      close_tip: 'Close',
      hist_hdr: 'Threads',
      hist_sub: 'Click any thread to read or follow up',
      hist_all_pages: 'All pages',
      comp_expand_bar: '✏️ Click to expand question box…',
      comp_expand_followup: '↩ Click to follow up on current thread ({n} turns)…',
      expand_btn: 'Expand ▴',
      collapse_btn: 'Hide ▾',
      collapse_tip: 'Collapse composer to enlarge reading area',
      opts_btn: '⚙️ Options',
      opts_tip: 'Toggle model & reasoning effort options',
      opt_model: 'Model',
      opt_follow_cli: 'Follow CLI',
      opt_cur_cli: ' ({m})',
      opt_effort: 'Effort',
      opt_effort_def: 'Default (CLI)',
      opt_withcode: 'Attach code',
      send_ask: 'Ask Tutor',
      send_followup: '↩ Follow Up',
      send_offline: 'Offline Mode',
      inp_ph_ask: 'Ask a question (auto-attaches code/wiki/diagram context; ⌘/Ctrl+Enter to send)',
      inp_ph_followup: 'Follow up on the answer above… (⌘/Ctrl+Enter to send)',
      inp_ph_offline: 'Offline bundle cannot invoke local agy CLI (run code-atlas serve for live Q&A)',
      badge_followup: 'Follow-up · {n}',
      badge_cont_id: '🔗 Cont #{id}',
      badge_cont_first: '🔗 Cont · New',
      badge_isolated: '⚡ Fresh Session',
      loc_global: 'Global',
      loc_cur_topic: 'Current Thread',
      loc_wiki_fallback: 'Wiki',
      clear_lbl: 'Clear',
      back_prev_thread: '↩ Previous thread',
      merge_prev_thread: '↩ Merge into previous thread',
      merge_prev_tip: 'Carry this diagram/step snapshot into the previous thread as a follow-up',
      ctx_selected_prefix: 'Selected: ',
      ctx_viz_refs: '· Live view + {n} code refs',
      ctx_viz_only: '· Live view snapshot',
      ctx_preview_viz: 'Preview diagram context sent to AI',
      ctx_preview_code: 'Preview code',
      ctx_lines_n: '({n} lines)',
      ctx_default: 'On <b>{page}</b> (click line numbers, "{askStep}", or select any text to ask)',
      ctx_followup_quote: '📖 Quote:',
      ctx_followup_viz: '◈ Attached view:',
      ctx_followup_on: '↩ Follow up on',
      thread_empty_html: '💡 Four ways to ask:<br>1. <b>Code</b>: click line numbers or select lines;<br>2. <b>State Machine</b>: click <code>💬 Ask Step</code> on any stepper;<br>3. <b>Wiki / Notes</b>: select any explanation text;<br>4. <b>Follow Up</b>: select text inside an answer and click <code>↩ Follow Up</code>.',
      thinking_new: 'Thinking… {s}s',
      thinking_followup: 'Following up… {s}s',
      answering_status: 'Streaming… {s}s',
      done_status: 'Done in {s}s{m}',
      err_prefix: 'Error: {msg}',
      req_fail: 'Request failed: {msg}',
      streaming_placeholder: 'Thinking with source code and live state context…',
      turn_session_lbl: 'Session',
      turns_cnt: '{n} turns',
      hist_click_sub: 'Click to read / follow up',
      hist_empty: 'No threads for this context yet{extra}.',
      hist_empty_extra: ' ({n} total across site; check "All pages")',
      all_hist_crumb: 'Q&A History',
      all_hist_hdr: 'All Q&A Threads ({t} threads, {n} turns)',
      all_hist_meta: '{n} turns · Session {cid}',
      all_hist_continue: '↩ Continue in Tutor Panel',
      all_hist_none: 'No Q&A history yet.',
      status_switched_iso: 'Switched to ⚡ Per-Question mode: each new question starts a clean isolated session',
      status_switched_cont_id: 'Switched to 🔗 Continuous Session #{id}',
      status_switched_cont_new: 'Switched to 🔗 Continuous mode: context persists across pages starting next question',
      status_reset_cont: 'Cleared continuous session memory; next question starts a fresh continuous session',
    },
  };

  let curLang = 'zh';
  let curDict = { ...I18N.zh };

  function isZh() {
    return /^zh/i.test(curLang || 'zh');
  }

  function setLocale(lang, customUi) {
    curLang = String(lang || 'zh').trim() || 'zh';
    const base = isZh() ? I18N.zh : I18N.en;
    curDict = { ...base, ...(customUi && typeof customUi === 'object' ? customUi : {}) };
    document.documentElement.setAttribute('lang', isZh() ? 'zh-CN' : curLang);
  }

  function t(key, vars) {
    let tmpl = curDict[key] ?? I18N.en[key] ?? I18N.zh[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        tmpl = String(tmpl).split(`{${k}}`).join(String(v ?? ''));
      }
    }
    return tmpl;
  }

  document.addEventListener(
    'mousedown',
    ev => {
      if (ev.target && ev.target.nodeType === 1) lastInteractedEl = ev.target;
    },
    true
  );

  const esc = s =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cleanText = s => String(s || '').replace(/\s+/g, ' ').trim();

  function formatMath(tex) {
    let h = esc(tex.trim());
    h = h
      .replace(/\\(?:text|mathrm|mathbf)\{([^{}]*)\}/g, '$1')
      .replace(/\\sum(?![A-Za-z])/g, '∑')
      .replace(/\\prod(?![A-Za-z])/g, '∏')
      .replace(/\\times(?![A-Za-z])/g, '×')
      .replace(/\\cdot(?![A-Za-z])/g, '·')
      .replace(/\\(?:le|leq)(?![A-Za-z])/g, '≤')
      .replace(/\\(?:ge|geq)(?![A-Za-z])/g, '≥')
      .replace(/\\(?:ne|neq)(?![A-Za-z])/g, '≠')
      .replace(/\\approx(?![A-Za-z])/g, '≈')
      .replace(/\\equiv(?![A-Za-z])/g, '≡')
      .replace(/\\(?:to|rightarrow)(?![A-Za-z])/g, '→')
      .replace(/\\leftarrow(?![A-Za-z])/g, '←')
      .replace(/\\(?:dots|cdots|ldots)(?![A-Za-z])/g, '…')
      .replace(/\\infty(?![A-Za-z])/g, '∞')
      .replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>')
      .replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>')
      .replace(/\^([A-Za-z0-9+-])/g, '<sup>$1</sup>')
      .replace(/_([A-Za-z0-9+-])/g, '<sub>$1</sub>');
    return `<span class="ca-math">${h}</span>`;
  }

  function parseRefString(raw) {
    const m = String(raw || '').trim().match(/^([^:#\s]+)(?:[:#]L?(\d+)(?:-L?(\d+))?)?$/);
    if (!m) return null;
    const path = m[1];
    const start = m[2] ? +m[2] : null;
    const end = m[3] ? +m[3] : start;
    return { path, start, end };
  }

  function formatHashHref(parsed) {
    if (!parsed) return '#/';
    const rng = parsed.start ? `:${parsed.start}${parsed.end && parsed.end !== parsed.start ? '-' + parsed.end : ''}` : '';
    return `#/file/${parsed.path}${rng}`;
  }

  function ref(refStr, label, extraCls = '') {
    const p = parseRefString(refStr);
    const shortDefault = p
      ? `${p.path.split('/').slice(-2).join('/')}${p.start ? ':' + p.start + (p.end && p.end !== p.start ? '-' + p.end : '') : ''}`
      : refStr;
    const disp = label || shortDefault;
    return `<a class="code-ref ${esc(extraCls)}" data-ref="${esc(refStr)}" href="${esc(formatHashHref(p))}">${esc(disp)}</a>`;
  }

  function diffVal(prev, curr) {
    const ps = String(prev ?? '—');
    const cs = String(curr ?? '—');
    if (prev === undefined || ps === cs) return `<code>${esc(cs)}</code>`;
    return `<span class="val-diff"><span class="val-old">${esc(ps)}</span><span>→</span><span class="val-new">${esc(cs)}</span></span>`;
  }

  function inlineLite(text) {
    if (!text) return '';
    const tokens = [];
    let masked = String(text).replace(/`([^`]+)`/g, (_, inner) => {
      const pm = inner.match(/^([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):L?(\d+)(?:-L?(\d+))?$/);
      const html = pm ? ref(inner) : `<code>${esc(inner)}</code>`;
      tokens.push(html);
      return `\x00T${tokens.length - 1}\x00`;
    });
    masked = masked.replace(/(?<!\$)\$(?!\$)(\S(?:[^$\n]*?\S)?)\$(?!\$)/g, (_, tex) => {
      tokens.push(formatMath(tex));
      return `\x00T${tokens.length - 1}\x00`;
    });
    let h = esc(masked)
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/&lt;code&gt;([\s\S]*?)&lt;\/code&gt;/gi, '<code>$1</code>')
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<strong>$1</strong>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return h.replace(/\x00T(\d+)\x00/g, (_, idx) => tokens[+idx]);
  }

  /* ------------------------------------------------------------------ */
  /* Universal Live Visual DOM & State Context Extractor                 */
  /* ------------------------------------------------------------------ */
  function findNearestHeading(el) {
    let cur = el;
    while (cur && cur !== document.body) {
      let prev = cur.previousElementSibling;
      while (prev) {
        if (/^H[1-4]$/.test(prev.tagName)) return cleanText(prev.textContent);
        prev = prev.previousElementSibling;
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function collectRefs(vizRoot, focusEl = null) {
    const priority = [];
    const secondary = [];
    const pushRef = (arr, raw) => {
      const r = cleanText(raw);
      if (r && !priority.includes(r) && !secondary.includes(r)) arr.push(r);
    };

    if (focusEl && focusEl.nodeType === 1) {
      const sub = focusEl.closest('.v-node, .mem-block, g[data-ref], [data-ref]') || focusEl;
      if (sub.dataset?.ref) pushRef(priority, sub.dataset.ref);
      sub.querySelectorAll?.('[data-ref]').forEach(x => pushRef(priority, x.dataset.ref));
    }
    vizRoot.querySelectorAll('.ca-step-banner [data-ref], .v-node.active [data-ref], .v-node.ok [data-ref], .v-node.warn [data-ref], .v-node.err [data-ref], g[opacity="1"][data-ref]').forEach(x => {
      pushRef(priority, x.dataset.ref);
    });
    vizRoot.querySelectorAll('[data-ref]').forEach(x => pushRef(secondary, x.dataset.ref));
    return [...priority, ...secondary].slice(0, 8);
  }

  function captureVizContext(vizRoot, focusEl = null) {
    if (!vizRoot) return null;
    const zh = isZh();
    const titleEl = vizRoot.querySelector('.viz-title');
    const title = titleEl ? cleanText(titleEl.textContent) : (findNearestHeading(vizRoot) || t('viz_default_title'));
    const subEl = vizRoot.querySelector('.viz-sub');
    const subtitle = subEl ? cleanText(subEl.textContent) : '';

    const lines = [];
    lines.push(
      zh
        ? `### 交互图表实时快照：${title}${subtitle ? `（${subtitle}）` : ''}`
        : `### Live Interactive Visual Snapshot: ${title}${subtitle ? ` (${subtitle})` : ''}`
    );

    const activeBtns = [...vizRoot.querySelectorAll('.ca-scen-btn.active, .ca-step-pill.active')]
      .map(b => cleanText(b.textContent))
      .filter(Boolean);
    const inactiveBtns = [...vizRoot.querySelectorAll('.ca-scen-btn:not(.active)')]
      .map(b => cleanText(b.textContent))
      .filter(Boolean);
    const sliders = [...vizRoot.querySelectorAll('input[type="range"]')].map(inp => {
      const wrap = inp.parentElement;
      const badge = wrap ? cleanText(wrap.textContent) : '';
      return `slider=${inp.value} (${inp.min || 0}..${inp.max || 100})${badge ? ` [${badge.slice(0, 90)}]` : ''}`;
    });
    const activeSummaryParts = [...activeBtns, ...sliders];
    if (activeSummaryParts.length || inactiveBtns.length) {
      lines.push(
        zh
          ? `- **当前激活交互状态**：${activeSummaryParts.length ? activeSummaryParts.map(x => `\`${x}\``).join(' · ') : '默认视图'}` +
              (inactiveBtns.length ? `（其它可切换项：${inactiveBtns.slice(0, 8).join(' / ')}）` : '')
          : `- **Active Controls**: ${activeSummaryParts.length ? activeSummaryParts.map(x => `\`${x}\``).join(' · ') : 'default'}` +
              (inactiveBtns.length ? ` (other tabs: ${inactiveBtns.slice(0, 8).join(' / ')})` : '')
      );
    }

    const banner = vizRoot.querySelector('.ca-step-banner');
    if (banner) {
      const topTxt = cleanText(banner.querySelector('.ca-step-top')?.textContent || '');
      const expTxt = cleanText(banner.querySelector('.ca-step-explain')?.textContent || '');
      if (topTxt) lines.push(zh ? `- **当前步骤横幅**：${topTxt}` : `- **Active Step Banner**: ${topTxt}`);
      if (expTxt) lines.push(zh ? `  - 步骤解析：${expTxt}` : `  - Step Explanation: ${expTxt}`);
    }

    if (focusEl && focusEl.nodeType === 1 && vizRoot.contains(focusEl)) {
      const subNode = focusEl.closest('.v-node, .mem-block, tr, g[data-node], g[data-ref]');
      if (subNode && subNode !== vizRoot) {
        const subTxt = cleanText(subNode.textContent).slice(0, 320);
        if (subTxt) lines.push(zh ? `- **用户当前聚焦的局部元素**：${subTxt}` : `- **Focused Sub-Element**: ${subTxt}`);
      }
    }

    const qLanes = [...vizRoot.querySelectorAll('.q-lane')];
    if (qLanes.length) {
      lines.push(zh ? `- **队列状态**：` : `- **Queues**:`);
      qLanes.forEach(q => lines.push(`  - ${cleanText(q.textContent)}`));
    }

    const swimRows = [...vizRoot.querySelectorAll('.swim-row')];
    if (swimRows.length) {
      lines.push(zh ? `- **并发时序泳道**：` : `- **Swimlanes**:`);
      swimRows.forEach(row => {
        const lbl = cleanText(row.querySelector('.swim-label')?.textContent || '');
        const segs = [...row.querySelectorAll('.swim-seg')]
          .map(sg => cleanText(sg.textContent))
          .filter(Boolean);
        lines.push(`  - \`${lbl}\`: ${segs.join(' → ') || (zh ? '(空闲)' : '(idle)')}`);
      });
    }

    const memBlocks = [...vizRoot.querySelectorAll('.mem-block')];
    if (memBlocks.length) {
      lines.push(zh ? `- **物理块 / 槽位 / 游标单元 (${memBlocks.length} 个)**：` : `- **Memory / Slot Blocks (${memBlocks.length})**:`);
      memBlocks.slice(0, 14).forEach(mb => {
        const st = ['shared', 'used', 'evicted', 'free', 'mutated'].filter(k => mb.classList.contains(k)).join('+') || 'normal';
        lines.push(`  - [${st}] ${cleanText(mb.textContent)}`);
      });
    }

    const vNodes = [...vizRoot.querySelectorAll('.v-node')];
    if (vNodes.length) {
      lines.push(zh ? `- **图内模块卡片详情 (${vNodes.length} 个)**：` : `- **Diagram Nodes (${vNodes.length})**:`);
      vNodes.slice(0, 10).forEach(vn => {
        const stateTag = vn.classList.contains('dim')
          ? (zh ? '[非当前支路/淡化]' : '[dimmed]')
          : vn.classList.contains('active') || vn.classList.contains('ok') || vn.classList.contains('warn') || vn.classList.contains('err') || vn.classList.contains('purple')
          ? (zh ? '[当前高亮]' : '[active]')
          : (zh ? '[常规]' : '[node]');
        const hdr = cleanText(vn.querySelector('.v-node-hdr')?.textContent || '').replace(/💬\s*(?:问[^\s]*|Ask[^\n]*)/g, '').trim();
        const sub = cleanText(vn.querySelector('.v-node-sub')?.textContent || '');
        const kvs = [...vn.querySelectorAll('.v-kv')].map(kv => cleanText(kv.textContent)).join(' ; ');
        const bodyFallback = !hdr && !sub && !kvs ? cleanText(vn.textContent).slice(0, 240) : '';
        lines.push(
          `  - ${stateTag} **${hdr || (zh ? '节点' : 'Node')}**${sub ? `: ${sub}` : ''}${kvs ? ` | ${kvs}` : ''}${bodyFallback ? `: ${bodyFallback}` : ''}`
        );
      });
    }

    const svgs = [...vizRoot.querySelectorAll('svg')].filter(s => s.getAttribute('aria-hidden') !== 'true');
    svgs.forEach((svg, sIdx) => {
      const groups = [...svg.querySelectorAll('g')].filter(g => g.querySelector('rect, circle') && cleanText(g.textContent));
      if (groups.length) {
        lines.push(zh ? `- **SVG 拓扑/状态图节点${svgs.length > 1 ? ` #${sIdx + 1}` : ''}**：` : `- **SVG Diagram Nodes${svgs.length > 1 ? ` #${sIdx + 1}` : ''}**:`);
        groups.slice(0, 14).forEach(g => {
          const op = g.getAttribute('opacity');
          const rectCls = g.querySelector('rect')?.getAttribute('class') || '';
          const isDim = op && parseFloat(op) < 0.5;
          const isHi = !isDim && /box-(active|ok|warn|err|purple)/.test(rectCls);
          const tag = isDim ? (zh ? '[淡化]' : '[dim]') : isHi ? (zh ? '[高亮]' : '[active]') : (zh ? '[节点]' : '[node]');
          const tLines = [...g.querySelectorAll('text')].map(tx => cleanText(tx.textContent)).filter(Boolean);
          const dRef = g.dataset?.ref ? ` (${g.dataset.ref})` : '';
          lines.push(`  - ${tag} ${tLines.join(' | ')}${dRef}`);
        });
      }
    });

    const tables = [...vizRoot.querySelectorAll('table')];
    tables.forEach(tbl => {
      const rows = [...tbl.querySelectorAll('tr')].slice(0, 16);
      if (!rows.length) return;
      lines.push(zh ? `- **数据/状态矩阵表**：` : `- **State / Data Table**:`);
      rows.forEach((tr, rIdx) => {
        const cells = [...tr.querySelectorAll('th, td')].map(c => cleanText(c.textContent));
        lines.push(`  | ${cells.join(' | ')} |`);
        if (rIdx === 0) lines.push(`  | ${cells.map(() => '---').join(' | ')} |`);
      });
    });

    if (typeof vizRoot._atlasDescribe === 'function') {
      try {
        const extra = vizRoot._atlasDescribe();
        if (extra) lines.push(zh ? `- **补充状态元数据**：${extra}` : `- **Additional State Metadata**: ${extra}`);
      } catch {}
    }

    const refs = collectRefs(vizRoot, focusEl);
    if (refs.length) {
      lines.push((zh ? `- **图内关联源码坐标**：` : `- **Linked Source Coordinates**: `) + refs.map(r => `\`${r}\``).join(', '));
    }

    return {
      title,
      activeSummary: activeSummaryParts.slice(0, 4).join(' · '),
      snapshotMarkdown: lines.join('\n'),
      refs,
    };
  }

  function capturePageVisualsDigest(containerEl = document) {
    const roots = [...containerEl.querySelectorAll('.ca-stepper, .viz-card')].filter(
      el => !el.parentElement?.closest('.ca-stepper, .viz-card')
    );
    if (!roots.length) return '';
    const zh = isZh();
    return roots
      .slice(0, 5)
      .map((r, idx) => {
        const cap = captureVizContext(r);
        return cap ? `#### ${zh ? '页面图表' : 'Page Visual'} ${idx + 1}\n${cap.snapshotMarkdown}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
  }

  /* ------------------------------------------------------------------ */
  /* Universal Auto-Inject Ask Button on Every Visual Card               */
  /* ------------------------------------------------------------------ */
  function enhanceVisuals(rootEl = document) {
    rootEl.querySelectorAll('.viz-card').forEach(card => {
      if (card.closest('.ca-stepper')) return;
      const head = card.querySelector(':scope > .viz-head');
      if (head) {
        const hasAsk = head.querySelector('[data-act="ask"], [data-ask-tl], [data-auto-ask-viz]');
        if (!hasAsk) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn small ca-auto-ask-btn';
          btn.dataset.autoAskViz = '1';
          btn.title = t('viz_ask_view_tip');
          btn.textContent = t('viz_ask_view');
          head.appendChild(btn);
        }
      } else if (card.querySelector(':scope > .atlas-inline-viz') && !card.querySelector(':scope > .inline-viz-bar')) {
        const bar = document.createElement('div');
        bar.className = 'inline-viz-bar';
        bar.innerHTML = `<span class="small muted">${esc(t('viz_inline_hint'))}</span>
          <button type="button" class="btn small ca-auto-ask-btn" data-auto-ask-viz="1">${esc(t('viz_ask_diag'))}</button>`;
        card.insertBefore(bar, card.firstChild);
      }
    });
  }

  let enhanceScheduled = false;
  const observer = new MutationObserver(() => {
    if (enhanceScheduled) return;
    enhanceScheduled = true;
    requestAnimationFrame(() => {
      enhanceScheduled = false;
      const main = document.getElementById('main');
      if (main) enhanceVisuals(main);
    });
  });
  window.addEventListener('DOMContentLoaded', () => {
    const main = document.getElementById('main');
    if (main) observer.observe(main, { childList: true, subtree: true });
  });

  document.addEventListener('click', ev => {
    const autoBtn = ev.target.closest('[data-auto-ask-viz]');
    if (!autoBtn) return;
    ev.preventDefault();
    ev.stopPropagation();
    const vizRoot = autoBtn.closest('.ca-stepper, .viz-card, .atlas-viz-mount');
    if (!vizRoot) return;
    ask({ vizEl: vizRoot });
  });

  function register(id, renderFn) {
    registry.set(id, renderFn);
  }

  function loadVisualScript(id) {
    if (registry.has(id) || (window.TUTOR_DEMOS && window.TUTOR_DEMOS[id])) return Promise.resolve();
    if (loadingScripts.has(id)) return loadingScripts.get(id);
    const basePrefix = window.ATLAS_STATIC_BUNDLE ? './visuals/' : '/visuals/';
    const p = new Promise(resolve => {
      const s = document.createElement('script');
      s.src = `${basePrefix}${encodeURIComponent(id)}.js`;
      s.onload = () => resolve();
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
    loadingScripts.set(id, p);
    return p;
  }

  async function mountAll(rootEl = document) {
    const mounts = [...rootEl.querySelectorAll('.atlas-viz-mount[data-viz]')];
    for (const el of mounts) {
      if (el.dataset.mounted === '1') continue;
      const id = el.dataset.viz;
      el.innerHTML = `<div class="viz-card"><div class="viz-body muted small">${t('viz_loading', { id: esc(id) })}</div></div>`;
      await loadVisualScript(id);
      const fn = registry.get(id) || (window.TUTOR_DEMOS && window.TUTOR_DEMOS[id]);
      if (typeof fn === 'function') {
        el.innerHTML = '';
        el.dataset.mounted = '1';
        try {
          fn(el, window.Atlas);
        } catch (err) {
          el.innerHTML = `<div class="viz-card"><div class="viz-body" style="color:var(--red)">${t('viz_err', { id: esc(id), msg: esc(err.message) })}</div></div>`;
        }
      } else {
        el.innerHTML = `<div class="viz-card"><div class="viz-body muted">${t('viz_missing', { id: esc(id) })}</div></div>`;
      }
    }
    enhanceVisuals(rootEl);
    const main = document.getElementById('main');
    if (main) observer.observe(main, { childList: true, subtree: true });
  }

  function createStepper(mountEl, config) {
    const scenarios = config.scenarios && config.scenarios.length
      ? config.scenarios
      : [{ id: 'default', title: config.title || t('step_default_title'), steps: config.steps || [] }];

    let scenIdx = 0;
    let stepIdx = 0;
    let timer = null;
    const intervalMs = config.intervalMs || 1900;

    mountEl.innerHTML = `
      <div class="ca-stepper" tabindex="0">
        ${config.title ? `<div class="viz-head">
          <span class="viz-title">${esc(config.title)}</span>
          ${config.badge ? `<span class="v-badge purple">${esc(config.badge)}</span>` : ''}
          ${config.subtitle ? `<span class="viz-sub">${esc(config.subtitle)}</span>` : ''}
        </div>` : ''}
        ${scenarios.length > 1 ? `<div class="ca-scen-bar"><span class="small muted" style="font-weight:600">${esc(t('step_scen_lbl'))}</span><div class="ca-scen-list" style="display:flex;gap:6px;flex-wrap:wrap"></div></div>` : ''}
        <div class="ca-ctrl-bar">
          <button type="button" class="btn small" data-act="reset" title="${esc(t('step_reset_tip'))}">⏮</button>
          <button type="button" class="btn small" data-act="prev" title="${esc(t('step_prev_tip'))}">${esc(t('step_prev'))}</button>
          <button type="button" class="btn small" data-act="play" title="${esc(t('step_play_tip'))}">${esc(t('step_play'))}</button>
          <button type="button" class="btn small primary" data-act="next" title="${esc(t('step_next_tip'))}">${esc(t('step_next'))}</button>
          <div class="ca-step-pills"></div>
          <button type="button" class="btn small ca-auto-ask-btn" data-act="ask" title="${esc(t('step_ask_tip'))}">${esc(t('step_ask'))}</button>
        </div>
        <div class="ca-step-banner"></div>
        <div class="ca-stage"></div>
      </div>`;

    const root = mountEl.querySelector('.ca-stepper');
    const scenList = mountEl.querySelector('.ca-scen-list');
    const pillsBox = mountEl.querySelector('.ca-step-pills');
    const bannerBox = mountEl.querySelector('.ca-step-banner');
    const stageBox = mountEl.querySelector('.ca-stage');
    const playBtn = mountEl.querySelector('[data-act="play"]');

    function stopPlay() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (playBtn) playBtn.textContent = t('step_play');
    }

    function curScenario() {
      return scenarios[scenIdx] || scenarios[0];
    }

    function update() {
      if (!root.isConnected) {
        stopPlay();
        return;
      }
      const sc = curScenario();
      const steps = sc.steps || [];
      if (!steps.length) return;
      stepIdx = Math.max(0, Math.min(steps.length - 1, stepIdx));
      const step = steps[stepIdx];
      const prev = stepIdx > 0 ? steps[stepIdx - 1] : null;

      if (scenList) {
        scenList.innerHTML = scenarios
          .map((s, i) => `<button type="button" class="ca-scen-btn ${i === scenIdx ? 'active' : ''}" data-scen="${i}">${esc(s.title)}</button>`)
          .join('');
      }

      pillsBox.innerHTML = steps
        .map((st, i) => {
          const cls = i === stepIdx ? 'active' : i < stepIdx ? 'done' : '';
          const shortLbl = st.short || `T${i}`;
          return `<button type="button" class="ca-step-pill ${cls}" data-step="${i}" title="${esc(st.title || '')}">${esc(shortLbl)}</button>`;
        })
        .join('');

      const refs = (step.refs || (step.ref ? [step.ref] : [])).map(r => (typeof r === 'string' ? ref(r) : ref(r.ref, r.label))).join(' ');
      const tone = step.badgeTone || 'blue';
      bannerBox.innerHTML = `
        <div class="ca-step-top">
          <span class="v-badge ${esc(tone)}">Step ${stepIdx + 1}/${steps.length}</span>
          <span class="ca-step-title">${esc(step.title || '')}</span>
          ${step.stateTag ? `<span class="v-badge amber">${esc(step.stateTag)}</span>` : ''}
          ${refs}
        </div>
        ${step.explain ? `<div class="ca-step-explain">${inlineLite(step.explain)}</div>` : ''}`;

      if (typeof config.render === 'function') {
        config.render(step, stepIdx, stageBox, sc, prev);
      }
    }

    root.addEventListener('click', ev => {
      const scenBtn = ev.target.closest('[data-scen]');
      if (scenBtn) {
        stopPlay();
        scenIdx = +scenBtn.dataset.scen;
        stepIdx = 0;
        update();
        return;
      }
      const pill = ev.target.closest('[data-step]');
      if (pill) {
        stopPlay();
        stepIdx = +pill.dataset.step;
        update();
        return;
      }
      const act = ev.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      const steps = curScenario().steps || [];
      if (act === 'reset') {
        stopPlay();
        stepIdx = 0;
        update();
      } else if (act === 'prev') {
        stopPlay();
        stepIdx = Math.max(0, stepIdx - 1);
        update();
      } else if (act === 'next') {
        stopPlay();
        stepIdx = Math.min(steps.length - 1, stepIdx + 1);
        update();
      } else if (act === 'play') {
        if (timer) {
          stopPlay();
        } else {
          if (stepIdx >= steps.length - 1) stepIdx = 0;
          update();
          playBtn.textContent = t('step_pause');
          timer = setInterval(() => {
            if (!root.isConnected) {
              stopPlay();
              return;
            }
            if (stepIdx < steps.length - 1) {
              stepIdx++;
              update();
            } else {
              stopPlay();
            }
          }, intervalMs);
        }
      } else if (act === 'ask') {
        stopPlay();
        const sc = curScenario();
        const st = steps[stepIdx] || {};
        const zh = isZh();
        const allStepsDigest = steps
          .map((s, idx) => `  ${idx === stepIdx ? (zh ? '👉 [当前步]' : '👉 [CURRENT]') : '  '} Step ${idx + 1} (${s.short || 'T' + idx}): ${s.title || ''}${s.stateTag ? ` [${s.stateTag}]` : ''}`)
          .join('\n');
        const extraNote = [
          zh ? `推演全流程轨迹（${sc.title}）：\n${allStepsDigest}` : `Full Step Trajectory (${sc.title}):\n${allStepsDigest}`,
          st.snapshot ? (zh ? `结构化寄存器字典：${JSON.stringify(st.snapshot)}` : `Structured State Registers: ${JSON.stringify(st.snapshot)}`) : '',
        ]
          .filter(Boolean)
          .join('\n');
        ask({
          vizEl: root,
          label: `${config.title || sc.title} · Step ${stepIdx + 1}/${steps.length} (${st.short || st.title || ''})`,
          vizContext: extraNote,
        });
      }
    });

    root.addEventListener('keydown', ev => {
      const steps = curScenario().steps || [];
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        stopPlay();
        stepIdx = Math.min(steps.length - 1, stepIdx + 1);
        update();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        stopPlay();
        stepIdx = Math.max(0, stepIdx - 1);
        update();
      }
    });

    update();
    return {
      goTo: i => {
        stopPlay();
        stepIdx = i;
        update();
      },
      setScenario: i => {
        stopPlay();
        scenIdx = i;
        stepIdx = 0;
        update();
      },
    };
  }

  function ask(opts = {}) {
    const vizRoot =
      opts.vizEl ||
      (lastInteractedEl && lastInteractedEl.closest?.('.ca-stepper, .viz-card, .atlas-viz-mount')) ||
      null;
    const captured = vizRoot ? captureVizContext(vizRoot, opts.focusEl || lastInteractedEl) : null;
    const zh = isZh();

    const combinedText = [
      opts.vizContext ? `### ${zh ? '焦点补充说明' : 'Step / Focus Context'}\n${opts.vizContext}` : '',
      captured ? captured.snapshotMarkdown : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const mergedRefs = [...(opts.refs || []), ...(captured ? captured.refs : [])].filter(
      (v, i, a) => v && a.indexOf(v) === i
    );
    const primaryParsed = opts.file
      ? { path: opts.file, start: opts.start || null, end: opts.end || null }
      : mergedRefs[0]
      ? parseRefString(mergedRefs[0])
      : null;

    const label =
      opts.label ||
      (captured
        ? `${captured.title}${captured.activeSummary ? ` [${captured.activeSummary}]` : ''}`
        : t('viz_default_title'));

    window._atlasJustAskedAt = Date.now();
    if (window._atlasBridge && typeof window._atlasBridge.askFromViz === 'function') {
      window._atlasBridge.askFromViz({
        label,
        vizContext: combinedText,
        refs: mergedRefs,
        file: primaryParsed?.path || null,
        start: primaryParsed?.start || null,
        end: primaryParsed?.end || null,
      });
    }
  }

  function peek(refStr) {
    if (window._atlasBridge && typeof window._atlasBridge.openPeek === 'function') {
      const originViz = lastInteractedEl?.closest?.('.ca-stepper, .viz-card') || null;
      window._atlasBridge.openPeek(refStr, originViz);
    }
  }

  window.TUTOR_DEMOS = window.TUTOR_DEMOS || {};
  window.Atlas = {
    esc,
    formatMath,
    ref,
    parseRef: parseRefString,
    diffVal,
    inlineLite,
    t,
    isZh,
    setLocale,
    I18N,
    captureVizContext,
    capturePageVisualsDigest,
    enhanceVisuals,
    register,
    mountAll,
    createStepper,
    ask,
    peek,
  };
})();
