/* ==========================================================================
   Code Atlas · Unified 3-Layer SPA Engine (`app.js`)
   L1 Overview & Topology ↔ L2 Wiki & State Machines ↔ L3 Full/Sliced Code
   ========================================================================== */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const T = (k, v) => (window.Atlas && window.Atlas.t ? window.Atlas.t(k, v) : k);

const S = {
  manifest: null,
  allowed: new Set(),
  siteKey: 'ca',
  activeSlice: '',
  pageKind: 'home',   // 'home' | 'wiki' | 'file' | 'history'
  pageTitle: '',
  wikiId: null,
  wikiMd: '',
  file: null,
  fileMeta: null,
  srcLines: [],
  hlCache: [],
  blocks: [],
  overview: '',
  symbols: [],
  expandedFolds: new Set(),
  sel: null,
  anchor: null,
  quote: null,
  vizCtx: null,
  floatAction: 'new',
  sessionMode: 'per_question',
  continuousCid: null,
  session: null,
  activeThreadId: null,
  prevThreadId: null,
  streaming: null,
  busy: false,
  history: [],
};
let visited = new Set();
const snippetCache = new Map();

/* ------------------------------------------------------------------ */
/* 多语言语法高亮 (Python / C++ / CUDA / Rust / TypeScript / JS / Go)   */
/* ------------------------------------------------------------------ */
const KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case const let var function export default interface type struct enum impl pub fn mut ref use mod crate trait where move go defer chan select package switch fallthrough void int float double char auto constexpr template typename namespace virtual override public private protected __global__ __device__ __shared__'.split(' '));
const BI = new Set('str bool list dict set tuple len range enumerate zip min max sum any all print isinstance super object map filter sorted reversed iter next open getattr setattr hasattr property staticmethod classmethod abs round id hash slice bytes Option Result Some Ok Err Vec Box Arc Rc String Promise Array Map Set Math JSON console Tensor torch triton tl'.split(' '));
const TOK_RE = /("""[\s\S]*?"""|'''[\s\S]*?'''|\/\*[\s\S]*?\*\/|\/\/[^\n]*|\b[rbfuRBFU]{1,2}"(?:\\.|[^"\\\n])*"|\b[rbfuRBFU]{1,2}'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|#[^\n]*|@[A-Za-z_][\w.]*|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b[A-Za-z_]\w*\b)/g;

function codeTokens(src) {
  const toks = [];
  let last = 0, prevWord = '', m;
  TOK_RE.lastIndex = 0;
  while ((m = TOK_RE.exec(src))) {
    if (m.index > last) toks.push(['', src.slice(last, m.index)]);
    const t = m[0];
    let cls = '';
    const c0 = t[0];
    if (c0 === '#' || t.startsWith('//') || t.startsWith('/*')) cls = 'c';
    else if (c0 === '"' || c0 === "'" || c0 === '`' || /^[rbfuRBFU]{1,2}["']/.test(t)) cls = 's';
    else if (c0 === '@') cls = 'd';
    else if (/^\d/.test(t)) cls = 'n';
    else if (prevWord === 'def' || prevWord === 'class' || prevWord === 'fn' || prevWord === 'func' || prevWord === 'function' || prevWord === 'struct') cls = 'f';
    else if (KW.has(t)) cls = 'k';
    else if (t === 'self' || t === 'cls' || t === 'this') cls = 'self';
    else if (BI.has(t) || /^[A-Z][A-Za-z0-9]+$/.test(t)) cls = 'b';
    toks.push([cls, t]);
    if (/^[A-Za-z_]/.test(t)) prevWord = t;
    last = m.index + t.length;
  }
  if (last < src.length) toks.push(['', src.slice(last)]);
  return toks;
}
function addIndentGuides(hlLine) {
  const m = hlLine.match(/^( +)/);
  if (!m || m[1].length < 4) return hlLine;
  const total = m[1].length;
  let guides = '';
  for (let p = 0; p < total; p += 4) {
    const chunk = ' '.repeat(Math.min(4, total - p));
    guides += p === 0 ? chunk : `<span class="ig">${chunk}</span>`;
  }
  return guides + hlLine.slice(total);
}
function hlLines(src) {
  const lines = [''];
  for (const [cls, text] of codeTokens(src)) {
    const parts = text.split('\n');
    parts.forEach((p, i) => {
      if (i > 0) lines.push('');
      if (p) lines[lines.length - 1] += cls ? `<span class="${cls}">${esc(p)}</span>` : esc(p);
    });
  }
  return lines;
}
const hlBlock = src => hlLines(src).join('\n');
if (window.Atlas) window.Atlas.hl = hlBlock;

/* ------------------------------------------------------------------ */
/* Markdown 渲染（支持 `:::viz <id>`、`html-viz`、智能 `.code-ref` 胶囊）*/
/* ------------------------------------------------------------------ */
function resolveKnownPath(candidate) {
  if (S.allowed.has(candidate)) return candidate;
  for (const f of S.allowed) {
    if (f.endsWith('/' + candidate) || f === candidate) return f;
  }
  if (/^[A-Za-z0-9_./-]+\.(?:py|cu|cuh|cpp|cc|c|h|hpp|rs|ts|tsx|js|go)$/.test(candidate)) return candidate;
  return null;
}

function repoHref(rawUrl) {
  if (rawUrl.startsWith('#/')) return rawUrl;
  const u = decodeURIComponent(String(rawUrl));
  const hm = u.match(/^([^#:\s]+?)(?:[:#]L?(\d+)(?:-L?(\d+))?)?$/);
  if (!hm) return null;
  const resolved = resolveKnownPath(hm[1]);
  if (resolved) {
    return `#/file/${resolved}${hm[2] ? ':' + hm[2] + (hm[3] && hm[3] !== hm[2] ? '-' + hm[3] : '') : ''}`;
  }
  return null;
}

function inl(s) {
  const codes = [];
  const masked = String(s).replace(/(`+[^`]*?`+)/g, m => {
    const inner = m.replace(/^`+|`+$/g, '');
    const cm = inner.match(/^([A-Za-z0-9_./-]+\.[A-Za-z0-9]+):L?(\d+)(?:-L?(\d+))?$/);
    const resolved = cm ? resolveKnownPath(cm[1]) : null;
    let html;
    if (resolved && cm) {
      const rng = `${cm[2]}${cm[3] && cm[3] !== cm[2] ? '-' + cm[3] : ''}`;
      const canonical = `${resolved}:${rng}`;
      html = `<a class="code-ref" data-ref="${esc(canonical)}" href="#/file/${esc(canonical)}">${esc(inner)}</a>`;
    } else {
      html = `<code>${esc(inner)}</code>`;
    }
    codes.push(html);
    return `\x00C${codes.length - 1}\x00`;
  });
  const maskedMath = masked.replace(/(?<!\$)\$(?!\$)(\S(?:[^$\n]*?\S)?)\$(?!\$)/g, (_, tex) => {
    const html = window.Atlas && window.Atlas.formatMath ? window.Atlas.formatMath(tex) : esc(tex);
    codes.push(html);
    return `\x00C${codes.length - 1}\x00`;
  });
  let h = esc(maskedMath).replace(/&lt;br\s*\/?&gt;/gi, '<br>');
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
    if (u.startsWith('#/wiki/') || u.startsWith('#/')) return `<a href="${u}">${t}</a>`;
    const local = repoHref(u);
    if (local) {
      const refStr = local.replace(/^#\/file\//, '');
      return `<a class="code-ref" data-ref="${refStr}" href="${local}">${t}</a>`;
    }
    return `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  });
  h = h.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  return h.replace(/\x00C(\d+)\x00/g, (_, idx) => codes[+idx]);
}

const RE_LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const RE_FENCE = /^\s*```/;
const RE_VIZ_LINE = /^\s*:::viz\s+([A-Za-z0-9_.-]+)\s*$/;
const isTableStart = (ls, i) => /^\s*\|.*\|\s*$/.test(ls[i]) && i + 1 < ls.length && /^\s*\|?\s*:?-{2,}/.test(ls[i + 1]);
const indentOf = s => s.match(/^\s*/)[0].replace(/\t/g, '    ').length;

function md(src) {
  const ls = String(src || '').replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < ls.length) {
    const l = ls[i];
    if (/^\s*$/.test(l)) { i++; continue; }
    let vm;
    if ((vm = l.match(RE_VIZ_LINE))) {
      out.push(`<div class="atlas-viz-mount" data-viz="${esc(vm[1])}"></div>`);
      i++;
      continue;
    }
    if (RE_FENCE.test(l)) {
      const ind = indentOf(l), lang = l.trim().slice(3).trim().toLowerCase();
      const buf = []; i++;
      while (i < ls.length && !RE_FENCE.test(ls[i])) { buf.push(ls[i].slice(Math.min(ind, indentOf(ls[i])))); i++; }
      i++;
      const code = buf.join('\n');
      if (lang === 'html-viz' || lang === 'atlas-html') {
        out.push(`<div class="viz-card"><div class="viz-body atlas-inline-viz">${code}</div></div>`);
        continue;
      }
      const plain = /^(text|txt|ascii|plain)$/.test(lang);
      out.push('<pre><code>' + (plain ? esc(code) : hlBlock(code)) + '</code></pre>');
      continue;
    }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { const n = Math.min(m[1].length, 4); out.push(`<h${n}>${inl(m[2])}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (isTableStart(ls, i)) {
      const row = r => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
      const head = row(ls[i]); i += 2;
      let h = '<table><thead><tr>' + head.map(c => `<th>${inl(c)}</th>`).join('') + '</tr></thead><tbody>';
      while (i < ls.length && /^\s*\|/.test(ls[i])) { h += '<tr>' + row(ls[i]).map(c => `<td>${inl(c)}</td>`).join('') + '</tr>'; i++; }
      out.push(h + '</tbody></table>');
      continue;
    }
    if (/^\s*>/.test(l)) {
      const buf = [];
      while (i < ls.length && /^\s*>/.test(ls[i])) { buf.push(ls[i].replace(/^\s*>\s?/, '')); i++; }
      out.push('<blockquote>' + md(buf.join('\n')) + '</blockquote>');
      continue;
    }
    if ((m = l.match(RE_LIST))) {
      const base = indentOf(l);
      const ordered = /\d/.test(m[2]);
      const items = [];
      while (i < ls.length) {
        const lm = ls[i].match(RE_LIST);
        if (!lm || indentOf(ls[i]) !== base || (/\d/.test(lm[2]) !== ordered)) break;
        const stripBase = base + lm[2].length + 1;
        const first = lm[3]; i++;
        const rest = [];
        let subFence = false;
        while (i < ls.length) {
          const t = ls[i];
          if (RE_FENCE.test(t) && (subFence || indentOf(t) > base)) { subFence = !subFence; rest.push(t); i++; continue; }
          if (subFence) { rest.push(t); i++; continue; }
          if (/^\s*$/.test(t)) {
            let j = i; while (j < ls.length && /^\s*$/.test(ls[j])) j++;
            if (j < ls.length && indentOf(ls[j]) > base) { rest.push(''); i++; continue; }
            break;
          }
          if (indentOf(t) > base) { rest.push(t); i++; continue; }
          break;
        }
        if (!rest.length) items.push(inl(first));
        else {
          const nonEmpty = rest.filter(r => r.trim());
          const minInd = nonEmpty.length ? Math.min(stripBase, Math.min(...nonEmpty.map(indentOf))) : stripBase;
          const dedented = rest.map(r => r.slice(Math.min(minInd, indentOf(r))));
          const body = md(first + '\n' + dedented.join('\n'));
          items.push(body.replace(/^<p>([\s\S]*?)<\/p>/, '$1'));
        }
        while (i < ls.length && /^\s*$/.test(ls[i]) && i + 1 < ls.length && (ls[i + 1].match(RE_LIST) && indentOf(ls[i + 1]) === base && (/\d/.test(ls[i + 1].match(RE_LIST)[2]) === ordered))) i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>` + items.map(x => `<li>${x}</li>`).join('') + `</${tag}>`);
      continue;
    }
    const buf = [];
    while (i < ls.length && !/^\s*$/.test(ls[i]) && !RE_VIZ_LINE.test(ls[i]) && !RE_FENCE.test(ls[i]) && !/^#{1,6}\s/.test(ls[i]) && !RE_LIST.test(ls[i]) && !/^\s*>/.test(ls[i]) && !isTableStart(ls, i)) { buf.push(ls[i].trim()); i++; }
    out.push('<p>' + inl(buf.join('\n')).replace(/\n/g, '<br>') + '</p>');
  }
  return out.join('\n');
}

/* ------------------------------------------------------------------ */
/* 注释解析 & API 层（兼容实时服务与静态离线导出包）                   */
/* ------------------------------------------------------------------ */
const RE_BLOCK = /^## L(\d+)(?:-L?(\d+))?\s*\|\s*(.+)$/;
function parseAnn(text) {
  const ls = String(text || '').replace(/\r/g, '').split('\n');
  let title = '', overview = [], blocks = [], cur = null, inFence = false;
  for (const l of ls) {
    if (RE_FENCE.test(l)) inFence = !inFence;
    const m = !inFence && l.match(RE_BLOCK);
    if (m) {
      cur = { start: +m[1], end: +(m[2] || m[1]), title: m[3].trim(), body: [] };
      blocks.push(cur);
      continue;
    }
    if (!cur && !title && !inFence && /^# /.test(l)) { title = l.slice(2).trim(); continue; }
    (cur ? cur.body : overview).push(l);
  }
  blocks.forEach(b => b.body = b.body.join('\n').trim());
  blocks.sort((a, b) => a.start - b.start);
  return { title, overview: overview.join('\n').trim(), blocks };
}

const BUNDLE = window.ATLAS_STATIC_BUNDLE || null;
const api = {
  async manifest() {
    return BUNDLE ? BUNDLE.manifest : fetch('/api/manifest').then(r => r.json());
  },
  async wiki(id) {
    if (BUNDLE) return BUNDLE.wiki[id] || { id, title: id, markdown: '' };
    return fetch('/api/wiki?id=' + encodeURIComponent(id)).then(r => r.json());
  },
  async file(path) {
    if (BUNDLE) {
      const f = BUNDLE.files[path];
      if (f) return f;
      throw new Error(T('err_static_missing_file'));
    }
    const r = await fetch('/api/file?path=' + encodeURIComponent(path));
    if (!r.ok) throw new Error(T('err_file_not_found', { path }));
    return r.json();
  },
  async snippet(path, start, end) {
    const key = `${path}:${start || 1}:${end || ''}`;
    if (snippetCache.has(key)) return snippetCache.get(key);
    let data;
    if (BUNDLE) {
      const hit = BUNDLE.files[path] || Object.values(BUNDLE.files).find(x => x.path.endsWith('/' + path));
      if (!hit) throw new Error('not in bundle');
      const ls = hit.source.replace(/\r/g, '').split('\n');
      const n = ls.length;
      const s = Math.max(1, Math.min(n, start || 1));
      const e = Math.max(s, Math.min(n, end || Math.min(n, s + 22)));
      const ps = Math.max(1, s - 3), pe = Math.min(n, e + 3);
      const blk = (hit.blocks || []).find(b => b.start <= e && b.end >= s) || null;
      data = { path: hit.path, start: s, end: e, pad_start: ps, pad_end: pe, total_lines: n, lines: ls.slice(ps - 1, pe), block: blk };
    } else {
      const qs = `path=${encodeURIComponent(path)}&start=${start || 1}${end ? '&end=' + end : ''}`;
      const r = await fetch('/api/snippet?' + qs);
      if (!r.ok) throw new Error('snippet unavailable');
      data = await r.json();
    }
    snippetCache.set(key, data);
    return data;
  },
  async history() {
    return BUNDLE ? (BUNDLE.history || []) : fetch('/api/history').then(r => r.json());
  },
  async repoFiles(q = '') {
    if (BUNDLE) {
      return Object.keys(BUNDLE.files)
        .filter(p => !q || p.toLowerCase().includes(q.toLowerCase()))
        .map(p => ({ path: p, in_manifest: true }));
    }
    return fetch('/api/repo_files?q=' + encodeURIComponent(q)).then(r => r.json());
  },
};

/* ------------------------------------------------------------------ */
/* 多语言符号大纲提取                                                  */
/* ------------------------------------------------------------------ */
function parseSymbols(lines, path = '') {
  const ext = (path.split('.').pop() || '').toLowerCase();
  if (ext === 'py' || ext === '') return parsePySymbols(lines);
  const syms = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], ln = i + 1;
    let m;
    if ((m = raw.match(/^\s*(?:export\s+)?(?:pub\s+)?(?:class|struct|interface|enum|trait)\s+([A-Za-z_]\w*)/))) {
      syms.push({ name: m[1], line: ln, kind: 'cls', icon: 'C', level: raw.startsWith(' ') ? 1 : 0, tag: '' });
    } else if ((m = raw.match(/^\s*(?:export\s+)?(?:pub\s+)?(?:async\s+)?(?:fn|func|function)\s+([A-Za-z_]\w*)/))) {
      syms.push({ name: m[1], line: ln, kind: 'fn', icon: 'ƒ', level: raw.startsWith('  ') ? 1 : 0, tag: '' });
    } else if ((m = raw.match(/^\s*(__global__|__device__)\s+[\w:<>*&\s]+\b([A-Za-z_]\w*)\s*\(/))) {
      syms.push({ name: m[2], line: ln, kind: 'jit', icon: '⚡', level: 0, tag: m[1] });
    }
  }
  return syms;
}

function parsePySymbols(lines) {
  const syms = [], stack = [];
  let decos = [], decoParen = 0, inDoc = null;
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx], lineNo = idx + 1;
    let scan = raw;
    if (inDoc) {
      const endPos = scan.indexOf(inDoc);
      if (endPos === -1) continue;
      scan = scan.slice(endPos + 3);
      inDoc = null;
    }
    const noComment = scan.replace(/#.*$/, '');
    for (const q of ['"""', "'''"]) {
      let pos = 0, cnt = 0;
      while ((pos = noComment.indexOf(q, pos)) !== -1) { cnt++; pos += 3; }
      if (cnt % 2 === 1) { inDoc = q; break; }
    }
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (decoParen > 0) {
      for (const ch of noComment) { if (ch === '(') decoParen++; else if (ch === ')') decoParen = Math.max(0, decoParen - 1); }
      continue;
    }
    const ind = raw.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    let m;
    if ((m = raw.match(/^\s*@([A-Za-z_][\w.]*)/))) {
      decos.push(m[1]);
      for (const ch of noComment) { if (ch === '(') decoParen++; else if (ch === ')') decoParen = Math.max(0, decoParen - 1); }
      continue;
    }
    if ((m = raw.match(/^\s*class\s+([A-Za-z_]\w*)\b/))) {
      while (stack.length && stack[stack.length - 1].indent >= ind) stack.pop();
      const tag = decos.some(d => d.endsWith('dataclass')) ? '@dataclass' : '';
      syms.push({ name: m[1], line: lineNo, kind: 'cls', icon: 'C', level: Math.min(2, stack.length), tag });
      stack.push({ indent: ind, kind: 'class', name: m[1] });
      decos = [];
      continue;
    }
    if ((m = raw.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/))) {
      while (stack.length && stack[stack.length - 1].indent >= ind) stack.pop();
      const parent = stack[stack.length - 1];
      const isProp = decos.includes('property') || decos.some(d => d.endsWith('.setter'));
      const isJit = decos.some(d => d.includes('jit'));
      const isCompile = decos.some(d => d.includes('compile'));
      let kind = 'fn', icon = 'ƒ', tag = '';
      if (parent && parent.kind === 'class') { kind = isProp ? 'prop' : 'meth'; icon = isProp ? 'P' : 'M'; }
      else if (isJit) { kind = 'jit'; icon = '⚡'; }
      if (isJit) tag = '@jit';
      else if (isCompile) tag = '@compile';
      else if (decos.includes('classmethod')) tag = 'cls';
      else if (decos.includes('staticmethod')) tag = 'static';
      syms.push({ name: m[1], line: lineNo, kind, icon, level: Math.min(2, stack.length), tag });
      stack.push({ indent: ind, kind: 'def', name: m[1] });
      decos = [];
      continue;
    }
    decos = [];
    if (ind === 0 && (m = raw.match(/^([A-Z_][A-Z0-9_]{1,})\s*(?::[^=]+)?=/))) {
      syms.push({ name: m[1], line: lineNo, kind: 'var', icon: 'V', level: 0, tag: '' });
    }
  }
  return syms;
}

/* ------------------------------------------------------------------ */
/* 左栏导航 & 符号/章节大纲                                            */
/* ------------------------------------------------------------------ */
function shortLabel(path) {
  const parts = path.split('/');
  return parts.length > 2 ? parts.slice(-2).join('/') : path;
}

function inActiveSlice(itemSlice) {
  return !S.activeSlice || !itemSlice || itemSlice === S.activeSlice;
}

function renderSliceSelector() {
  const bar = $('#slice-bar');
  const sel = $('#slice-select');
  const slices = S.manifest?.slices || [];
  if (!bar || !sel) return;
  if (!slices.length) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  sel.innerHTML =
    (slices.length > 1 ? `<option value="">${esc(T('all_slices', { n: slices.length }))}</option>` : '') +
    slices.map(s => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
  if (slices.length === 1 && !S.activeSlice) S.activeSlice = slices[0].id;
  sel.value = S.activeSlice;
}

function renderSidebar() {
  const box = $('#nav-files');
  if (!box || !S.manifest) return;
  const routeHash = decodeURIComponent(location.hash || '#/');
  let h = `<a class="nav-item ${S.pageKind === 'home' ? 'active' : ''}" href="#/"><span class="nav-lbl">${esc(T('nav_home'))}</span></a>`;

  const wikis = (S.manifest.wiki || []).filter(w => inActiveSlice(w.slice));
  if (wikis.length) {
    h += `<div class="nav-sec">${esc(T('nav_wiki_sec'))}</div>`;
    for (const w of wikis) {
      const act = S.pageKind === 'wiki' && S.wikiId === w.id;
      h += `<a class="nav-item ${act ? 'active' : ''}" href="#/wiki/${encodeURIComponent(w.id)}" title="${esc(w.subtitle || w.title)}">
        <span class="nav-lbl">📘 ${esc(w.title)}</span>
        ${w.badge ? `<span class="nav-tag">${esc(w.badge)}</span>` : ''}
      </a>`;
    }
  }

  const chs = (S.manifest.chapters || []).filter(c => inActiveSlice(c.slice));
  if (chs.length) {
    h += `<div class="nav-sec">${esc(T('nav_code_sec'))}</div>`;
    for (const ch of chs) {
      h += `<div class="nav-ch">${esc(ch.title)}</div>`;
      for (const f of ch.files) {
        const act = S.pageKind === 'file' && S.file === f.path;
        const isSlicedFile = f.mode === 'sliced' && f.focus;
        const dotCls = !f.annotated ? 'pending' : (isSlicedFile ? 'sliced' : 'done');
        h += `<a class="nav-item nav-file ${act ? 'active' : ''}" href="#/file/${f.path}" title="${esc(f.path + (f.note ? ' — ' + f.note : ''))}">
          <span class="dot ${dotCls}"></span>
          <span class="nav-lbl">${esc(shortLabel(f.path))}${visited.has(f.path) ? ' ✓' : ''}</span>
          ${isSlicedFile ? `<span class="nav-tag slice">${esc(T('nav_slice_tag'))}</span>` : ''}
          <span class="n">${f.lines}</span>
        </a>`;
      }
    }
  }

  if (S.pageKind === 'file' && S.file && !S.allowed.has(S.file)) {
    h += `<div class="nav-sec">${esc(T('nav_adhoc_sec'))}</div>
      <a class="nav-item nav-file active" href="#/file/${S.file}">
        <span class="dot pending"></span><span class="nav-lbl">${esc(shortLabel(S.file))}</span>
        <span class="n">${S.srcLines.length}</span>
      </a>`;
  }

  h += `<div class="nav-sec">${esc(T('nav_res_sec'))}</div><a class="nav-item ${routeHash === '#/history' ? 'active' : ''}" href="#/history"><span class="nav-lbl">${esc(T('nav_all_hist'))}</span></a>`;
  box.innerHTML = h;
  renderOutline();
}

function isLineInBlocks(line) {
  return S.blocks.some(b => line >= b.start && line <= b.end + 3 && line >= b.start - 3);
}

function renderOutline() {
  const box = $('#nav-outline');
  const cnt = $('#outline-count');
  const ttl = $('#outline-title');
  if (!box) return;
  const q = ($('#outline-filter')?.value || '').trim().toLowerCase();

  if (S.pageKind === 'file' && S.file && S.srcLines.length) {
    if (ttl) ttl.textContent = T('outline_symbols_hdr');
    S.symbols = parseSymbols(S.srcLines, S.file);
    const isSliced = S.fileMeta?.mode === 'sliced' && S.blocks.length > 0;
    const list = q ? S.symbols.filter(s => s.name.toLowerCase().includes(q)) : S.symbols;
    if (cnt) cnt.textContent = String(S.symbols.length);
    if (!list.length) {
      box.innerHTML = `<div class="outline-empty">${esc(S.symbols.length ? T('outline_no_match') : T('outline_no_sym'))}</div>`;
      return;
    }
    box.innerHTML = list.map(s => {
      const inFocus = !isSliced || isLineInBlocks(s.line);
      return `<a class="sym-item lv${s.level} ${inFocus ? '' : 'dim-sym'}" data-sym-line="${s.line}" title="${esc(T('jump_sym_tip', { name: s.name, line: s.line }))}">
        <span class="sym-ic ${s.kind}">${s.icon}</span>
        <span class="sym-name">${esc(s.name)}</span>
        ${isSliced && inFocus ? `<span class="sym-tag focus-dot">${esc(T('outline_focus_tag'))}</span>` : (s.tag ? `<span class="sym-tag">${esc(s.tag)}</span>` : '')}
        <span class="sym-ln">L${s.line}</span>
      </a>`;
    }).join('');
    syncOutlineActive();
    return;
  }

  if (ttl) ttl.textContent = T('outline_toc_hdr');
  S.symbols = [];
  const items = $$('#main h1, #main h2, #main h3, #main .viz-title');
  const filtered = q ? items.filter(el => el.textContent.toLowerCase().includes(q)) : items;
  if (cnt) cnt.textContent = String(items.length);
  box.innerHTML = filtered.length
    ? filtered.map(el => {
        const isViz = el.classList.contains('viz-title');
        const lv = isViz ? 1 : (el.tagName === 'H3' ? 1 : 0);
        return `<a class="sym-item lv${lv}" data-sec-idx="${items.indexOf(el)}">
          <span class="sym-ic ${isViz ? 'viz' : 'var'}">${isViz ? '◈' : '§'}</span>
          <span class="sym-name">${esc(el.textContent)}</span>
        </a>`;
      }).join('')
    : `<div class="outline-empty">${esc(T('outline_no_sec'))}</div>`;
}

function syncOutlineActive() {
  if (S.pageKind === 'file' && S.file && S.symbols.length) {
    let curLine = 1;
    const visLines = $$('#main .ln');
    for (const el of visLines) {
      if (el.getBoundingClientRect().bottom >= 108) {
        curLine = +el.dataset.l;
        break;
      }
    }
    let activeSym = null;
    for (const s of S.symbols) { if (s.line <= curLine) activeSym = s; else break; }
    $$('#nav-outline .sym-item').forEach(el => {
      const isAct = Boolean(activeSym && +el.dataset.symLine === activeSym.line);
      if (isAct !== el.classList.contains('active')) {
        el.classList.toggle('active', isAct);
        if (isAct) el.scrollIntoView({ block: 'nearest' });
      }
    });
    return;
  }
  const items = $$('#main h1, #main h2, #main h3, #main .viz-title');
  if (!items.length) return;
  let activeIdx = 0;
  items.forEach((el, idx) => {
    if (el.getBoundingClientRect().top <= 130) activeIdx = idx;
  });
  $$('#nav-outline .sym-item').forEach(el => {
    el.classList.toggle('active', +el.dataset.secIdx === activeIdx);
  });
}

/* ------------------------------------------------------------------ */
/* L3 折叠区间展开与行号跳转                                           */
/* ------------------------------------------------------------------ */
function renderCodeLinesHtml(a, b) {
  let h = '';
  for (let k = a; k <= b; k++) {
    h += `<div class="ln" id="L${k}" data-l="${k}"><span class="no">${k}</span><span class="tx">${addIndentGuides(S.hlCache[k - 1] || ' ')}</span></div>`;
  }
  return h;
}

function expandFoldElement(foldEl, mode = 'all') {
  const s = +foldEl.dataset.foldStart;
  const e = +foldEl.dataset.foldEnd;
  if (!s || !e) return;
  withPinnedViewport(() => {
    if (mode === 'context' && e - s > 56) {
      const topEnd = s + 22;
      const botStart = e - 22;
      const midCount = botStart - topEnd - 1;
      const html = `
        <div class="seg gap" data-seg-start="${s}" data-seg-end="${topEnd}">
          <div class="code">${renderCodeLinesHtml(s, topEnd)}</div>
          <div class="note"><div class="note-inner">${esc(T('ctx_lines_lbl', { s, e: topEnd }))}<button class="btn small qbtn" data-ask="${s}-${topEnd}" style="margin-left:6px">${esc(T('ask_seg_btn'))}</button></div></div>
        </div>
        <div class="seg-fold" data-fold-start="${topEnd + 1}" data-fold-end="${botStart - 1}">
          <div class="seg-fold-bar">
            <span>${T('fold_still', { s: topEnd + 1, e: botStart - 1, n: midCount })}</span>
            <button type="button" class="btn small" data-unfold="all">${esc(T('unfold_rest'))}</button>
          </div>
        </div>
        <div class="seg gap" data-seg-start="${botStart}" data-seg-end="${e}">
          <div class="code">${renderCodeLinesHtml(botStart, e)}</div>
          <div class="note"><div class="note-inner">${esc(T('ctx_lines_lbl', { s: botStart, e }))}<button class="btn small qbtn" data-ask="${botStart}-${e}" style="margin-left:6px">${esc(T('ask_seg_btn'))}</button></div></div>
        </div>`;
      foldEl.outerHTML = html;
    } else {
      S.expandedFolds.add(`${s}-${e}`);
      foldEl.outerHTML = `<div class="seg gap" data-seg-start="${s}" data-seg-end="${e}">
        <div class="code">${renderCodeLinesHtml(s, e)}</div>
        <div class="note"><div class="note-inner">${esc(T('unfolded_lbl', { s, e }))}<button class="btn small qbtn" data-ask="${s}-${e}" style="margin-left:6px">${esc(T('ask_seg_btn'))}</button></div></div>
      </div>`;
    }
  }, false);
}

function ensureLineUnfolded(line) {
  for (const foldEl of $$('#main .seg-fold')) {
    const s = +foldEl.dataset.foldStart, e = +foldEl.dataset.foldEnd;
    if (line >= s && line <= e) {
      expandFoldElement(foldEl, 'all');
      break;
    }
  }
}

function jumpToLine(line, endLine = null) {
  ensureLineUnfolded(line);
  if (endLine) ensureLineUnfolded(endLine);
  const el = $('#L' + line);
  if (!el) return;
  hideFloat();
  window.scrollTo({ top: Math.max(0, window.scrollY + el.getBoundingClientRect().top - 104), behavior: 'smooth' });
  $$('.ln.flash').forEach(x => x.classList.remove('flash'));
  for (let k = line; k <= (endLine || line); k++) $('#L' + k)?.classList.add('flash');
  if (S.file) history.replaceState(null, '', `#/file/${S.file}:${line}${endLine && endLine !== line ? '-' + endLine : ''}`);
}

/* ------------------------------------------------------------------ */
/* 三层视图渲染：L1 全景 / L2 专题 Wiki + 图表 / L3 源码精读            */
/* ------------------------------------------------------------------ */
async function route() {
  const h = decodeURIComponent(location.hash || '#/');
  hideFloat();
  closePeek();
  let m;
  if ((m = h.match(/^#\/wiki\/(.+)$/))) {
    await showWiki(m[1]);
  } else if ((m = h.match(/^#\/file\/([^:]+)(?::L?(\d+)(?:-L?(\d+))?)?$/))) {
    await showFile(m[1], m[2] && +m[2], m[3] && +m[3]);
  } else if (h === '#/history') {
    S.pageKind = 'history'; S.file = null; S.wikiId = null; S.srcLines = [];
    showAllHistory();
  } else {
    S.pageKind = 'home'; S.file = null; S.wikiId = null; S.srcLines = [];
    await showHome();
  }
  renderSidebar();
  refreshHistory();
}

async function showHome() {
  $('#crumb').textContent = T('crumb_home');
  S.pageTitle = S.manifest.title;
  const wikis = (S.manifest.wiki || []).filter(w => inActiveSlice(w.slice));
  const chs = (S.manifest.chapters || []).filter(c => inActiveSlice(c.slice));
  const all = chs.flatMap(c => c.files);
  const total = all.reduce((a, f) => a + f.lines, 0);
  const done = all.filter(f => visited.has(f.path)).reduce((a, f) => a + f.lines, 0);
  const ann = all.filter(f => f.annotated).length;
  const isSliced = S.manifest.mode === 'sliced';

  let cardsHtml = '';
  if (wikis.length) {
    cardsHtml += `<h2>${esc(T('home_l2_hdr'))}</h2>
      <div class="cards">${wikis.map(w => `<div class="card" onclick="location.hash='#/wiki/${encodeURIComponent(w.id)}'">
        <h3>📘 ${esc(w.title)} ${w.badge ? `<span class="v-badge purple" style="margin-left:auto">${esc(w.badge)}</span>` : ''}</h3>
        <div class="muted small">${esc(w.subtitle || T('home_l2_sub_default'))}</div>
      </div>`).join('')}</div>`;
  }

  cardsHtml += `<h2>${esc(isSliced ? T('home_l3_sliced_hdr') : T('home_l3_full_hdr'))}</h2>
    <div class="cards">${chs.map(c => `<div class="card" onclick="location.hash='#/file/${c.files[0]?.path || ''}'">
      <h3>${esc(c.title)}</h3><div class="small">${esc(c.desc || '')}</div>
      <div class="files">${c.files.map(f => `${visited.has(f.path) ? '✓ ' : ''}${esc(f.path)} (${esc(f.mode === 'sliced' && f.focus ? T('home_file_sliced_stat', { n: f.lines }) : T('home_file_full_stat', { n: f.lines }))})`).join('<br>')}</div>
    </div>`).join('')}</div>`;

  const metaLine = T('home_meta', {
    repo: esc(S.manifest.repo_name),
    commit: esc(S.manifest.commit),
    mode: esc(isSliced ? T('home_mode_sliced') : T('home_mode_full')),
    ann,
    totalFiles: all.length,
    done,
    totalLines: total,
  });

  $('#main').innerHTML = `<div class="wiki-wrap md">
    <p class="muted small" style="margin:0 0 6px">${metaLine}</p>
    <div class="progress"><div style="width:${total ? (100 * done / total).toFixed(1) : 0}%"></div></div>
    ${S.manifest.overview_md ? md(S.manifest.overview_md) : `<h1>${esc(S.manifest.title)}</h1>`}
    ${cardsHtml}
  </div>`;
  await window.Atlas.mountAll($('#main'));
  renderOutline();
  window.scrollTo(0, 0);
}

async function showWiki(wikiId) {
  S.pageKind = 'wiki';
  S.wikiId = wikiId;
  S.file = null;
  S.srcLines = [];
  const main = $('#main');
  main.innerHTML = `<p class="muted">${esc(T('loading_wiki'))}</p>`;
  const data = await api.wiki(wikiId);
  S.wikiMd = data.markdown || '';
  S.pageTitle = T('page_prefix_wiki', { title: data.title || wikiId });
  $('#crumb').textContent = `wiki / ${data.title || wikiId}`;

  const wikis = (S.manifest.wiki || []).filter(w => inActiveSlice(w.slice));
  const idx = wikis.findIndex(w => w.id === wikiId);
  const prevW = wikis[idx - 1], nextW = wikis[idx + 1];
  const firstFile = (S.manifest.chapters || []).filter(c => inActiveSlice(c.slice)).flatMap(c => c.files)[0];

  main.innerHTML = `<div class="wiki-wrap md">
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <a href="#/" class="small muted">${esc(T('back_overview'))}</a>
      ${data.badge ? `<span class="v-badge purple">${esc(data.badge)}</span>` : ''}
      <span class="small muted">${T('wiki_ref_tip')}</span>
    </div>
    ${md(S.wikiMd)}
    <div style="display:flex;justify-content:space-between;margin-top:32px;padding-top:14px;border-top:1px solid var(--line)">
      ${prevW ? `<a class="btn" href="#/wiki/${encodeURIComponent(prevW.id)}">${esc(T('prev_wiki', { title: prevW.title }))}</a>` : `<a class="btn" href="#/">${esc(T('back_arch'))}</a>`}
      ${nextW ? `<a class="btn primary" href="#/wiki/${encodeURIComponent(nextW.id)}">${esc(T('next_wiki', { title: nextW.title }))}</a>` : (firstFile ? `<a class="btn primary" href="#/file/${firstFile.path}">${esc(T('enter_l3'))}</a>` : '<span></span>')}
    </div>
  </div>`;

  await window.Atlas.mountAll(main);
  renderOutline();
  window.scrollTo(0, 0);
}

async function showFile(path, l1, l2) {
  const main = $('#main');
  S.pageKind = 'file';
  S.wikiId = null;
  if (S.file !== path) {
    main.innerHTML = `<p class="muted">${esc(T('loading_file'))}</p>`;
    let fdata;
    try {
      fdata = await api.file(path);
    } catch (err) {
      main.innerHTML = `<div class="md"><h2>${esc(T('open_file_err'))}</h2><p class="muted">${esc(err.message)}</p><a class="btn" href="#/">${esc(T('back_home'))}</a></div>`;
      return;
    }
    S.file = fdata.path;
    S.fileMeta = fdata;
    S.pageTitle = T('page_prefix_file', { path: fdata.path });
    S.expandedFolds.clear();
    S.srcLines = fdata.source.replace(/\r/g, '').split('\n');
    if (S.srcLines.length && S.srcLines[S.srcLines.length - 1] === '') S.srcLines.pop();
    S.hlCache = hlLines(S.srcLines.join('\n'));
    const A = parseAnn(fdata.annotation);
    S.blocks = A.blocks;
    S.overview = A.overview;
    const N = S.srcLines.length;

    const segs = [];
    let pos = 1;
    for (const b of A.blocks) {
      const s = Math.max(b.start, pos), e = Math.min(b.end, N);
      if (s > e) continue;
      if (s > pos) segs.push({ start: pos, end: s - 1, note: false });
      segs.push({ ...b, start: s, end: e, note: true });
      pos = e + 1;
    }
    if (pos <= N) segs.push({ start: pos, end: N, note: false });

    const shouldFoldGaps = (fdata.mode === 'sliced' && A.blocks.length > 0);
    const ch = (S.manifest.chapters || []).find(c => c.files.some(f => f.path === S.file));

    const segHtml = segs.map(sg => {
      const spanLen = sg.end - sg.start + 1;
      const blank = !sg.note && S.srcLines.slice(sg.start - 1, sg.end).every(x => !x.trim());
      if (blank && spanLen <= 3) {
        return `<div class="seg gap"><div class="code">${renderCodeLinesHtml(sg.start, sg.end)}</div><div class="note"></div></div>`;
      }
      if (!sg.note && shouldFoldGaps && spanLen > 16) {
        return `<div class="seg-fold" data-fold-start="${sg.start}" data-fold-end="${sg.end}">
          <div class="seg-fold-bar">
            <span>${T('fold_collapsed', { s: sg.start, e: sg.end, n: spanLen })}</span>
            <button type="button" class="btn small" data-unfold="all">${esc(T('unfold_all'))}</button>
            ${spanLen > 60 ? `<button type="button" class="btn small" data-unfold="context">${esc(T('unfold_ctx'))}</button>` : ''}
          </div>
        </div>`;
      }
      const rng = sg.start === sg.end ? `L${sg.start}` : `L${sg.start}-L${sg.end}`;
      const note = sg.note
        ? `<div class="note-inner"><div class="note-title"><span>${inl(sg.title)}</span><span class="rng">${rng}</span>
             <span class="badge" data-badge="${sg.start}-${sg.end}"></span>
             <button class="btn qbtn" data-ask="${sg.start}-${sg.end}">${esc(T('ask_seg_btn'))}</button></div>
             <div class="md">${md(sg.body)}</div></div>`
        : `<div class="note-inner">${esc(A.blocks.length ? T('gap_code_lbl') : T('unannotated_file_lbl'))}
             <button class="btn qbtn" data-ask="${sg.start}-${sg.end}" style="margin-left:6px">${esc(T('ask_seg_btn'))}</button></div>`;
      return `<div class="seg ${sg.note ? '' : 'gap'}" data-seg-start="${sg.start}" data-seg-end="${sg.end}"><div class="code">${renderCodeLinesHtml(sg.start, sg.end)}</div><div class="note">${note}</div></div>`;
    }).join('');

    const noteFmt = fdata.note ? (window.Atlas?.isZh?.() ? `（${esc(fdata.note)}）` : ` (${esc(fdata.note)})`) : '';
    const sliceNotice = shouldFoldGaps
      ? `<div class="slice-banner">
          <span class="v-badge purple">${esc(T('slice_banner_badge'))}</span>
          <span>${T('slice_banner_body', { total: N, blocks: A.blocks.length, note: noteFmt })}</span>
          <button type="button" class="btn small" id="expand-all-folds-btn" style="margin-left:auto">${esc(T('expand_file_btn'))}</button>
        </div>`
      : '';

    main.innerHTML = `
      <div class="file-head">
        <h1>${esc(A.title || S.file)}</h1>
        ${!fdata.in_manifest ? `<span class="v-badge amber">${esc(T('adhoc_badge'))}</span>` : ''}
      </div>
      <div class="muted small">${T('file_stat_bar', { file: esc(S.file), lines: N, ch: ch ? ` · ${esc(ch.title)}` : '', blocks: A.blocks.length })}</div>
      ${sliceNotice}
      ${A.overview ? `<div class="overview md">${md(A.overview)}</div>` : ''}
      <div class="segs">${segHtml}</div>
      ${fileNav(S.file)}`;

    if ($('#expand-all-folds-btn')) {
      $('#expand-all-folds-btn').onclick = () => {
        $$('#main .seg-fold').forEach(el => expandFoldElement(el, 'all'));
        $('#expand-all-folds-btn').remove();
      };
    }

    await window.Atlas.mountAll(main);
    $('#crumb').textContent = S.file;
    visited.add(S.file);
    try { localStorage.setItem(S.siteKey + '_visited', JSON.stringify([...visited])); } catch {}
    window.scrollTo(0, 0);
    S.sel = null; S.anchor = null; S.quote = null; S.vizCtx = null;
  }

  if (l1) {
    ensureLineUnfolded(l1);
    if (l2) ensureLineUnfolded(l2);
    setSel(l1, l2 || l1, false);
    const el = $('#L' + l1);
    if (el) {
      el.scrollIntoView({ block: 'center' });
      for (let k = l1; k <= (l2 || l1); k++) $('#L' + k)?.classList.add('flash');
    }
  }
  updateBadges();
  lastViewportAnchor = captureViewportAnchor();
}

function fileNav(path) {
  const all = (S.manifest.chapters || []).filter(c => inActiveSlice(c.slice)).flatMap(c => c.files.map(f => f.path));
  const i = all.indexOf(path);
  const prev = i > 0 ? all[i - 1] : null;
  const next = i >= 0 && i < all.length - 1 ? all[i + 1] : null;
  return `<div style="display:flex;justify-content:space-between;margin-top:24px">
    ${prev ? `<a class="btn" href="#/file/${prev}">← ${esc(prev)}</a>` : `<a class="btn" href="#/">${esc(T('back_overview'))}</a>`}
    ${next ? `<a class="btn primary" href="#/file/${next}">${esc(next)} →</a>` : (i >= 0 ? `<a class="btn primary" href="#/">${esc(T('finish_slice_nav'))}</a>` : '')}</div>`;
}

/* ------------------------------------------------------------------ */
/* Code-Ref 悬浮源码预览气泡 & 底部源码速览抽屉 (`#peek-drawer`)        */
/* ------------------------------------------------------------------ */
let hoverTimer = 0;
let currentPeek = null;

function closePeek() {
  const d = $('#peek-drawer');
  if (d) d.hidden = true;
  currentPeek = null;
}

async function openPeek(refStr, originVizEl = null) {
  const p = window.Atlas.parseRef(refStr);
  if (!p) return;
  hidePopover();
  const originVizCap = originVizEl && window.Atlas?.captureVizContext ? window.Atlas.captureVizContext(originVizEl) : null;
  const drawer = $('#peek-drawer');
  const locEl = $('#peek-loc');
  const codeEl = $('#peek-code');
  const noteEl = $('#peek-note');
  const jumpBtn = $('#peek-jump-btn');
  if (!drawer) return;

  drawer.hidden = false;
  locEl.textContent = `${p.path}${p.start ? ':' + p.start + (p.end && p.end !== p.start ? '-' + p.end : '') : ''}`;
  codeEl.innerHTML = `<div style="padding:12px" class="muted small">${esc(T('peek_loading'))}</div>`;
  noteEl.innerHTML = '';

  try {
    const sn = await api.snippet(p.path, p.start || 1, p.end || (p.start ? p.start + 18 : 25));
    currentPeek = { ...sn, originVizCap };
    const rngStr = `${sn.start}${sn.end !== sn.start ? '-' + sn.end : ''}`;
    locEl.textContent = T('peek_loc_total', { path: sn.path, rng: rngStr, total: sn.total_lines });
    jumpBtn.href = `#/file/${sn.path}:${rngStr}`;
    const hl = hlLines(sn.lines.join('\n'));
    codeEl.innerHTML = sn.lines
      .map((_, idx) => {
        const ln = sn.pad_start + idx;
        const hi = ln >= sn.start && ln <= sn.end ? 'peek-hi' : '';
        return `<div class="ln ${hi}"><span class="no">${ln}</span><span class="tx">${addIndentGuides(hl[idx] || ' ')}</span></div>`;
      })
      .join('');
    if (sn.block) {
      noteEl.innerHTML = `<div class="small muted" style="margin-bottom:4px">${esc(T('peek_l3_hdr', { s: sn.block.start, e: sn.block.end }))}</div>
        <h3 style="margin-top:0">${esc(sn.block.title)}</h3>${md(sn.block.body)}`;
    } else {
      noteEl.innerHTML = `<div class="muted small">${esc(T('peek_no_card'))}</div>`;
    }
  } catch (err) {
    codeEl.innerHTML = `<div style="padding:12px;color:var(--red)">${esc(T('peek_err', { msg: err.message }))}</div>`;
  }
}

function hidePopover() {
  clearTimeout(hoverTimer);
  const pop = $('#ref-popover');
  if (pop) pop.hidden = true;
}

document.addEventListener('mouseover', ev => {
  const chip = ev.target.closest('.code-ref[data-ref]');
  if (!chip) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(async () => {
    const p = window.Atlas.parseRef(chip.dataset.ref);
    if (!p) return;
    try {
      const sn = await api.snippet(p.path, p.start || 1, p.end || (p.start ? p.start + 10 : 12));
      const pop = $('#ref-popover');
      if (!pop) return;
      const hl = hlLines(sn.lines.slice(0, 14).join('\n'));
      pop.innerHTML = `
        <div class="ref-pop-hdr">
          <b><code>${esc(sn.path)}:${sn.start}${sn.end !== sn.start ? '-' + sn.end : ''}</code></b>
          <span class="muted">${sn.block ? esc(sn.block.title) : esc(T('pop_click_hint'))}</span>
        </div>
        <div class="ref-pop-code">${sn.lines.slice(0, 14).map((_, i) => {
          const ln = sn.pad_start + i;
          return `<div class="ln ${ln >= sn.start && ln <= sn.end ? 'sel' : ''}"><span class="no">${ln}</span><span class="tx">${hl[i] || ' '}</span></div>`;
        }).join('')}</div>`;
      const r = chip.getBoundingClientRect();
      pop.hidden = false;
      const top = r.bottom + 8 + 240 < window.innerHeight ? r.bottom + 6 : Math.max(54, r.top - pop.offsetHeight - 6);
      const left = Math.max(12, Math.min(window.innerWidth - pop.offsetWidth - 16, r.left));
      pop.style.top = top + 'px';
      pop.style.left = left + 'px';
    } catch {}
  }, 220);
});

document.addEventListener('mouseout', ev => {
  if (ev.target.closest('.code-ref[data-ref]')) hidePopover();
});

$('#peek-close-btn').onclick = closePeek;
$('#peek-ask-btn').onclick = () => {
  if (!currentPeek) return;
  const codeText = currentPeek.lines
    .filter((_, idx) => {
      const ln = currentPeek.pad_start + idx;
      return ln >= currentPeek.start && ln <= currentPeek.end;
    })
    .join('\n');
  S.sel = { file: currentPeek.path, start: currentPeek.start, end: currentPeek.end, codeOverride: codeText };
  S.quote = null;
  if (currentPeek.originVizCap) {
    const cap = currentPeek.originVizCap;
    S.vizCtx = {
      label: `${T('linked_viz_prefix')}${cap.title}${cap.activeSummary ? ' [' + cap.activeSummary + ']' : ''}`,
      text: cap.snapshotMarkdown,
      refs: cap.refs || [],
    };
  } else {
    S.vizCtx = null;
  }
  startNewThread(false);
  openAsk(true);
};

/* ------------------------------------------------------------------ */
/* Quick Repo File Finder Modal (`⌘/Ctrl + K`)                         */
/* ------------------------------------------------------------------ */
let qfActiveIdx = 0;
let qfItems = [];

async function openQuickFile() {
  const modal = $('#quickfile-modal');
  const inp = $('#qf-input');
  if (!modal || !inp) return;
  modal.hidden = false;
  inp.value = '';
  await refreshQuickFileList('');
  setTimeout(() => inp.focus(), 20);
}
function closeQuickFile() {
  const modal = $('#quickfile-modal');
  if (modal) modal.hidden = true;
}
async function refreshQuickFileList(q) {
  qfItems = await api.repoFiles(q).catch(() => []);
  qfActiveIdx = 0;
  renderQuickFileList();
}
function renderQuickFileList() {
  const box = $('#qf-list');
  if (!box) return;
  if (!qfItems.length) {
    box.innerHTML = `<div class="outline-empty">${esc(T('qf_empty'))}</div>`;
    return;
  }
  box.innerHTML = qfItems
    .map((it, idx) => `<a class="qf-item ${idx === qfActiveIdx ? 'active' : ''}" href="#/file/${it.path}" data-qf-idx="${idx}">
      <span>${esc(it.path)}</span>
      ${it.in_manifest ? `<span class="v-badge green" style="margin-left:auto">${esc(T('qf_in_manifest'))}</span>` : `<span class="v-badge gray" style="margin-left:auto">${esc(T('qf_adhoc'))}</span>`}
    </a>`)
    .join('');
}

$('#open-quickfile').onclick = openQuickFile;
$('#qf-close').onclick = closeQuickFile;
$('#quickfile-modal').addEventListener('click', ev => {
  if (ev.target === $('#quickfile-modal') || ev.target.closest('.qf-item')) closeQuickFile();
});
$('#qf-input').addEventListener('input', ev => refreshQuickFileList(ev.target.value.trim()));
$('#qf-input').addEventListener('keydown', ev => {
  if (ev.key === 'ArrowDown') { ev.preventDefault(); qfActiveIdx = Math.min(qfItems.length - 1, qfActiveIdx + 1); renderQuickFileList(); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); qfActiveIdx = Math.max(0, qfActiveIdx - 1); renderQuickFileList(); }
  else if (ev.key === 'Enter' && qfItems[qfActiveIdx]) {
    ev.preventDefault();
    location.hash = `#/file/${qfItems[qfActiveIdx].path}`;
    closeQuickFile();
  } else if (ev.key === 'Escape') {
    ev.preventDefault();
    closeQuickFile();
  }
});

/* ------------------------------------------------------------------ */
/* 选择（代码行、L3 讲解、L1/L2 专题文字、状态机步骤、导师回答追问）    */
/* ------------------------------------------------------------------ */
function findNoteBody(a, b) {
  if (!S.blocks) return '';
  const blk = S.blocks.find(x => x.start === a && x.end === b) || S.blocks.find(x => x.start <= b && x.end >= a);
  return blk ? `### ${blk.title}\n${blk.body}` : '';
}
function setSel(a, b, showBtn = true, near = null) {
  if (!S.file) return;
  const s = Math.min(a, b), e = Math.max(a, b);
  S.sel = { file: S.file, start: s, end: e };
  S.vizCtx = null;
  $$('.ln.sel').forEach(x => x.classList.remove('sel'));
  for (let k = s; k <= e; k++) $('#L' + k)?.classList.add('sel');
  renderContext();
  if (showBtn && near) showFloat(near, T('float_ask_lines'), 'new');
}
function clearSel() {
  S.sel = null; S.anchor = null; S.quote = null; S.vizCtx = null;
  $$('.ln.sel').forEach(x => x.classList.remove('sel'));
  try { window.getSelection()?.removeAllRanges(); } catch {}
  if (S.pageKind === 'file' && S.file && location.hash.startsWith(`#/file/${S.file}:`)) {
    history.replaceState(null, '', `#/file/${S.file}`);
  }
  renderContext();
  hideFloat();
}
const selCode = () => {
  if (!S.sel) return '';
  if (S.sel.codeOverride !== undefined) return S.sel.codeOverride;
  return S.sel.file === S.file ? S.srcLines.slice(S.sel.start - 1, S.sel.end).join('\n') : '';
};

function showFloat(el, label = null, action = 'new') {
  const r = el.getBoundingClientRect();
  S.floatAction = action;
  $('#float-ask-go').textContent = label || T('float_ask_lines');
  const b = $('#float-ask');
  b.style.display = 'inline-flex';
  b.style.top = Math.max(56, r.top - 4) + 'px';
  b.style.left = Math.min(window.innerWidth - 195, r.right + 10) + 'px';
}
function showFloatAtRect(rect, label, action = 'new') {
  S.floatAction = action;
  $('#float-ask-go').textContent = label;
  const b = $('#float-ask');
  b.style.display = 'inline-flex';
  b.style.top = (rect.top > 92 ? rect.top - 36 : Math.min(window.innerHeight - 44, rect.bottom + 6)) + 'px';
  b.style.left = Math.max(16, Math.min(window.innerWidth - 200, rect.left)) + 'px';
}
function hideFloat() { $('#float-ask').style.display = 'none'; }

window.addEventListener('scroll', () => {
  if ($('#float-ask').style.display !== 'none') hideFloat();
  hidePopover();
}, { passive: true });

document.addEventListener('click', ev => {
  const unfoldBtn = ev.target.closest('[data-unfold]');
  if (unfoldBtn) {
    const foldEl = unfoldBtn.closest('.seg-fold');
    if (foldEl) expandFoldElement(foldEl, unfoldBtn.dataset.unfold);
    return;
  }

  const refChip = ev.target.closest('.code-ref[data-ref]');
  if (refChip && !ev.target.closest('#peek-drawer')) {
    const parsed = window.Atlas.parseRef(refChip.dataset.ref);
    if (parsed) {
      if (ev.metaKey || ev.ctrlKey) return;
      if (S.pageKind === 'file' && S.file && (S.file === parsed.path || S.file.endsWith('/' + parsed.path))) {
        ev.preventDefault();
        if (parsed.start) {
          setSel(parsed.start, parsed.end || parsed.start, false);
          jumpToLine(parsed.start, parsed.end);
        }
        return;
      }
      if (S.pageKind === 'wiki' || S.pageKind === 'home' || ev.target.closest('#askpanel')) {
        ev.preventDefault();
        openPeek(refChip.dataset.ref, refChip.closest('.ca-stepper, .viz-card'));
        return;
      }
    }
  }

  const svgRefEl = ev.target.closest('svg [data-ref]');
  if (svgRefEl) {
    ev.preventDefault();
    openPeek(svgRefEl.dataset.ref, svgRefEl.closest('.ca-stepper, .viz-card'));
    return;
  }

  if (ev.target.closest('#float-ask-go')) {
    hideFloat();
    if (S.floatAction === 'followup' && getActiveThread()) {
      setComposerCollapsed(false, true); renderContext(); openAsk(true);
    } else {
      startNewThread(false); openAsk(true);
    }
    return;
  }
  if (ev.target.closest('#float-ask-cancel')) { clearSel(); return; }

  const no = ev.target.closest('#main .ln .no');
  if (no) {
    S.quote = null; S.vizCtx = null;
    const l = +no.parentElement.dataset.l;
    if (!ev.shiftKey && S.sel && S.sel.file === S.file && S.sel.start === l && S.sel.end === l) { clearSel(); return; }
    if (ev.shiftKey && S.anchor) setSel(S.anchor, l, true, no.parentElement);
    else { S.anchor = l; setSel(l, l, true, no.parentElement); }
    history.replaceState(null, '', `#/file/${S.file}:${S.sel.start}${S.sel.end !== S.sel.start ? '-' + S.sel.end : ''}`);
    return;
  }
  const qb = ev.target.closest('[data-ask]');
  if (qb) {
    const [a, b] = qb.dataset.ask.split('-').map(Number);
    S.quote = null; S.vizCtx = null; S.anchor = a; setSel(a, b, false);
    const nb = findNoteBody(a, b);
    if (nb) S.quote = { text: '', label: T('quote_lbl_card'), noteBody: nb };
    startNewThread(false); openAsk(true); return;
  }
  const bd = ev.target.closest('[data-badge]');
  if (bd && bd.textContent) {
    const [a, b] = bd.dataset.badge.split('-').map(Number);
    const ths = getThreads().filter(t => t.file === S.file && t.start && t.start <= b && (t.end || t.start) >= a);
    if (ths.length) selectThread(ths[ths.length - 1].id, false);
    setComposerCollapsed(true); openAsk(false); return;
  }
  if ((S.sel || S.quote || S.vizCtx) && (Date.now() - (window._atlasJustAskedAt || 0) > 250) && !ev.target.closest('#ask-composer') && !ev.target.closest('#sidebar') && !ev.target.closest('#topbar') && !ev.target.closest('#peek-drawer') && !ev.target.closest('.ca-stepper, .viz-card') && !ev.target.closest('a')) {
    const gs = window.getSelection();
    if (!gs || gs.isCollapsed) {
      if (ev.target.closest('#askpanel')) { S.quote = null; renderContext(); hideFloat(); }
      else clearSel();
    }
  }
});

document.addEventListener('mouseup', ev => {
  if (ev.target.closest('#float-ask') || ev.target.closest('#ask-composer') || ev.target.closest('#sidebar') || ev.target.closest('#topbar') || ev.target.closest('#quickfile-modal')) return;
  const s = window.getSelection();
  if (!s || s.isCollapsed) return;
  const text = s.toString().trim();
  if (!text) return;
  if (ev.target.closest('#main .code')) {
    const lnOf = n => (n.nodeType === 1 ? n : n.parentElement)?.closest('.ln');
    const a = lnOf(s.anchorNode), b = lnOf(s.focusNode);
    if (!a || !b) return;
    S.quote = null; S.vizCtx = null; S.anchor = +a.dataset.l; setSel(+a.dataset.l, +b.dataset.l, true, b); return;
  }
  const rect = s.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null;
  if (!rect || (!rect.width && !rect.height)) return;
  const noteEl = ev.target.closest('.note');
  if (noteEl) {
    const seg = noteEl.closest('.seg');
    const a = seg ? +seg.dataset.segStart : null, b = seg ? +seg.dataset.segEnd : null;
    if (a && b) setSel(a, b, false);
    S.quote = { text: text.slice(0, 1500), label: T('quote_lbl_note'), noteBody: (a && b) ? findNoteBody(a, b) : '' };
    renderContext(); showFloatAtRect(rect, T('float_ask_note'), 'new'); return;
  }
  const selVizEl = ev.target.closest('.ca-stepper, .viz-card');
  if (selVizEl && window.Atlas?.captureVizContext) {
    const cap = window.Atlas.captureVizContext(selVizEl, ev.target);
    S.vizCtx = cap
      ? {
          label: `${cap.title}${cap.activeSummary ? ' [' + cap.activeSummary + ']' : ''}`,
          text: cap.snapshotMarkdown,
          refs: cap.refs || [],
        }
      : null;
    const pRef = cap?.refs?.[0] ? window.Atlas.parseRef(cap.refs[0]) : null;
    S.sel = pRef ? { file: pRef.path, start: pRef.start || 1, end: pRef.end || pRef.start || 1, codeOverride: '' } : null;
    $$('.ln.sel').forEach(x => x.classList.remove('sel'));
    const ctxText = S.pageKind === 'wiki' ? S.wikiMd.slice(0, 2600) : (S.overview || S.manifest?.overview_md?.slice(0, 2200) || '');
    S.quote = { text: text.slice(0, 1500), label: T('quote_lbl_viz'), noteBody: ctxText };
    renderContext();
    showFloatAtRect(rect, T('float_ask_viz'), 'new');
    return;
  }
  if (ev.target.closest('.overview') || ev.target.closest('.wiki-wrap')) {
    S.sel = null; S.vizCtx = null; $$('.ln.sel').forEach(x => x.classList.remove('sel'));
    const ctxText = S.pageKind === 'wiki' ? S.wikiMd.slice(0, 3200) : (S.overview || S.manifest?.overview_md?.slice(0, 2800) || '');
    S.quote = { text: text.slice(0, 1500), label: S.pageKind === 'wiki' ? T('quote_lbl_wiki') : T('quote_lbl_overview'), noteBody: ctxText };
    renderContext(); showFloatAtRect(rect, T('float_ask_doc'), 'new'); return;
  }
  if (ev.target.closest('#ask-thread .turn-a') && getActiveThread()) {
    S.quote = { text: text.slice(0, 1500), label: T('quote_lbl_answer'), noteBody: '', followupOnly: true };
    renderContext(); showFloatAtRect(rect, T('float_followup'), 'followup');
  }
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') {
    if (!$('#quickfile-modal').hidden) { closeQuickFile(); return; }
    if (!$('#peek-drawer').hidden) { closePeek(); return; }
    clearSel();
  }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'b') { ev.preventDefault(); toggleNav(); }
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openQuickFile(); }
});

/* ------------------------------------------------------------------ */
/* 视口零位移锚定 (`withPinnedViewport`)                               */
/* ------------------------------------------------------------------ */
let lastViewportAnchor = null, pinPulseTimer = 0, anchorRaf = 0;

function captureViewportAnchor() {
  if (S.sel && S.sel.file === S.file) {
    const selEl = $('#L' + S.sel.start);
    if (selEl) {
      const r = selEl.getBoundingClientRect();
      if (r.bottom > 48 && r.top < window.innerHeight) return { el: selEl, top: r.top, isLine: true };
    }
  }
  if (S.pageKind === 'file') {
    for (const el of $$('#main .ln')) {
      const r = el.getBoundingClientRect();
      if (r.bottom >= 86) return { el, top: r.top, isLine: true };
    }
  }
  for (const el of $$('#main h1, #main h2, #main .viz-card, #main .ca-stepper, #main .card, #main .qa')) {
    const r = el.getBoundingClientRect();
    if (r.bottom >= 76) return { el, top: r.top, isLine: false };
  }
  return null;
}

function restoreViewportAnchor(anchor, pulse = false) {
  if (!anchor || !anchor.el || !anchor.el.isConnected) return;
  const delta = anchor.el.getBoundingClientRect().top - anchor.top;
  if (Math.abs(delta) > 0.5) window.scrollBy(0, delta);
  if (pulse && anchor.isLine && !S.sel) {
    $$('.ln.anchor-pin').forEach(x => x.classList.remove('anchor-pin'));
    anchor.el.classList.add('anchor-pin');
    clearTimeout(pinPulseTimer);
    pinPulseTimer = setTimeout(() => anchor.el.classList.remove('anchor-pin'), 1100);
  }
  lastViewportAnchor = { el: anchor.el, top: anchor.el.getBoundingClientRect().top, isLine: anchor.isLine };
}

function withPinnedViewport(fn, pulse = false) {
  const anchor = captureViewportAnchor();
  fn();
  restoreViewportAnchor(anchor, pulse);
}

window.addEventListener('scroll', () => {
  if (!anchorRaf) anchorRaf = requestAnimationFrame(() => { anchorRaf = 0; lastViewportAnchor = captureViewportAnchor(); syncOutlineActive(); });
}, { passive: true });
window.addEventListener('resize', () => {
  if (lastViewportAnchor && lastViewportAnchor.el?.isConnected) restoreViewportAnchor(lastViewportAnchor, false);
});

/* ------------------------------------------------------------------ */
/* 导师问答面板（支持代码、讲解、专题页、交互状态机四种提问上下文）    */
/* ------------------------------------------------------------------ */
window._atlasBridge = {
  openPeek,
  askFromViz(opts) {
    S.quote = null;
    S.vizCtx = {
      label: opts.label || T('viz_default_title'),
      text: opts.vizContext || '',
      refs: opts.refs || [],
    };
    if (opts.file) {
      S.sel = { file: opts.file, start: opts.start || 1, end: opts.end || opts.start || 1, codeOverride: '' };
    } else {
      S.sel = null;
    }
    startNewThread(false);
    openAsk(true);
  },
};

function setStatus(text, isHtml = false) {
  for (const el of [$('#ask-status'), $('#ask-status-mini')]) {
    if (!el) continue;
    if (isHtml) el.innerHTML = text; else el.textContent = text;
  }
}
function setComposerCollapsed(collapsed, focus = false) {
  $('#ask-composer')?.classList.toggle('collapsed', Boolean(collapsed));
  if (!collapsed && focus) setTimeout(() => $('#ask-input')?.focus(), 40);
}
function setHistDrawer(open) { const d = $('#hist-drawer'); if (d) d.hidden = !open; }

function getThreads(records = S.history) {
  const map = new Map();
  for (const r of records) {
    const tid = r.thread_id || r.id;
    let th = map.get(tid);
    if (!th) {
      th = { id: tid, turns: [], cid: r.conversation_id || null, file: r.file || null, start: r.start || null, end: r.end || null, pageTitle: r.page_title || '', title: r.question || '', lastTs: r.ts || '' };
      map.set(tid, th);
    }
    th.turns.push(r);
    if (r.conversation_id) th.cid = r.conversation_id;
    th.lastTs = r.ts || th.lastTs;
  }
  return [...map.values()];
}
const getActiveThread = () => S.activeThreadId ? (getThreads().find(t => t.id === S.activeThreadId) || null) : null;
const fmtLoc = (f, s, e, fallback = null) => !f ? (fallback ?? T('loc_global')) : (s ? `${f}:${s}${e && e !== s ? '-' + e : ''}` : f);

function startNewThread(focus = false) {
  if (S.activeThreadId) S.prevThreadId = S.activeThreadId;
  if (S.quote?.followupOnly) S.quote = null;
  S.activeThreadId = null;
  setHistDrawer(false); setComposerCollapsed(false, focus);
  renderThread(); renderContext(); renderHistoryList();
}
function selectThread(tid, focus = false) {
  S.activeThreadId = tid; S.prevThreadId = null;
  setHistDrawer(false); renderThread(true); renderContext(); renderHistoryList();
  if (focus) setComposerCollapsed(false, true);
}
function openAsk(focus) {
  if (!document.body.classList.contains('ask-open')) withPinnedViewport(() => document.body.classList.add('ask-open'), true);
  refreshModels(false); renderThread(); renderContext();
  if (focus) setComposerCollapsed(false, true);
}
function closeAsk() {
  if (document.body.classList.contains('ask-open')) withPinnedViewport(() => document.body.classList.remove('ask-open'), true);
}

function renderContext() {
  const c = $('#ask-context'), th = getActiveThread(), badge = $('#thread-badge'), sendBtn = $('#ask-send'), inp = $('#ask-input'), comp = $('#ask-composer'), barLbl = $('#composer-bar-label');
  const qText = S.quote?.text || '', qShort = qText.length > 90 ? qText.slice(0, 90) + '…' : qText;
  if (th) {
    const n = th.turns.length;
    if (badge) { badge.textContent = T('badge_followup', { n }); badge.classList.add('followup'); }
    if (sendBtn && !S.busy) sendBtn.textContent = T('send_followup');
    if (inp) inp.placeholder = T('inp_ph_followup');
    comp?.classList.add('followup');
    if (barLbl) barLbl.textContent = T('comp_expand_followup', { n });
    let html = '';
    if (qText) html += `<div>${esc(T('ctx_followup_quote'))} <span class="muted">“${esc(qShort)}”</span> <a href="#" id="ctx-clear-quote" class="small">${esc(T('clear_lbl'))}</a></div>`;
    if (S.vizCtx) html += `<div>${esc(T('ctx_followup_viz'))} <b>${esc(S.vizCtx.label)}</b> <a href="#" id="ctx-clear-viz" class="small">${esc(T('clear_lbl'))}</a></div>`;
    if (!qText && !S.vizCtx) html += `${esc(T('ctx_followup_on'))} <b>${esc(fmtLoc(th.file, th.start, th.end, th.pageTitle || T('loc_cur_topic')))}</b> (<code>${esc(String(th.cid || '').slice(0, 8))}</code>)`;
    c.innerHTML = html;
    if ($('#ctx-clear-quote')) $('#ctx-clear-quote').onclick = e => { e.preventDefault(); S.quote = null; renderContext(); };
    if ($('#ctx-clear-viz')) $('#ctx-clear-viz').onclick = e => { e.preventDefault(); S.vizCtx = null; renderContext(); };
    return;
  }
  if (badge) {
    if (S.sessionMode === 'continuous') {
      badge.textContent = S.continuousCid ? T('badge_cont_id', { id: S.continuousCid.slice(0, 6) }) : T('badge_cont_first');
      badge.classList.add('followup');
    } else {
      badge.textContent = T('badge_isolated');
      badge.classList.remove('followup');
    }
  }
  if (sendBtn && !S.busy) sendBtn.textContent = BUNDLE ? T('send_offline') : T('send_ask');
  if (BUNDLE && sendBtn) sendBtn.disabled = true;
  if (inp) inp.placeholder = BUNDLE ? T('inp_ph_offline') : T('inp_ph_ask');
  comp?.classList.remove('followup');
  if (barLbl) barLbl.textContent = T('comp_expand_bar');
  const backLink = S.prevThreadId && getThreads().some(t => t.id === S.prevThreadId) ? ` · <a href="#" id="ctx-back-prev" class="small">${esc(T('back_prev_thread'))}</a>` : '';

  if (S.vizCtx) {
    const nRefs = S.vizCtx.refs?.length || (S.sel ? 1 : 0);
    const refTag = nRefs ? ` <span class="muted">${esc(T('ctx_viz_refs', { n: nRefs }))}</span>` : ` <span class="muted">${esc(T('ctx_viz_only'))}</span>`;
    const mergeLink = S.prevThreadId && getThreads().some(t => t.id === S.prevThreadId)
      ? ` · <a href="#" id="ctx-merge-prev" class="small" title="${esc(T('merge_prev_tip'))}">${esc(T('merge_prev_thread'))}</a>`
      : backLink;
    const qNote = qText ? `<div class="muted" style="margin-top:2px;white-space:pre-wrap">${esc(T('ctx_selected_prefix'))}“${esc(qText.length > 160 ? qText.slice(0, 160) + '…' : qText)}”</div>` : '';
    const previewPre = S.vizCtx.text
      ? `<details><summary class="small">${esc(T('ctx_preview_viz'))}</summary><pre>${esc(S.vizCtx.text.length > 2400 ? S.vizCtx.text.slice(0, 2400) + '\n…' : S.vizCtx.text)}</pre></details>`
      : '';
    c.innerHTML = `◈ <b>${esc(S.vizCtx.label)}</b>${refTag} <a href="#" id="ctx-clear" class="small">${esc(T('clear_lbl'))}</a>${mergeLink}${qNote}${previewPre}`;
    $('#ctx-clear').onclick = e => { e.preventDefault(); clearSel(); };
    if ($('#ctx-merge-prev')) {
      $('#ctx-merge-prev').onclick = e => {
        e.preventDefault();
        const keepViz = S.vizCtx, keepQuote = S.quote, keepSel = S.sel;
        selectThread(S.prevThreadId, true);
        S.vizCtx = keepViz; S.quote = keepQuote; S.sel = keepSel;
        renderContext();
      };
    }
  } else if (qText) {
    const locTag = S.sel ? ` · <b style="color:var(--accent2)">${esc(fmtLoc(S.sel.file, S.sel.start, S.sel.end))}</b>` : ` · <b>${esc(S.pageTitle)}</b>`;
    c.innerHTML = `📖 <b>${esc(S.quote.label || T('quote_lbl_default'))}</b>${locTag} <a href="#" id="ctx-clear" class="small">${esc(T('clear_lbl'))}</a>${backLink}<div class="muted" style="margin-top:2px;white-space:pre-wrap">“${esc(qText.length > 220 ? qText.slice(0, 220) + '…' : qText)}”</div>`;
    $('#ctx-clear').onclick = e => { e.preventDefault(); clearSel(); };
  } else if (S.sel) {
    const code = selCode(), loc = fmtLoc(S.sel.file, S.sel.start, S.sel.end), nLines = S.sel.end - S.sel.start + 1;
    c.innerHTML = `<b style="color:var(--accent2)">${esc(loc)}</b> <span class="muted">${esc(T('ctx_lines_n', { n: nLines }))}</span> <a href="#" id="ctx-clear" class="small">${esc(T('clear_lbl'))}</a>${backLink}${code ? `<details><summary class="small">${esc(T('ctx_preview_code'))}</summary><pre>${esc(code.length > 1000 ? code.slice(0, 1000) + '\n…' : code)}</pre></details>` : ''}`;
    $('#ctx-clear').onclick = e => { e.preventDefault(); clearSel(); };
  } else {
    c.innerHTML = `${T('ctx_default', { page: esc(S.pageTitle || T('crumb_home')), askStep: esc(T('step_ask')) })}${backLink}`;
  }
  if ($('#ctx-back-prev')) $('#ctx-back-prev').onclick = e => { e.preventDefault(); selectThread(S.prevThreadId, true); };
}

function turnHtml(r, idx) {
  const loc = fmtLoc(r.file, r.start, r.end, r.page_title || '');
  const href = r.file ? `#/file/${r.file}${r.start ? ':' + r.start + (r.end && r.end !== r.start ? '-' + r.end : '') : ''}` : '#/';
  const mTag = r.model_label || r.model ? ` · <b>${esc(r.model_label || r.model)}</b>` : '';
  const qQuote = r.quote ? `<div class="turn-quote">📖 ${esc(r.quote_label || T('quote_lbl_default'))}: “${esc(r.quote.length > 220 ? r.quote.slice(0, 220) + '…' : r.quote)}”</div>` : '';
  return `<div class="turn">
    <div class="turn-q"><span class="tnum">Q${idx + 1}</span>${r.file ? `<a class="loc code-ref" data-ref="${esc(loc)}" href="${href}">${esc(loc)}</a>` : (loc ? `<span class="loc">${esc(loc)}</span>` : '')}<span>${esc(r.question)}</span>${qQuote}</div>
    <div class="turn-a"><div class="md">${md(r.answer)}</div>
      <div class="turn-meta"><span>${esc(r.ts)} · ${r.seconds ?? '?'}s${mTag} · ${esc(T('turn_session_lbl'))} ${esc(String(r.conversation_id || '').slice(0, 8))}</span></div></div></div>`;
}

function renderThread(scrollBottom = false) {
  const box = $('#ask-thread'); if (!box) return;
  const th = getActiveThread(), turns = th ? th.turns : [];
  let h = turns.map((r, i) => turnHtml(r, i)).join('');
  if (S.streaming && (!S.activeThreadId || S.streaming.threadId === S.activeThreadId)) {
    const st = S.streaming;
    const stQuote = st.quote ? `<div class="turn-quote">📖 ${esc(st.quoteLabel || T('quote_lbl_default'))}: “${esc(st.quote.length > 220 ? st.quote.slice(0, 220) + '…' : st.quote)}”</div>` : '';
    h += `<div class="turn"><div class="turn-q"><span class="tnum">Q${turns.length + 1}</span>${st.loc ? `<span class="loc">${esc(st.loc)}</span>` : ''}<span>${esc(st.question)}</span>${stQuote}</div>
      <div class="turn-a"><div class="md ${st.done ? '' : 'cursor'}">${md(st.text) || `<span class="muted">${esc(T('streaming_placeholder'))}</span>`}</div></div></div>`;
  }
  box.innerHTML = h || `<div class="thread-empty">${T('thread_empty_html')}</div>`;
  if (h && scrollBottom) box.scrollTop = box.scrollHeight;
}

let liveRaf = 0;
async function sendAsk() {
  if (BUNDLE) return;
  const q = $('#ask-input').value.trim();
  if (!q || S.busy) return;
  S.busy = true; $('#ask-send').disabled = true;
  const curThread = getActiveThread(), isFollowup = Boolean(curThread && curThread.cid);
  const tid = curThread ? curThread.id : ('th_' + Date.now().toString(36));
  const lastTurn = curThread ? curThread.turns[curThread.turns.length - 1] : null;
  const selChanged = Boolean(S.sel && (!lastTurn || S.sel.file !== lastTurn.file || S.sel.start !== lastTurn.start || S.sel.end !== lastTurn.end));
  const attachContext = !isFollowup || (selChanged && $('#ask-withcode').checked);
  const sentQuote = S.quote ? { ...S.quote } : null;
  const sentViz = S.vizCtx ? { ...S.vizCtx } : null;
  const file = S.sel ? S.sel.file : (curThread?.file || S.file);
  const body = {
    question: q,
    thread_id: tid,
    turn: curThread ? curThread.turns.length + 1 : 1,
    session_mode: S.sessionMode,
    is_followup: isFollowup,
    conversation_id: isFollowup ? curThread.cid : undefined,
    attach_context: attachContext,
    page_title: S.pageTitle,
    file,
    start: attachContext && S.sel ? S.sel.start : (curThread && !selChanged ? curThread.start : null),
    end: attachContext && S.sel ? S.sel.end : (curThread && !selChanged ? curThread.end : null),
    code: attachContext && $('#ask-withcode').checked ? selCode() : '',
    quote: sentQuote?.text || '',
    quote_label: sentQuote?.label || '',
    viz_context: sentViz?.text || '',
    refs: sentViz?.refs || [],
    page_visuals_digest: (!sentViz && !isFollowup && (S.pageKind === 'wiki' || S.pageKind === 'home') && window.Atlas?.capturePageVisualsDigest)
      ? window.Atlas.capturePageVisualsDigest($('#main'))
      : '',
    note_context: sentQuote?.noteBody || (attachContext && S.sel && S.sel.file === S.file ? findNoteBody(S.sel.start, S.sel.end) : (S.pageKind === 'wiki' ? S.wikiMd.slice(0, 3200) : (S.pageKind === 'home' ? (S.manifest?.overview_md?.slice(0, 2600) || '') : ''))),
    model: $('#ask-model')?.value || undefined,
    effort: $('#ask-effort').value || undefined,
  };
  S.activeThreadId = tid; S.quote = null; S.vizCtx = null;
  S.streaming = { threadId: tid, loc: fmtLoc(body.file, body.start, body.end, S.pageTitle), question: q, quote: sentQuote?.text || '', quoteLabel: sentQuote?.label || '', text: '', done: false };
  $('#ask-input').value = '';
  setHistDrawer(false); setComposerCollapsed(true);
  renderThread(true); renderContext();
  const t0 = Date.now();
  let autoScrolledStart = false;
  const timer = setInterval(() => {
    if (S.streaming && !S.streaming.text) {
      setStatus(T(isFollowup ? 'thinking_followup' : 'thinking_new', { s: Math.round((Date.now() - t0) / 1000) }));
    }
  }, 1000);
  try {
    const resp = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!resp.ok || !resp.body) throw new Error('HTTP ' + resp.status + ' ' + (await resp.text()));
    const reader = resp.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, k); buf = buf.slice(k + 2);
        let ev = 'message', data = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event: ')) ev = line.slice(7);
          else if (line.startsWith('data: ')) data += line.slice(6);
        }
        let d = {}; try { d = JSON.parse(data); } catch {}
        if (ev === 'delta') {
          if (S.streaming) S.streaming.text += d.text;
          setStatus(T('answering_status', { s: Math.round((Date.now() - t0) / 1000) }));
          if (!liveRaf) liveRaf = requestAnimationFrame(() => { liveRaf = 0; renderThread(!autoScrolledStart); autoScrolledStart = true; });
        } else if (ev === 'status' || ev === 'log') setStatus(d.text);
        else if (ev === 'done') {
          if (S.streaming) { if (d.answer && !S.streaming.text) S.streaming.text = d.answer; S.streaming.done = true; }
          if (d.thread_id) S.activeThreadId = d.thread_id;
          if (d.continuous_cid) { S.continuousCid = d.continuous_cid; updateSessionUI(); }
          setStatus(T('done_status', { s: d.seconds, m: d.model_label || d.model ? ' · ' + (d.model_label || d.model) : '' }));
        } else if (ev === 'error') {
          setStatus(`<span style="color:var(--red)">${esc(T('err_prefix', { msg: d.text }))}</span>`, true);
          S.quote = sentQuote; S.vizCtx = sentViz; setComposerCollapsed(false, true); $('#ask-input').value = q;
        }
      }
    }
  } catch (e) {
    setStatus(`<span style="color:var(--red)">${esc(T('req_fail', { msg: e.message }))}</span>`, true);
    S.quote = sentQuote; S.vizCtx = sentViz; setComposerCollapsed(false, true); $('#ask-input').value = q;
  } finally {
    clearInterval(timer); S.busy = false; S.streaming = null; $('#ask-send').disabled = false;
    await refreshHistory(); renderThread(false); renderContext();
  }
}

function renderHistoryList() {
  const allThreads = getThreads(), all = $('#hist-all').checked || !S.file;
  const ths = allThreads.filter(t => all || t.file === S.file).reverse();
  if ($('#hist-count')) $('#hist-count').textContent = String(ths.length);
  $('#ask-history').innerHTML = ths.length
    ? ths.map(th => {
        const last = th.turns[th.turns.length - 1], mTag = last?.model_label || last?.model ? ` · ${last.model_label || last.model}` : '';
        return `<div class="th-item ${th.id === S.activeThreadId ? 'active' : ''}" data-tid="${esc(th.id)}">
          <div class="th-top"><span class="loc">${esc(fmtLoc(th.file, th.start, th.end, th.pageTitle || T('loc_wiki_fallback')))}</span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(th.title)}</span><span class="cnt">${esc(T('turns_cnt', { n: th.turns.length }))}</span></div>
          <div class="th-sub">${esc(th.lastTs)}${esc(mTag)} · ${esc(T('hist_click_sub'))}</div></div>`;
      }).join('')
    : `<div class="muted small">${esc(T('hist_empty', { extra: allThreads.length ? T('hist_empty_extra', { n: allThreads.length }) : '' }))}</div>`;
}
async function refreshHistory() {
  try { S.history = await api.history(); } catch { S.history = []; }
  renderHistoryList(); updateBadges(); lastViewportAnchor = captureViewportAnchor();
}
function updateBadges() {
  const ths = getThreads();
  $$('[data-badge]').forEach(b => {
    const [a, e] = b.dataset.badge.split('-').map(Number);
    const n = ths.filter(t => t.file === S.file && t.start && t.start <= e && (t.end || t.start) >= a).reduce((acc, t) => acc + t.turns.length, 0);
    b.textContent = n ? `💬${n}` : '';
  });
}
function showAllHistory() {
  $('#crumb').textContent = T('all_hist_crumb');
  api.history().then(list => {
    S.history = list;
    const ths = getThreads(list).reverse();
    $('#main').innerHTML = `<div class="wiki-wrap md"><h1>${esc(T('all_hist_hdr', { t: ths.length, n: list.length }))}</h1></div>` +
      (ths.length ? ths.map(th => `<div class="qa open" style="margin-bottom:16px;max-width:1100px">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><b style="color:var(--accent2)">${esc(fmtLoc(th.file, th.start, th.end, th.pageTitle || T('loc_wiki_fallback')))}</b>
          <span class="muted small">${esc(T('all_hist_meta', { n: th.turns.length, cid: String(th.cid || '').slice(0, 8) }))}</span>
          <button class="btn small" data-open-tid="${esc(th.id)}" style="margin-left:auto">${esc(T('all_hist_continue'))}</button></div>
        ${th.turns.map((r, i) => turnHtml(r, i)).join('')}</div>`).join('') : `<p class="muted">${esc(T('all_hist_none'))}</p>`);
    $$('[data-open-tid]').forEach(btn => btn.onclick = () => { selectThread(btn.dataset.openTid, true); openAsk(true); });
  });
}

$('#ask-history').addEventListener('click', ev => {
  const item = ev.target.closest('[data-tid]');
  if (item) { selectThread(item.dataset.tid, false); setComposerCollapsed(true); }
});
$('#new-thread-btn').onclick = () => startNewThread(true);
$('#toggle-hist-btn').onclick = () => { const d = $('#hist-drawer'); if (d) d.hidden = !d.hidden; };
$('#composer-bar').onclick = () => setComposerCollapsed(false, true);
$('#collapse-comp-btn').onclick = () => setComposerCollapsed(true);
$('#toggle-opts-btn').onclick = () => { const o = $('#ask-opts'); if (o) o.hidden = !o.hidden; };

/* ---------- 拖拽调尺寸 & 左栏折叠 & 主题/模型/会话 ---------- */
function bindDrag(el, cls, onMoveFn) {
  el?.addEventListener('mousedown', ev => {
    ev.preventDefault(); document.body.classList.add(cls);
    const up = () => { document.body.classList.remove(cls); window.removeEventListener('mousemove', onMoveFn); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', onMoveFn); window.addEventListener('mouseup', up);
  });
}
bindDrag($('#ask-resizer'), 'resizing-ask', e => {
  const w = Math.max(360, Math.min(Math.min(920, Math.round(window.innerWidth * 0.66)), window.innerWidth - e.clientX));
  withPinnedViewport(() => document.documentElement.style.setProperty('--ask', w + 'px'), false);
  try { localStorage.setItem('ca_ask_w', String(w)); } catch {}
});
bindDrag($('#nav-resizer'), 'resizing-nav', e => {
  const w = Math.max(210, Math.min(480, e.clientX));
  withPinnedViewport(() => document.documentElement.style.setProperty('--nav', w + 'px'), false);
  try { localStorage.setItem('ca_nav_w', String(w)); } catch {}
});
bindDrag($('#outline-resizer'), 'resizing-outline', e => {
  const r = $('#sidebar').getBoundingClientRect();
  const h = Math.max(80, Math.min(r.height - 90, Math.round(r.bottom - e.clientY)));
  document.documentElement.style.setProperty('--outline-h', h + 'px');
  try { localStorage.setItem('ca_outline_h', String(h)); } catch {}
});

function applyNavCollapsed(collapsed, pin = true) {
  const apply = () => document.body.classList.toggle('nav-collapsed', Boolean(collapsed));
  if (pin) withPinnedViewport(apply, true); else apply();
  try { localStorage.setItem('ca_nav_closed', collapsed ? '1' : '0'); } catch {}
}
function toggleNav() { applyNavCollapsed(!document.body.classList.contains('nav-collapsed'), true); }
if (localStorage.getItem('ca_nav_closed') === '1') applyNavCollapsed(true, false);
$('#toggle-nav').onclick = toggleNav;
$('#hdr-files').onclick = () => { const p = $('#pane-files'); p.classList.toggle('collapsed'); if (p.classList.contains('collapsed') && $('#pane-outline').classList.contains('collapsed')) $('#pane-outline').classList.remove('collapsed'); };
$('#hdr-outline').onclick = () => { const p = $('#pane-outline'); p.classList.toggle('collapsed'); if (p.classList.contains('collapsed') && $('#pane-files').classList.contains('collapsed')) $('#pane-files').classList.remove('collapsed'); };
$('#outline-filter').addEventListener('input', renderOutline);
$('#nav-outline').addEventListener('click', ev => {
  const item = ev.target.closest('.sym-item'); if (!item) return;
  if (item.dataset.symLine) jumpToLine(+item.dataset.symLine);
  else if (item.dataset.secIdx !== undefined) {
    const target = $$('#main h1, #main h2, #main h3, #main .viz-title')[+item.dataset.secIdx];
    if (target) window.scrollTo({ top: Math.max(0, window.scrollY + target.getBoundingClientRect().top - 68), behavior: 'smooth' });
  }
});

$('#slice-select')?.addEventListener('change', ev => {
  S.activeSlice = ev.target.value;
  renderSidebar();
  if (S.pageKind === 'home') showHome();
});

function applyTheme(t) {
  const th = t === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', th);
  try { localStorage.setItem('ca_theme', th); } catch {}
  if ($('#theme-toggle')) $('#theme-toggle').textContent = th === 'dark' ? T('theme_light') : T('theme_dark');
}
applyTheme(localStorage.getItem('ca_theme') || localStorage.getItem('ct_theme') || 'light');
$('#theme-toggle').onclick = () => applyTheme((document.documentElement.getAttribute('data-theme') || 'light') === 'dark' ? 'light' : 'dark');

async function refreshModels(force = false) {
  if (BUNDLE) return;
  const sel = $('#ask-model'); if (!sel) return;
  try {
    const d = await fetch('/api/models' + (force ? '?refresh=1' : '')).then(r => r.json());
    const saved = localStorage.getItem('ca_model') || '';
    const cliSuffix = d.cli_default_label || d.cli_default ? T('opt_cur_cli', { m: d.cli_default_label || d.cli_default }) : '';
    sel.innerHTML = `<option value="">${esc(T('opt_follow_cli') + cliSuffix)}</option>` + (d.models || []).map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
    if (saved && [...sel.options].some(o => o.value === saved)) sel.value = saved;
  } catch {}
}
$('#ask-model').onchange = () => { try { localStorage.setItem('ca_model', $('#ask-model').value); } catch {} };

function applyStaticDomLabels() {
  const setTxt = (id, key) => { const el = $(id); if (el) el.textContent = T(key); };
  const setTip = (id, key) => { const el = $(id); if (el) el.title = T(key); };
  setTxt('#toggle-nav', 'toggle_nav');
  setTip('#toggle-nav', 'toggle_nav_tip');
  setTxt('#qf-btn-lbl', 'quick_open_label');
  setTip('#open-quickfile', 'quick_open_tip');
  setTxt('#sess-mode-isolated', 'sess_isolated');
  setTip('#sess-mode-isolated', 'sess_isolated_tip');
  setTxt('#sess-cont-lbl', 'sess_cont_label');
  setTip('#sess-mode-cont', 'sess_cont_tip');
  setTxt('#sess-reset-cont', 'sess_reset');
  setTip('#sess-reset-cont', 'sess_reset_tip');
  setTip('#theme-toggle', 'theme_tip');
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
  setTxt('#toggle-ask', 'tutor_btn');
  setTxt('#slice-lens-lbl', 'slice_lens');
  setTxt('#explorer-hdr-lbl', 'explorer_hdr');
  if ($('#outline-filter')) $('#outline-filter').placeholder = T('outline_filter_ph');
  setTxt('#peek-badge-lbl', 'peek_badge');
  setTxt('#peek-ask-btn', 'peek_ask_btn');
  setTxt('#peek-jump-btn', 'peek_jump_btn');
  if ($('#qf-input')) $('#qf-input').placeholder = T('qf_placeholder');
  setTxt('#ask-head-title', 'ask_title');
  setTxt('#hist-btn-lbl', 'hist_btn_label');
  setTip('#toggle-hist-btn', 'hist_btn_tip');
  setTxt('#new-thread-btn', 'new_q_btn');
  setTip('#new-thread-btn', 'new_q_tip');
  setTip('#close-ask', 'close_tip');
  setTxt('#hist-hdr-lbl', 'hist_hdr');
  setTxt('#hist-sub-lbl', 'hist_sub');
  setTxt('#hist-all-lbl', 'hist_all_pages');
  setTxt('#expand-comp-btn', 'expand_btn');
  setTxt('#toggle-opts-btn', 'opts_btn');
  setTip('#toggle-opts-btn', 'opts_tip');
  setTxt('#collapse-comp-btn', 'collapse_btn');
  setTip('#collapse-comp-btn', 'collapse_tip');
  setTxt('#opt-model-lbl', 'opt_model');
  setTxt('#opt-effort-lbl', 'opt_effort');
  setTxt('#opt-effort-def', 'opt_effort_def');
  setTxt('#opt-withcode-lbl', 'opt_withcode');
  setTxt('#float-ask-go', 'float_ask_lines');
  setTip('#float-ask-cancel', 'float_cancel_tip');
}

function updateSessionUI() {
  const isoBtn = $('#sess-mode-isolated');
  const contBtn = $('#sess-mode-cont');
  const cidSpan = $('#sess-cont-id');
  const rstBtn = $('#sess-reset-cont');
  if (!isoBtn || !contBtn) return;
  if (BUNDLE) {
    isoBtn.textContent = T('static_bundle');
    contBtn.hidden = true;
    if (rstBtn) rstBtn.hidden = true;
    return;
  }
  const isCont = S.sessionMode === 'continuous';
  isoBtn.classList.toggle('active', !isCont);
  contBtn.classList.toggle('active', isCont);
  if (cidSpan) cidSpan.textContent = isCont ? (S.continuousCid ? '#' + S.continuousCid.slice(0, 6) : T('sess_cont_pending')) : '';
  if (rstBtn) rstBtn.hidden = !isCont;
  renderContext();
}

function applySessionPayload(s) {
  if (!s) return;
  S.sessionMode = s.mode === 'continuous' ? 'continuous' : 'per_question';
  S.continuousCid = s.continuous_cid || null;
  S.session = s.conversation_id || null;
  updateSessionUI();
}

$('#sess-mode-isolated')?.addEventListener('click', async () => {
  if (BUNDLE) return;
  const r = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'set_mode', mode: 'per_question' }),
  }).then(x => x.json());
  applySessionPayload(r);
  setStatus(T('status_switched_iso'));
});

$('#sess-mode-cont')?.addEventListener('click', async () => {
  if (BUNDLE) return;
  const r = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'set_mode', mode: 'continuous' }),
  }).then(x => x.json());
  applySessionPayload(r);
  setStatus(r.continuous_cid ? T('status_switched_cont_id', { id: r.continuous_cid.slice(0, 6) }) : T('status_switched_cont_new'));
});

$('#sess-reset-cont')?.addEventListener('click', async () => {
  if (BUNDLE) return;
  const r = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reset_continuous' }),
  }).then(x => x.json());
  applySessionPayload(r);
  startNewThread(true);
  setStatus(T('status_reset_cont'));
});
$('#toggle-ask').onclick = () => document.body.classList.contains('ask-open') ? closeAsk() : openAsk(false);
$('#close-ask').onclick = closeAsk;
$('#ask-send').onclick = sendAsk;
$('#ask-input').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendAsk(); } });
$('#hist-all').onchange = renderHistoryList;

(async function init() {
  S.manifest = await api.manifest();
  if (window.Atlas?.setLocale) window.Atlas.setLocale(S.manifest.lang || 'zh', S.manifest.ui || null);
  applyStaticDomLabels();
  document.title = S.manifest.title || T('site_default_title');
  $('#brand-main').textContent = S.manifest.brand_main || S.manifest.repo_name || 'Code';
  $('#brand-sub').textContent = S.manifest.brand_sub || 'Atlas';
  const mp = $('#mode-pill');
  if (mp) {
    mp.hidden = false;
    mp.textContent = S.manifest.mode === 'sliced' ? T('mode_sliced') : T('mode_full');
  }
  S.siteKey = 'ca_' + (S.manifest.repo_name || 'site').replace(/\W+/g, '_');
  S.allowed = new Set((S.manifest.chapters || []).flatMap(c => c.files.map(f => f.path)));
  try { visited = new Set(JSON.parse(localStorage.getItem(S.siteKey + '_visited') || '[]')); } catch {}
  renderSliceSelector();
  if (!BUNDLE) {
    try { const s = await fetch('/api/session').then(r => r.json()); applySessionPayload(s); } catch { updateSessionUI(); }
    refreshModels(false);
  } else {
    updateSessionUI();
  }
  window.addEventListener('hashchange', route);
  await route();
  renderThread(); renderContext();
})();
