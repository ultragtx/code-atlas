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
  /* Locale: messages come from code_atlas/locales/<lang>.json, rendered  */
  /* into the page by the server as `window.ATLAS_I18N` (no strings here) */
  /* ------------------------------------------------------------------ */
  let curLang = 'en';
  let curDict = {};

  function setLocale(payload) {
    if (!payload || typeof payload !== 'object') return;
    curLang = String(payload.lang || curLang);
    curDict = { ...(payload.messages || {}) };
    document.documentElement.setAttribute('lang', payload.html_lang || curLang);
  }

  function t(key, vars) {
    const tmpl = String(curDict[key] ?? key);
    if (!vars) return tmpl;
    return tmpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m));
  }

  /* Fill `data-i18n` (text), `data-i18n-title` and `data-i18n-placeholder` attributes. */
  function applyI18n(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  }

  setLocale(window.ATLAS_I18N);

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

  /* Text of an element minus any embedded (auto-)ask buttons, whatever language they are labelled in. */
  function textWithoutButtons(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('button, .ca-auto-ask-btn').forEach(b => b.remove());
    return cleanText(clone.textContent);
  }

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
    const title = titleEl ? cleanText(titleEl.textContent) : (findNearestHeading(vizRoot) || t('viz_default_title'));
    const subEl = vizRoot.querySelector('.viz-sub');
    const subtitle = subEl ? cleanText(subEl.textContent) : '';

    const lines = [];
    lines.push(t('snap_title', { title, sub: subtitle ? t('paren', { text: subtitle }) : '' }));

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
      const items = activeSummaryParts.length ? activeSummaryParts.map(x => `\`${x}\``).join(' · ') : t('snap_active_default');
      lines.push(
        t('snap_active', { items }) + (inactiveBtns.length ? t('snap_other_tabs', { items: inactiveBtns.slice(0, 8).join(' / ') }) : '')
      );
    }

    const banner = vizRoot.querySelector('.ca-step-banner');
    if (banner) {
      const topTxt = cleanText(banner.querySelector('.ca-step-top')?.textContent || '');
      const expTxt = cleanText(banner.querySelector('.ca-step-explain')?.textContent || '');
      if (topTxt) lines.push(t('snap_banner', { text: topTxt }));
      if (expTxt) lines.push(t('snap_explain', { text: expTxt }));
    }

    if (focusEl && focusEl.nodeType === 1 && vizRoot.contains(focusEl)) {
      const subNode = focusEl.closest('.v-node, .mem-block, tr, g[data-node], g[data-ref]');
      if (subNode && subNode !== vizRoot) {
        const subTxt = cleanText(subNode.textContent).slice(0, 320);
        if (subTxt) lines.push(t('snap_focus', { text: subTxt }));
      }
    }

    const qLanes = [...vizRoot.querySelectorAll('.q-lane')];
    if (qLanes.length) {
      lines.push(t('snap_queues'));
      qLanes.forEach(q => lines.push(`  - ${cleanText(q.textContent)}`));
    }

    const swimRows = [...vizRoot.querySelectorAll('.swim-row')];
    if (swimRows.length) {
      lines.push(t('snap_swimlanes'));
      swimRows.forEach(row => {
        const lbl = cleanText(row.querySelector('.swim-label')?.textContent || '');
        const segs = [...row.querySelectorAll('.swim-seg')]
          .map(sg => cleanText(sg.textContent))
          .filter(Boolean);
        lines.push(`  - \`${lbl}\`: ${segs.join(' → ') || t('snap_idle')}`);
      });
    }

    const memBlocks = [...vizRoot.querySelectorAll('.mem-block')];
    if (memBlocks.length) {
      lines.push(t('snap_mem', { n: memBlocks.length }));
      memBlocks.slice(0, 14).forEach(mb => {
        const st = ['shared', 'used', 'evicted', 'free', 'mutated'].filter(k => mb.classList.contains(k)).join('+') || 'normal';
        lines.push(`  - [${st}] ${cleanText(mb.textContent)}`);
      });
    }

    const vNodes = [...vizRoot.querySelectorAll('.v-node')];
    if (vNodes.length) {
      lines.push(t('snap_nodes', { n: vNodes.length }));
      vNodes.slice(0, 10).forEach(vn => {
        const stateTag = vn.classList.contains('dim')
          ? t('snap_node_dimmed')
          : ['active', 'ok', 'warn', 'err', 'purple'].some(c => vn.classList.contains(c))
          ? t('snap_node_active')
          : t('snap_node_normal');
        const hdr = textWithoutButtons(vn.querySelector('.v-node-hdr'));
        const sub = cleanText(vn.querySelector('.v-node-sub')?.textContent || '');
        const kvs = [...vn.querySelectorAll('.v-kv')].map(kv => cleanText(kv.textContent)).join(' ; ');
        const bodyFallback = !hdr && !sub && !kvs ? cleanText(vn.textContent).slice(0, 240) : '';
        lines.push(
          `  - ${stateTag} **${hdr || t('snap_node_fallback')}**${sub ? `: ${sub}` : ''}${kvs ? ` | ${kvs}` : ''}${bodyFallback ? `: ${bodyFallback}` : ''}`
        );
      });
    }

    const svgs = [...vizRoot.querySelectorAll('svg')].filter(s => s.getAttribute('aria-hidden') !== 'true');
    svgs.forEach((svg, sIdx) => {
      const groups = [...svg.querySelectorAll('g')].filter(g => g.querySelector('rect, circle') && cleanText(g.textContent));
      if (groups.length) {
        lines.push(t('snap_svg', { idx: svgs.length > 1 ? ` #${sIdx + 1}` : '' }));
        groups.slice(0, 14).forEach(g => {
          const op = g.getAttribute('opacity');
          const rectCls = g.querySelector('rect')?.getAttribute('class') || '';
          const isDim = op && parseFloat(op) < 0.5;
          const isHi = !isDim && /box-(active|ok|warn|err|purple)/.test(rectCls);
          const tag = t(isDim ? 'snap_svg_dimmed' : isHi ? 'snap_svg_active' : 'snap_svg_normal');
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
      lines.push(t('snap_table'));
      rows.forEach((tr, rIdx) => {
        const cells = [...tr.querySelectorAll('th, td')].map(c => cleanText(c.textContent));
        lines.push(`  | ${cells.join(' | ')} |`);
        if (rIdx === 0) lines.push(`  | ${cells.map(() => '---').join(' | ')} |`);
      });
    });

    if (typeof vizRoot._atlasDescribe === 'function') {
      try {
        const extra = vizRoot._atlasDescribe();
        if (extra) lines.push(t('snap_extra', { text: extra }));
      } catch {}
    }

    const refs = collectRefs(vizRoot, focusEl);
    if (refs.length) {
      lines.push(t('snap_refs', { refs: refs.map(r => `\`${r}\``).join(', ') }));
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
        return cap ? `${t('snap_page_visual', { n: idx + 1 })}\n${cap.snapshotMarkdown}` : '';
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
          <span class="v-badge ${esc(tone)}">${esc(t('step_badge', { i: stepIdx + 1, n: steps.length }))}</span>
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
        const allStepsDigest = steps
          .map((s, idx) => `  ${idx === stepIdx ? t('step_current_mark') : '  '} ${t('step_line', { n: idx + 1 })} (${s.short || 'T' + idx}): ${s.title || ''}${s.stateTag ? ` [${s.stateTag}]` : ''}`)
          .join('\n');
        const extraNote = [
          t('step_trajectory', { title: sc.title, steps: allStepsDigest }),
          st.snapshot ? t('step_registers', { json: JSON.stringify(st.snapshot) }) : '',
        ]
          .filter(Boolean)
          .join('\n');
        ask({
          vizEl: root,
          label: `${config.title || sc.title} · ${t('step_badge', { i: stepIdx + 1, n: steps.length })} (${st.short || st.title || ''})`,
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
      opts.vizContext ? `${t('ask_focus_ctx_hdr')}\n${opts.vizContext}` : '',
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
    setLocale,
    applyI18n,
    lang: () => curLang,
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
