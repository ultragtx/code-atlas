/* ==========================================================================
   Code Atlas · Freeform Visual & State-Machine SDK (`window.Atlas`)
   ========================================================================== */
'use strict';

(function () {
  const registry = new Map();
  const loadingScripts = new Map();

  const esc = s =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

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
          <button type="button" class="btn small" data-act="ask" title="把当前步骤的状态快照发给导师提问">💬 问这一步</button>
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
        const firstRef = (st.refs && st.refs[0]) || st.ref || '';
        const parsed = parseRefString(typeof firstRef === 'string' ? firstRef : firstRef?.ref);
        const snapText = [
          `状态机/推演组件：${config.title || sc.title}`,
          `场景：${sc.title} · Step ${stepIdx + 1}/${steps.length}：${st.title || ''}`,
          st.stateTag ? `状态跃迁：${st.stateTag}` : '',
          st.explain ? `本步说明：${st.explain}` : '',
          st.snapshot ? `数据结构快照：${JSON.stringify(st.snapshot)}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        ask({
          label: `状态机 Step ${stepIdx + 1}: ${st.title || ''}`,
          vizContext: snapText,
          file: parsed?.path || null,
          start: parsed?.start || null,
          end: parsed?.end || null,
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

  function ask(opts) {
    if (window._atlasBridge && typeof window._atlasBridge.askFromViz === 'function') {
      window._atlasBridge.askFromViz(opts || {});
    }
  }

  function peek(refStr) {
    if (window._atlasBridge && typeof window._atlasBridge.openPeek === 'function') {
      window._atlasBridge.openPeek(refStr);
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
    register,
    mountAll,
    createStepper,
    ask,
    peek,
  };
})();
