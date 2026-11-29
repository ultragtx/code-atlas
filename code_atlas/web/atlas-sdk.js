/* ==========================================================================
   Code Atlas · Freeform Visual & State-Machine SDK (`window.Atlas`)
   Includes Universal Live Visual Context Extractor & Auto-Ask Enhancer
   ========================================================================== */
'use strict';

(function () {
  const registry = new Map();
  const loadingScripts = new Map();
  let lastInteractedEl = null;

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
    const titleEl = vizRoot.querySelector('.viz-title');
    const title = titleEl ? cleanText(titleEl.textContent) : (findNearestHeading(vizRoot) || '交互图表');
    const subEl = vizRoot.querySelector('.viz-sub');
    const subtitle = subEl ? cleanText(subEl.textContent) : '';

    const lines = [];
    lines.push(`### 交互图表实时快照：${title}${subtitle ? `（${subtitle}）` : ''}`);

    // 1. Active interactive controls (tabs, scenarios, step pills, sliders, selects)
    const activeBtns = [...vizRoot.querySelectorAll('.ca-scen-btn.active, .ca-step-pill.active')]
      .map(b => cleanText(b.textContent))
      .filter(Boolean);
    const inactiveBtns = [...vizRoot.querySelectorAll('.ca-scen-btn:not(.active)')]
      .map(b => cleanText(b.textContent))
      .filter(Boolean);
    const sliders = [...vizRoot.querySelectorAll('input[type="range"]')].map(inp => {
      const wrap = inp.parentElement;
      const badge = wrap ? cleanText(wrap.textContent) : '';
      return `slider=${inp.value} (范围 ${inp.min || 0}..${inp.max || 100})${badge ? ` [${badge.slice(0, 90)}]` : ''}`;
    });
    const activeSummaryParts = [...activeBtns, ...sliders];
    if (activeSummaryParts.length || inactiveBtns.length) {
      lines.push(
        `- **当前激活交互状态**：${activeSummaryParts.length ? activeSummaryParts.map(x => `\`${x}\``).join(' · ') : '默认视图'}` +
          (inactiveBtns.length ? `（其它可切换项：${inactiveBtns.slice(0, 8).join(' / ')}）` : '')
      );
    }

    // 2. Stepper banner if present
    const banner = vizRoot.querySelector('.ca-step-banner');
    if (banner) {
      const topTxt = cleanText(banner.querySelector('.ca-step-top')?.textContent || '');
      const expTxt = cleanText(banner.querySelector('.ca-step-explain')?.textContent || '');
      if (topTxt) lines.push(`- **当前步骤横幅**：${topTxt}`);
      if (expTxt) lines.push(`  - 步骤解析：${expTxt}`);
    }

    // 3. Focused sub-node if user clicked/selected inside a specific node/row
    if (focusEl && focusEl.nodeType === 1 && vizRoot.contains(focusEl)) {
      const subNode = focusEl.closest('.v-node, .mem-block, tr, g[data-node], g[data-ref]');
      if (subNode && subNode !== vizRoot) {
        const subTxt = cleanText(subNode.textContent).slice(0, 320);
        if (subTxt) lines.push(`- **用户当前聚焦的局部元素**：${subTxt}`);
      }
    }

    // 4. Queues (.q-lane)
    const qLanes = [...vizRoot.querySelectorAll('.q-lane')];
    if (qLanes.length) {
      lines.push(`- **队列状态**：`);
      qLanes.forEach(q => lines.push(`  - ${cleanText(q.textContent)}`));
    }

    // 5. Swimlanes (.swim-row)
    const swimRows = [...vizRoot.querySelectorAll('.swim-row')];
    if (swimRows.length) {
      lines.push(`- **并发时序泳道**：`);
      swimRows.forEach(row => {
        const lbl = cleanText(row.querySelector('.swim-label')?.textContent || '');
        const segs = [...row.querySelectorAll('.swim-seg')]
          .map(sg => cleanText(sg.textContent))
          .filter(Boolean);
        lines.push(`  - \`${lbl}\`: ${segs.join(' → ') || '(空闲)'}`);
      });
    }

    // 6. Memory / Block Pool (.mem-block)
    const memBlocks = [...vizRoot.querySelectorAll('.mem-block')];
    if (memBlocks.length) {
      lines.push(`- **物理块 / 槽位 / 游标单元 (${memBlocks.length} 个)**：`);
      memBlocks.slice(0, 14).forEach(mb => {
        const st = ['shared', 'used', 'evicted', 'free', 'mutated'].filter(k => mb.classList.contains(k)).join('+') || 'normal';
        lines.push(`  - [${st}] ${cleanText(mb.textContent)}`);
      });
    }

    // 7. Structured Cards / Nodes (.v-node)
    const vNodes = [...vizRoot.querySelectorAll('.v-node')];
    if (vNodes.length) {
      lines.push(`- **图内模块卡片详情 (${vNodes.length} 个)**：`);
      vNodes.slice(0, 10).forEach(vn => {
        const stateTag = vn.classList.contains('dim')
          ? '[非当前支路/淡化]'
          : vn.classList.contains('active') || vn.classList.contains('ok') || vn.classList.contains('warn') || vn.classList.contains('err') || vn.classList.contains('purple')
          ? '[当前高亮]'
          : '[常规]';
        const hdr = cleanText(vn.querySelector('.v-node-hdr')?.textContent || '').replace(/💬\s*问[^\s]*/g, '').trim();
        const sub = cleanText(vn.querySelector('.v-node-sub')?.textContent || '');
        const kvs = [...vn.querySelectorAll('.v-kv')].map(kv => cleanText(kv.textContent)).join(' ； ');
        const bodyFallback = !hdr && !sub && !kvs ? cleanText(vn.textContent).slice(0, 240) : '';
        lines.push(
          `  - ${stateTag} **${hdr || '节点'}**${sub ? `：${sub}` : ''}${kvs ? ` | 键值：${kvs}` : ''}${bodyFallback ? `：${bodyFallback}` : ''}`
        );
      });
    }

    // 8. SVG Diagrams (svg.ca-svg)
    const svgs = [...vizRoot.querySelectorAll('svg')].filter(s => s.getAttribute('aria-hidden') !== 'true');
    svgs.forEach((svg, sIdx) => {
      const groups = [...svg.querySelectorAll('g')].filter(g => g.querySelector('rect, circle') && cleanText(g.textContent));
      if (groups.length) {
        lines.push(`- **SVG 拓扑/状态图节点${svgs.length > 1 ? ` #${sIdx + 1}` : ''}**：`);
        groups.slice(0, 14).forEach(g => {
          const op = g.getAttribute('opacity');
          const rectCls = g.querySelector('rect')?.getAttribute('class') || '';
          const isDim = op && parseFloat(op) < 0.5;
          const isHi = !isDim && /box-(active|ok|warn|err|purple)/.test(rectCls);
          const tag = isDim ? '[淡化]' : isHi ? '[高亮]' : '[节点]';
          const tLines = [...g.querySelectorAll('text')].map(t => cleanText(t.textContent)).filter(Boolean);
          const dRef = g.dataset?.ref ? ` (${g.dataset.ref})` : '';
          lines.push(`  - ${tag} ${tLines.join(' | ')}${dRef}`);
        });
      }
    });

    // 9. Data / Diff / Timeline Tables (table.snap-tbl)
    const tables = [...vizRoot.querySelectorAll('table')];
    tables.forEach(tbl => {
      const rows = [...tbl.querySelectorAll('tr')].slice(0, 16);
      if (!rows.length) return;
      lines.push(`- **数据/状态矩阵表**：`);
      rows.forEach((tr, rIdx) => {
        const cells = [...tr.querySelectorAll('th, td')].map(c => cleanText(c.textContent));
        lines.push(`  | ${cells.join(' | ')} |`);
        if (rIdx === 0) lines.push(`  | ${cells.map(() => '---').join(' | ')} |`);
      });
    });

    // 10. Optional custom hook if registered on vizRoot
    if (typeof vizRoot._atlasDescribe === 'function') {
      try {
        const extra = vizRoot._atlasDescribe();
        if (extra) lines.push(`- **补充状态元数据**：${extra}`);
      } catch {}
    }

    const refs = collectRefs(vizRoot, focusEl);
    if (refs.length) {
      lines.push(`- **图内关联源码坐标**：${refs.map(r => `\`${r}\``).join(', ')}`);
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
    return roots
      .slice(0, 5)
      .map((r, idx) => {
        const cap = captureVizContext(r);
        return cap ? `#### 页面图表 ${idx + 1}\n${cap.snapshotMarkdown}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
  }

  /* ------------------------------------------------------------------ */
  /* Universal Auto-Inject "💬 问当前视图" Button on Every Visual Card    */
  /* ------------------------------------------------------------------ */
  function enhanceVisuals(rootEl = document) {
    // 1. Every .viz-head without an ask button gets a sleek "💬 问当前视图" button
    rootEl.querySelectorAll('.viz-card').forEach(card => {
      if (card.closest('.ca-stepper')) return; // stepper already has 💬 问这一步 in ctrl bar
      const head = card.querySelector(':scope > .viz-head');
      if (head) {
        const hasAsk = head.querySelector('[data-act="ask"], [data-ask-tl], [data-auto-ask-viz]');
        if (!hasAsk) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn small ca-auto-ask-btn';
          btn.dataset.autoAskViz = '1';
          btn.title = '自动提取当前图表的激活选项、数值状态与关联源码向 AI 导师提问';
          btn.textContent = '💬 问当前视图';
          head.appendChild(btn);
        }
      } else if (card.querySelector(':scope > .atlas-inline-viz') && !card.querySelector(':scope > .inline-viz-bar')) {
        const bar = document.createElement('div');
        bar.className = 'inline-viz-bar';
        bar.innerHTML = `<span class="small muted">◈ 架构图解卡片（可划选图中任意文字或点右侧按钮结合上下文提问）</span>
          <button type="button" class="btn small ca-auto-ask-btn" data-auto-ask-viz="1">💬 问这张图</button>`;
        card.insertBefore(bar, card.firstChild);
      }
    });
  }

  // Observe dynamic re-renders inside #main (when user clicks tabs/sliders inside visuals)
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

  // Delegated click handler for universal [data-auto-ask-viz] buttons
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
      el.innerHTML = `<div class="viz-card"><div class="viz-body muted small">加载交互图组件 <code>${esc(id)}</code>…</div></div>`;
      await loadVisualScript(id);
      const fn = registry.get(id) || (window.TUTOR_DEMOS && window.TUTOR_DEMOS[id]);
      if (typeof fn === 'function') {
        el.innerHTML = '';
        el.dataset.mounted = '1';
        try {
          fn(el, window.Atlas);
        } catch (err) {
          el.innerHTML = `<div class="viz-card"><div class="viz-body" style="color:var(--red)">组件 <code>${esc(id)}</code> 渲染出错：${esc(err.message)}</div></div>`;
        }
      } else {
        el.innerHTML = `<div class="viz-card"><div class="viz-body muted">未找到组件 <code>visuals/${esc(id)}.js</code>（请调用 <code>Atlas.register('${esc(id)}', ...)</code>）。</div></div>`;
      }
    }
    enhanceVisuals(rootEl);
    const main = document.getElementById('main');
    if (main) observer.observe(main, { childList: true, subtree: true });
  }

  function createStepper(mountEl, config) {
    const scenarios = config.scenarios && config.scenarios.length
      ? config.scenarios
      : [{ id: 'default', title: config.title || '状态推演', steps: config.steps || [] }];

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
        ${scenarios.length > 1 ? `<div class="ca-scen-bar"><span class="small muted" style="font-weight:600">样例场景：</span><div class="ca-scen-list" style="display:flex;gap:6px;flex-wrap:wrap"></div></div>` : ''}
        <div class="ca-ctrl-bar">
          <button type="button" class="btn small" data-act="reset" title="回到初始状态">⏮</button>
          <button type="button" class="btn small" data-act="prev" title="上一步 (←)">◀ 上一步</button>
          <button type="button" class="btn small" data-act="play" title="自动连续推演">▶ 自动推演</button>
          <button type="button" class="btn small primary" data-act="next" title="下一步 (→)">下一步 ▶</button>
          <div class="ca-step-pills"></div>
          <button type="button" class="btn small ca-auto-ask-btn" data-act="ask" title="提取当前步骤完整状态机、队列/内存快照与多文件源码向导师提问">💬 问这一步</button>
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
      if (playBtn) playBtn.textContent = '▶ 自动推演';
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
          playBtn.textContent = '⏸ 暂停';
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
        // Also summarize the entire trajectory briefly so AI knows before/after context!
        const allStepsDigest = steps
          .map((s, idx) => `  ${idx === stepIdx ? '👉 [当前步]' : '  '} Step ${idx + 1} (${s.short || 'T' + idx}): ${s.title || ''}${s.stateTag ? ` [${s.stateTag}]` : ''}`)
          .join('\n');
        const extraNote = [
          `推演全流程轨迹（${sc.title}）：\n${allStepsDigest}`,
          st.snapshot ? `结构化寄存器字典：${JSON.stringify(st.snapshot)}` : '',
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

    const combinedText = [
      opts.vizContext ? `### 焦点补充说明\n${opts.vizContext}` : '',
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
        : '图表上下文');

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
