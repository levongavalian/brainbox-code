// Small helpers shared by the renderer modules.

export const SEP = /[\\/]/;
export const basename = (p) => p.split(SEP).filter(Boolean).pop() || p;
export const dirname = (p) => { const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')); return i <= 0 ? p.slice(0, i + 1) : p.slice(0, i); };
export const sepOf = (p) => (p.includes('\\') && !p.includes('/') ? '\\' : '/');
export const join = (a, b) => (a.endsWith('/') || a.endsWith('\\') ? a + b : a + sepOf(a) + b);
export const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; };
export const relative = (root, p) => (root && p.startsWith(root) ? p.slice(root.length).replace(/^[\\/]/, '') : p);

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

export const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Fuzzy matcher: every query char must appear in order. Rewards matches at the
// start, after separators and camelCase humps, and runs of consecutive chars.
export function fuzzy(query, text) {
  if (!query) return { score: 0, idx: [] };
  const q = query.toLowerCase().replace(/\s+/g, '');
  const t = text.toLowerCase();
  let qi = 0, score = 0, prev = -2;
  const idx = [];
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] !== q[qi]) continue;
    let s = 1;
    const before = text[i - 1];
    if (i === 0) s += 8;
    else if ('/\\_-. '.includes(before)) s += 6;
    else if (text[i] !== t[i] && before === before.toLowerCase()) s += 5;
    if (prev === i - 1) s += 4;
    score += s; prev = i; idx.push(i); qi++;
  }
  if (qi < q.length) return null;
  score -= text.length * 0.02;
  return { score, idx };
}

export function highlight(text, idx) {
  if (!idx || !idx.length) return escapeHtml(text);
  const set = new Set(idx);
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = escapeHtml(text[i]);
    out += set.has(i) ? `<b>${c}</b>` : c;
  }
  return out;
}

export const isMac = new URLSearchParams(location.search).get('platform') === 'darwin';
export const platform = new URLSearchParams(location.search).get('platform') || 'linux';

// Pretty keyboard hint for the current platform.
export function keyHint(k) {
  if (!k) return '';
  return k.split(' ').map((chord) => chord.split('+').map((p) => {
    const m = { Mod: isMac ? '⌘' : 'Ctrl', Cmd: '⌘', Ctrl: isMac ? '⌃' : 'Ctrl', Shift: isMac ? '⇧' : 'Shift', Alt: isMac ? '⌥' : 'Alt', Up: '↑', Down: '↓', Enter: '↵' }[p];
    return m || p;
  }).join(isMac ? '' : '+')).join(' ');
}

// Line icons on a 16px grid, 1.5px stroke, round caps. Drawn for Brainbox Code.
const I = (d, extra = '') => `<svg class="icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const icons = {
  files: I('<path d="M9 1.75H4.25a1.5 1.5 0 0 0-1.5 1.5v9.5a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5V6"/><path d="M9 1.75 13.25 6H10a1 1 0 0 1-1-1z"/>'),
  search: I('<circle cx="7" cy="7" r="4.25"/><path d="m10.25 10.25 3.5 3.5"/>'),
  folder: I('<path d="M1.75 4.25a1.5 1.5 0 0 1 1.5-1.5h2.6l1.5 1.75h5.4a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H3.25a1.5 1.5 0 0 1-1.5-1.5z"/>'),
  folderOpen: I('<path d="M1.75 12V4.25a1.5 1.5 0 0 1 1.5-1.5h2.6l1.5 1.75h4.4a1.5 1.5 0 0 1 1.5 1.5v.75"/><path d="M1.75 12.25 3.6 7.6a1.2 1.2 0 0 1 1.1-.75h9.1a.8.8 0 0 1 .74 1.1l-1.7 4.3a1.2 1.2 0 0 1-1.1.75z"/>'),
  chevron: I('<path d="m6 4 4 4-4 4"/>'),
  close: I('<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>'),
  plus: I('<path d="M8 3.25v9.5M3.25 8h9.5"/>'),
  newFolder: I('<path d="M1.75 4.25a1.5 1.5 0 0 1 1.5-1.5h2.6l1.5 1.75h5.4a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H3.25a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M8 7v4M6 9h4"/>'),
  newFile: I('<path d="M9 1.75H4.25a1.5 1.5 0 0 0-1.5 1.5v9.5a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5V6L9 1.75z"/><path d="M8 7.5v4M6 9.5h4"/>'),
  collapse: I('<path d="m5 6 3-3 3 3M5 10l3 3 3-3"/>'),
  refresh: I('<path d="M13.25 8a5.25 5.25 0 1 1-1.6-3.77"/><path d="M13.25 2.5v3h-3"/>'),
  gear: I('<path d="M2.25 4.5h6.5M11.75 4.5h2M2.25 11.5h2M7.25 11.5h6.5"/><circle cx="10.25" cy="4.5" r="1.5"/><circle cx="5.75" cy="11.5" r="1.5"/>'),
  sun: I('<circle cx="8" cy="8" r="2.75"/><path d="M8 1.5v1.25M8 13.25v1.25M2.97 2.97l.88.88M12.15 12.15l.88.88M1.5 8h1.25M13.25 8h1.25M2.97 13.03l.88-.88M12.15 3.85l.88-.88"/>'),
  moon: I('<path d="M13.5 9.6A5.75 5.75 0 1 1 6.4 2.5a4.5 4.5 0 0 0 7.1 7.1z"/>'),
  command: I('<path d="M6 6V4.25A1.75 1.75 0 1 0 4.25 6H6zm0 0h4M6 6v4m4-4V4.25A1.75 1.75 0 1 1 11.75 6H10zm0 0v4m0 0h1.75A1.75 1.75 0 1 1 10 11.75V10zm0 0H6m0 0v1.75A1.75 1.75 0 1 1 4.25 10H6z"/>'),
  hash: I('<path d="M3 6h10.5M2.5 10H13M6.5 2.5l-1.5 11M11 2.5l-1.5 11"/>'),
  symbol: I('<path d="M5.25 2.75c-1.5 0-1.75.75-1.75 2v1.5c0 .9-.6 1.75-1.5 1.75.9 0 1.5.85 1.5 1.75v1.5c0 1.25.25 2 1.75 2M10.75 2.75c1.5 0 1.75.75 1.75 2v1.5c0 .9.6 1.75 1.5 1.75-.9 0-1.5.85-1.5 1.75v1.5c0 1.25-.25 2-1.75 2"/>'),
  wrap: I('<path d="M2.25 4h11.5M2.25 8h9.5a2 2 0 0 1 0 4H8.5M2.25 12H5"/><path d="m10 10.5-1.5 1.5 1.5 1.5"/>'),
  map: I('<rect x="2.75" y="2" width="10.5" height="12" rx="1.5"/><path d="M5.5 5h5M5.5 7.5h3.5M5.5 10h4.5"/>'),
  sidebar: I('<rect x="1.75" y="2.5" width="12.5" height="11" rx="1.5"/><path d="M6 2.5v11"/>'),
  focus: I('<path d="M2 5.5V3.5A1.5 1.5 0 0 1 3.5 2h2M10.5 2h2A1.5 1.5 0 0 1 14 3.5v2M14 10.5v2a1.5 1.5 0 0 1-1.5 1.5h-2M5.5 14h-2A1.5 1.5 0 0 1 2 12.5v-2"/>'),
  regex: I('<path d="M10.5 2.5v6M8 4l5 3M13 4 8 7"/><rect x="2.5" y="10" width="3.5" height="3.5" rx=".5"/>'),
  caseSens: I('<path d="m1.75 12 2.75-8 2.75 8M2.75 9.25h3.5"/><path d="M13.5 8.5v3.5M13.5 10.25a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 0 1 3.5 0z"/>'),
  word: I('<path d="M1.75 11.5v1.75h12.5V11.5"/><path d="m3.5 4 1.25 5.5L6.5 5l1.5 4.5L9.5 4"/>'),
  trash: I('<path d="M2.75 4.25h10.5M6.25 4.25V2.75h3.5v1.5M4 4.25l.6 8.5a1.5 1.5 0 0 0 1.5 1.4h3.8a1.5 1.5 0 0 0 1.5-1.4l.6-8.5"/>'),
  dot: `<svg class="icon" viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="3.5" fill="currentColor"/></svg>`,
  branch: I('<circle cx="4.5" cy="3.75" r="1.5"/><circle cx="4.5" cy="12.25" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5.25v5.5M11.5 7c0 2.5-3 2.5-6.2 4.2"/>')
};

// File type glyphs: a short label in a colour family, no third-party icon art.
const FILE_KINDS = {
  js: ['JS', 'string'], mjs: ['JS', 'string'], cjs: ['JS', 'string'], jsx: ['JSX', 'type'],
  ts: ['TS', 'type'], tsx: ['TSX', 'type'], json: ['{}', 'number'], md: ['MD', 'muted'], markdown: ['MD', 'muted'],
  py: ['PY', 'type'], rs: ['RS', 'keyword'], go: ['GO', 'type'], java: ['JV', 'keyword'], kt: ['KT', 'number'],
  c: ['C', 'type'], h: ['H', 'number'], cpp: ['C++', 'type'], cc: ['C++', 'type'], hpp: ['H++', 'number'],
  cs: ['C#', 'number'], php: ['PHP', 'number'], rb: ['RB', 'keyword'], swift: ['SW', 'keyword'],
  html: ['<>', 'keyword'], htm: ['<>', 'keyword'], vue: ['VUE', 'function'], svelte: ['SV', 'keyword'],
  css: ['#', 'type'], scss: ['#', 'number'], less: ['#', 'type'], xml: ['<>', 'muted'], svg: ['SVG', 'string'],
  yml: ['YML', 'number'], yaml: ['YML', 'number'], toml: ['TML', 'muted'], ini: ['INI', 'muted'],
  sh: ['$', 'function'], bash: ['$', 'function'], zsh: ['$', 'function'], ps1: ['PS', 'type'],
  sql: ['SQL', 'string'], txt: ['TXT', 'muted'], lock: ['LCK', 'muted'], env: ['ENV', 'string'],
  png: ['IMG', 'number'], jpg: ['IMG', 'number'], jpeg: ['IMG', 'number'], gif: ['IMG', 'number'], webp: ['IMG', 'number'],
  lua: ['LUA', 'type'], dockerfile: ['DKR', 'type'], makefile: ['MK', 'muted'], r: ['R', 'type'], dart: ['DRT', 'type']
};
export function fileBadge(name) {
  const lower = name.toLowerCase();
  const key = lower === 'dockerfile' ? 'dockerfile' : lower === 'makefile' ? 'makefile' : lower.startsWith('.env') ? 'env' : extname(name);
  const [label, tone] = FILE_KINDS[key] || ['', 'muted'];
  if (!label) return `<span class="fbadge fbadge--blank">${icons.files}</span>`;
  return `<span class="fbadge fbadge--${tone}" data-len="${label.length}">${escapeHtml(label)}</span>`;
}
