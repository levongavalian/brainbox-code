// Brainbox Code: renderer entry. Owns tabs, commands, layout and session.
import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { LanguageDescription } from '@codemirror/language';
import { openSearchPanel, findNext, findPrevious, selectNextOccurrence, selectMatches } from '@codemirror/search';
import { undo, redo, toggleComment, copyLineDown, deleteLine, moveLineUp, moveLineDown, selectLine, addCursorAbove, addCursorBelow, selectParentSyntax, indentMore, indentLess } from '@codemirror/commands';
import { foldAll, unfoldAll } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { baseExtensions, comp, tabConfig, splitSelectionIntoLines, sortLines, reverseLines, uniqueLines, upperCase, lowerCase, titleCase, joinLines, openReplace, trimTrailing } from './editor.js';
import { Minimap } from './minimap.js';
import { Palette } from './palette.js';
import { Sidebar } from './sidebar.js';
import { el, icons, basename, dirname, relative, extname, debounce, keyHint, isMac, platform, escapeHtml, fileBadge } from './util.js';

const $ = (s) => document.querySelector(s);
import markSvg from '../assets/mark.svg';
const LOGO = markSvg.replace(/<\?xml[^>]*>/, '').replace('<svg ', '<svg class="logo" aria-hidden="true" ');

class App {
  constructor() {
    this.tabs = [];
    this.active = null;
    this.closed = [];
    this.untitledCount = 0;
    this.root = null;
    this.fileIndex = null;
    this.settings = {};
    this.commandsList = [];
    this.langCache = new Map();
  }

  async init() {
    document.body.dataset.platform = platform;
    const { settings, path } = await window.bb.settings.load();
    this.settings = settings;
    this.settingsPath = path;
    this.buildLayout();
    this.applyAppearance();
    this.registerCommands();

    this.view = new EditorView({
      parent: this.editorHost,
      state: EditorState.create({ doc: '', extensions: this.extensions() })
    });
    this.minimap = new Minimap(this.minimapHost);
    this.minimap.attach(this.view);
    this.sidebar = new Sidebar(this.sidebarFiles, this);
    this.palette = new Palette(document.body, {
      commands: () => this.commandItems(),
      files: () => this.fileItems(),
      symbols: () => this.symbolItems(),
      lineCount: () => this.view.state.doc.lines,
      gotoLine: (n, c) => this.gotoLine(n, c),
      hasFolder: () => !!this.root,
      focusEditor: () => this.activeTab() && this.view.focus()
    });

    this.showSidebarView('files');
    this.bindIpc();
    this.bindKeys();
    this.bindDrop();

    const fresh = new URLSearchParams(location.search).get('fresh') === '1';
    const session = !fresh && this.settings.restoreSession ? await window.bb.session.load() : null;
    if (session) await this.restore(session);
    const pending = await window.bb.app.pendingOpen();
    if (pending.length) await this.openPaths(pending);
    this.refresh();
    this.saveSession = debounce(() => this.persistSession(), 800);
    requestAnimationFrame(() => document.body.classList.add('ready'));
  }

  // ---------- Layout ----------
  buildLayout() {
    const app = $('#app');
    this.searchPill = el('button', { class: 'tb-search', onClick: () => this.palette.open('') },
      el('span', { class: 'tb-search-ico', html: icons.search }),
      el('span', { class: 'tb-search-label' }, 'Search files and commands'),
      el('span', { class: 'tb-search-key' }, keyHint('Mod+P')));
    this.themeBtn = el('button', { class: 'tb-btn', title: 'Toggle light and dark theme', onClick: () => this.run('view.theme') });
    this.titlebar = el('header', { class: 'titlebar' },
      el('div', { class: 'tb-left' },
        el('div', { class: 'tb-traffic' }),
        el('button', { class: 'tb-btn', title: `Toggle sidebar (${keyHint('Mod+B')})`, html: icons.sidebar, onClick: () => this.run('view.sidebar') }),
        el('div', { class: 'tb-brand', html: `${LOGO}<span>Brainbox</span>` })),
      el('div', { class: 'tb-center' }, this.searchPill),
      el('div', { class: 'tb-right' }, this.themeBtn,
        el('button', { class: 'tb-btn', title: 'Settings', html: icons.gear, onClick: () => this.run('settings.open') }),
        el('div', { class: 'tb-wco' })));

    // Sidebar with two views: files and folder search.
    this.sidebarFiles = el('div', { class: 'sb-view sb-view--files' });
    this.sidebarSearch = el('div', { class: 'sb-view sb-view--search', hidden: true });
    const seg = (id, icon, title) => el('button', { class: 'sb-seg', 'data-view': id, title, html: icon, onClick: () => this.showSidebarView(id) });
    this.sidebarEl = el('aside', { class: 'sidebar' },
      el('div', { class: 'sb-tabs' }, seg('files', icons.files, 'Files'), seg('search', icons.search, `Find in folder (${keyHint('Mod+Shift+F')})`)),
      this.sidebarFiles, this.sidebarSearch);
    this.resizer = el('div', { class: 'sb-resizer', title: 'Drag to resize' });

    this.tabbar = el('div', { class: 'tabbar', role: 'tablist' });
    this.editorHost = el('div', { class: 'editor-host' });
    this.minimapHost = el('div', { class: 'minimap' });
    this.welcome = el('div', { class: 'welcome' });
    this.binaryNote = el('div', { class: 'binary-note', hidden: true });
    this.editorWrap = el('div', { class: 'editor-wrap' }, this.editorHost, this.minimapHost, this.binaryNote, this.welcome);
    this.main = el('main', { class: 'workbench' }, this.tabbar, this.editorWrap);

    this.status = el('footer', { class: 'statusbar' });
    this.toasts = el('div', { class: 'toasts', 'aria-live': 'polite' });
    app.append(this.titlebar, el('div', { class: 'body' }, this.sidebarEl, this.resizer, this.main), this.status, this.toasts);

    this.buildSearchView();
    this.buildWelcome();
    this.bindResizer();
    this.tabbar.addEventListener('mousedown', (e) => this.onTabMouse(e));
    this.tabbar.addEventListener('dblclick', (e) => { if (e.target === this.tabbar) this.run('file.new'); });
    this.tabbar.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.tabbar.scrollLeft += e.deltaY; }, { passive: true });
    this.status.addEventListener('click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) this.run(b.dataset.cmd); });
  }

  buildWelcome() {
    const rows = [
      ['Go to file', 'Mod+P'], ['Command palette', 'Mod+Shift+P'], ['Open folder', 'Mod+Shift+O'],
      ['Add next occurrence', 'Mod+D'], ['Find in folder', 'Mod+Shift+F'], ['Toggle sidebar', 'Mod+B']
    ];
    this.welcome.innerHTML = `
      <div class="wl-inner">
        <div class="wl-mark">${LOGO}</div>
        <h1 class="wl-title">Brainbox Code</h1>
        <p class="wl-sub">Your thinking, in code.</p>
        <div class="wl-actions">
          <button class="btn btn--primary" data-cmd="folder.open">Open folder</button>
          <button class="btn" data-cmd="file.open">Open file</button>
          <button class="btn btn--ghost" data-cmd="file.new">New file</button>
        </div>
        <dl class="wl-keys">${rows.map(([l, k]) => `<div><dt>${l}</dt><dd>${keyHint(k).split(' ').map((x) => `<kbd>${escapeHtml(x)}</kbd>`).join('')}</dd></div>`).join('')}</dl>
        <div class="wl-recent"></div>
      </div>`;
    this.welcome.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cmd]');
      if (b) this.run(b.dataset.cmd);
      const r = e.target.closest('[data-recent]');
      if (r) this.openFolder(r.dataset.recent);
    });
  }

  buildSearchView() {
    const input = el('input', { class: 'fs-input', placeholder: 'Find in folder', spellcheck: 'false' });
    const opt = (k, title, icon) => el('button', { class: 'fp-toggle', title, 'aria-pressed': 'false', 'data-k': k, html: icon });
    const tCase = opt('caseSensitive', 'Match case', icons.caseSens);
    const tWord = opt('wholeWord', 'Whole word', icons.word);
    const tRegex = opt('regex', 'Regular expression', icons.regex);
    const summary = el('div', { class: 'fs-summary' });
    const results = el('div', { class: 'fs-results' });
    for (const b of [tCase, tWord, tRegex]) b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); go(); });
    let seq = 0;
    const go = async () => {
      const q = input.value;
      const my = ++seq;
      if (!q || !this.root) { results.innerHTML = ''; summary.textContent = this.root ? '' : 'Open a folder to search across files.'; return; }
      summary.textContent = 'Searching…';
      const res = await window.bb.fs.search(this.searchScope || this.root, q, {
        regex: tRegex.getAttribute('aria-pressed') === 'true',
        caseSensitive: tCase.getAttribute('aria-pressed') === 'true',
        wholeWord: tWord.getAttribute('aria-pressed') === 'true',
        ignored: this.settings.ignoredFolders
      });
      if (my !== seq) return;
      if (res.error) { summary.textContent = res.error; results.innerHTML = ''; return; }
      summary.textContent = res.total ? `${res.total}${res.truncated ? '+' : ''} results in ${res.results.length} files` : 'No results';
      results.innerHTML = res.results.map((f) => `
        <div class="fs-file" data-path="${escapeHtml(f.path)}">
          <div class="fs-fhead">${fileBadge(basename(f.path))}<span class="fs-fname">${escapeHtml(basename(f.path))}</span><span class="fs-fdir">${escapeHtml(relative(this.root, dirname(f.path)))}</span><span class="fs-count">${f.matches.length}</span></div>
          ${f.matches.slice(0, 200).map((m) => {
            const s = m.col - m.offset;
            const text = m.text;
            const lead = Math.max(0, s - 30);
            return `<div class="fs-match" data-line="${m.line}" data-col="${m.col}" data-len="${m.len}"><span class="fs-ln">${m.line}</span><span class="fs-text">${lead ? '…' : ''}${escapeHtml(text.slice(lead, s).trimStart())}<mark>${escapeHtml(text.slice(s, s + m.len))}</mark>${escapeHtml(text.slice(s + m.len, s + m.len + 120))}</span></div>`;
          }).join('')}
        </div>`).join('');
    };
    const debounced = debounce(go, 220);
    input.addEventListener('input', debounced);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') this.view.focus(); });
    results.addEventListener('click', async (e) => {
      const m = e.target.closest('.fs-match');
      const f = e.target.closest('.fs-file');
      if (!f) return;
      if (!m) { f.classList.toggle('collapsed'); return; }
      for (const x of results.querySelectorAll('.fs-match.active')) x.classList.remove('active');
      m.classList.add('active');
      await this.openFile(f.dataset.path, { preview: true });
      const line = this.view.state.doc.line(Math.min(+m.dataset.line, this.view.state.doc.lines));
      const from = line.from + Math.min(+m.dataset.col, line.length);
      this.view.dispatch({ selection: EditorSelection.range(from, Math.min(from + +m.dataset.len, line.to)), effects: EditorView.scrollIntoView(from, { y: 'center' }) });
    });
    this.scopeChip = el('button', { class: 'fs-scope', hidden: true, title: 'Search the whole folder', onClick: () => { this.searchScope = null; this.scopeChip.hidden = true; go(); } });
    this.sidebarSearch.append(
      el('div', { class: 'sb-head' }, el('span', {}, 'Find in folder')),
      el('div', { class: 'fs-box' }, el('div', { class: 'fp-field' }, input, el('div', { class: 'fp-toggles' }, tCase, tWord, tRegex)), this.scopeChip, summary),
      results);
    this.searchInput = input;
    this.runFolderSearch = go;
  }

  showSidebarView(id) {
    this.sidebarFiles.hidden = id !== 'files';
    this.sidebarSearch.hidden = id !== 'search';
    for (const b of this.sidebarEl.querySelectorAll('.sb-seg')) b.classList.toggle('active', b.dataset.view === id);
    document.body.classList.remove('no-sidebar');
    if (id === 'search') { this.searchInput.focus(); this.searchInput.select(); }
  }

  findInFolder(scope) {
    this.searchScope = scope && scope !== this.root ? scope : null;
    this.scopeChip.hidden = !this.searchScope;
    if (this.searchScope) this.scopeChip.textContent = `In ${relative(this.root, this.searchScope)}  ×`;
    this.showSidebarView('search');
    const sel = this.view.state.selection.main;
    if (this.activeTab() && !sel.empty && sel.to - sel.from < 120) {
      const t = this.view.state.sliceDoc(sel.from, sel.to);
      if (!t.includes('\n')) { this.searchInput.value = t; this.runFolderSearch(); }
    }
  }

  bindResizer() {
    let startX, startW;
    const move = (e) => {
      const w = Math.max(180, Math.min(560, startW + e.clientX - startX));
      document.documentElement.style.setProperty('--sidebar-w', w + 'px');
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.classList.remove('resizing');
      this.saveSession?.();
    };
    this.resizer.addEventListener('mousedown', (e) => {
      startX = e.clientX; startW = this.sidebarEl.getBoundingClientRect().width;
      document.body.classList.add('resizing');
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
    this.resizer.addEventListener('dblclick', () => document.documentElement.style.setProperty('--sidebar-w', '260px'));
  }

  // ---------- Appearance ----------
  isDark() {
    const t = this.settings.theme;
    return t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  }

  applyAppearance() {
    const s = this.settings;
    const root = document.documentElement;
    const dark = this.isDark();
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.setProperty('--code-size', s.fontSize + 'px');
    root.style.setProperty('--code-lh', String(s.lineHeight));
    root.style.setProperty('--code-ligatures', s.ligatures ? 'normal' : 'none');
    root.style.setProperty('--code-features', s.ligatures ? '"calt" 1, "liga" 1' : '"calt" 0, "liga" 0');
    document.body.classList.toggle('no-minimap', !s.minimap);
    if (this.themeBtn) this.themeBtn.innerHTML = dark ? icons.sun : icons.moon;
    window.bb.win.setOverlay(dark);
    this.minimap?.refreshColors();
    if (this.view) this.view.requestMeasure();
  }

  reconfigureAll() {
    const s = this.settings;
    const effects = [
      comp.tabSize.reconfigure(tabConfig(s)),
      comp.wrap.reconfigure(s.wordWrap ? EditorView.lineWrapping : [])
    ];
    // Gutter, active-line and bracket settings need the full extension set rebuilt.
    for (const t of this.tabs) {
      if (t === this.activeTab()) continue;
      if (t.state) t.state = t.state.update({ effects }).state;
    }
    if (this.activeTab()) this.view.dispatch({ effects });
  }

  async updateSetting(key, value) {
    this.settings[key] = value;
    await window.bb.settings.save(this.settings);
    this.applyAppearance();
    if (['tabSize', 'insertSpaces', 'wordWrap'].includes(key)) this.reconfigureAll();
    this.refreshStatus();
  }

  async reloadSettings() {
    const { settings } = await window.bb.settings.load();
    const structural = ['lineNumbers', 'highlightActiveLine', 'autoCloseBrackets'].some((k) => settings[k] !== this.settings[k]);
    this.settings = settings;
    this.applyAppearance();
    this.reconfigureAll();
    if (structural) this.rebuildStates();
    this.toast('Settings applied');
    this.refresh();
  }

  rebuildStates() {
    for (const t of this.tabs) {
      if (!t.state) continue;
      const st = t === this.activeTab() ? this.view.state : t.state;
      t.state = EditorState.create({ doc: st.doc, selection: st.selection, extensions: this.extensions() });
      this.applyLanguageToTab(t);
    }
    const a = this.activeTab();
    if (a) this.view.setState(a.state);
  }

  extensions() {
    return baseExtensions({ settings: this.settings, isMac, onUpdate: (u) => this.onEditorUpdate(u) });
  }

  // ---------- Tabs ----------
  activeTab() { return this.tabs.find((t) => t.id === this.active) || null; }

  newTab(props) {
    const tab = { id: 't' + Math.random().toString(36).slice(2, 9), path: null, title: 'untitled', dirty: false, eol: 'LF', bom: false, langName: 'Plain text', preview: false, ...props };
    return tab;
  }

  async openFile(path, { preview = false, pin = false, background = false } = {}) {
    let tab = this.tabs.find((t) => t.path === path);
    if (tab) {
      if (pin) tab.preview = false;
      if (!background) this.activate(tab.id);
      return tab;
    }
    let data;
    try { data = await window.bb.fs.readFile(path); }
    catch (err) { this.toast(`Couldn't open ${basename(path)}`, 'danger'); return null; }
    tab = this.newTab({ path, title: basename(path), preview: preview && !pin, mtime: data.mtime });
    if (data.binary) {
      tab.binary = true;
      tab.state = null;
    } else {
      tab.eol = data.eol; tab.bom = data.bom;
      tab.state = EditorState.create({ doc: data.text, extensions: this.extensions() });
      tab.savedDoc = tab.state.doc;
      if (data.size > 8 * 1024 * 1024) this.toast('Large file: syntax highlighting is limited for speed');
    }
    // Replace the current preview tab, like a peek.
    const existingPreview = this.tabs.findIndex((t) => t.preview && !t.dirty);
    const activeIdx = this.tabs.findIndex((t) => t.id === this.active);
    if (tab.preview && existingPreview >= 0) {
      this.tabs.splice(existingPreview, 1, tab);
    } else {
      this.tabs.splice(activeIdx >= 0 ? activeIdx + 1 : this.tabs.length, 0, tab);
    }
    if (!tab.binary) await this.detectLanguage(tab);
    if (!background) this.activate(tab.id); else this.refresh();
    return tab;
  }

  async openPaths(paths) {
    for (const p of paths) {
      const st = await window.bb.fs.stat(p);
      if (!st) continue;
      if (st.isDir) await this.openFolder(p);
      else await this.openFile(p, { pin: true });
    }
  }

  newUntitled(text = '') {
    this.untitledCount++;
    const tab = this.newTab({ title: this.untitledCount === 1 ? 'untitled' : `untitled ${this.untitledCount}` });
    tab.state = EditorState.create({ doc: text, extensions: this.extensions() });
    tab.savedDoc = EditorState.create({ doc: '' }).doc;
    tab.dirty = text.length > 0;
    const i = this.tabs.findIndex((t) => t.id === this.active);
    this.tabs.splice(i >= 0 ? i + 1 : this.tabs.length, 0, tab);
    this.activate(tab.id);
    return tab;
  }

  stashActive() {
    const cur = this.activeTab();
    if (cur && cur.state && !cur.binary) {
      cur.state = this.view.state;
      cur.scrollTop = this.view.scrollDOM.scrollTop;
      cur.scrollLeft = this.view.scrollDOM.scrollLeft;
    }
  }

  activate(id) {
    if (id === this.active && this.activeTab()) { this.view.focus(); return; }
    this.stashActive();
    this.active = id;
    const tab = this.activeTab();
    if (tab && !tab.binary) {
      this.view.setState(tab.state);
      const st = tab.scrollTop || 0, sl = tab.scrollLeft || 0;
      requestAnimationFrame(() => { this.view.scrollDOM.scrollTop = st; this.view.scrollDOM.scrollLeft = sl; this.minimap.schedule(); });
      this.view.focus();
    }
    this.refresh();
    if (tab?.path) this.sidebar?.reveal(tab.path);
    this.saveSession?.();
  }

  async closeTab(id, { force = false } = {}) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    const tab = this.tabs[idx];
    if (tab.id === this.active) this.stashActive();
    if (tab.dirty && !force) {
      const r = await window.bb.dialog.confirmUnsaved([tab.title]);
      if (r === 'cancel') return false;
      if (r === 'save' && !(await this.save(tab))) return false;
    }
    if (tab.path) { this.closed.push(tab.path); if (this.closed.length > 30) this.closed.shift(); }
    this.tabs.splice(idx, 1);
    if (this.active === id) {
      const next = this.tabs[idx] || this.tabs[idx - 1];
      this.active = null;
      if (next) this.activate(next.id);
      else this.view.setState(EditorState.create({ doc: '', extensions: this.extensions() }));
    }
    this.refresh();
    this.saveSession?.();
    return true;
  }

  async closeOthers(id) { for (const t of this.tabs.filter((t) => t.id !== id)) if (!(await this.closeTab(t.id))) break; }
  async closeRight(id) { const i = this.tabs.findIndex((t) => t.id === id); for (const t of this.tabs.slice(i + 1)) if (!(await this.closeTab(t.id))) break; }
  async closeSaved() { for (const t of this.tabs.filter((t) => !t.dirty)) await this.closeTab(t.id); }

  cycleTab(d) {
    if (this.tabs.length < 2) return;
    const i = this.tabs.findIndex((t) => t.id === this.active);
    this.activate(this.tabs[(i + d + this.tabs.length) % this.tabs.length].id);
  }

  onTabMouse(e) {
    const tabEl = e.target.closest('.tab');
    if (!tabEl) return;
    const id = tabEl.dataset.id;
    if (e.button === 1) { e.preventDefault(); this.closeTab(id); return; }
    if (e.button === 2) { this.tabContext(id); return; }
    if (e.target.closest('.tab-close')) { e.preventDefault(); this.closeTab(id); return; }
    if (e.button === 0) {
      this.activate(id);
      this.startTabDrag(e, tabEl);
    }
  }

  tabContext(id) {
    const tab = this.tabs.find((t) => t.id === id);
    this.contextMenu([
      { label: 'Close', id: 'close' }, { label: 'Close others', id: 'others' }, { label: 'Close tabs to the right', id: 'right' }, { label: 'Close saved', id: 'saved' }, '-',
      { label: 'Copy path', id: 'copy', enabled: !!tab?.path }, { label: isMac ? 'Reveal in Finder' : 'Reveal in file manager', id: 'reveal', enabled: !!tab?.path }
    ], (a) => {
      if (a === 'close') this.closeTab(id);
      if (a === 'others') this.closeOthers(id);
      if (a === 'right') this.closeRight(id);
      if (a === 'saved') this.closeSaved();
      if (a === 'copy') navigator.clipboard.writeText(tab.path);
      if (a === 'reveal') window.bb.shell.reveal(tab.path);
    });
  }

  // Drag tabs sideways to reorder.
  startTabDrag(e, tabEl) {
    const startX = e.clientX;
    let dragging = false;
    const id = tabEl.dataset.id;
    const move = (ev) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 5) return;
      dragging = true;
      tabEl.classList.add('dragging');
      const over = document.elementFromPoint(ev.clientX, tabEl.getBoundingClientRect().top + 10)?.closest('.tab');
      if (!over || over === tabEl) return;
      const from = this.tabs.findIndex((t) => t.id === id);
      const to = this.tabs.findIndex((t) => t.id === over.dataset.id);
      const r = over.getBoundingClientRect();
      if ((to > from && ev.clientX > r.left + r.width / 2) || (to < from && ev.clientX < r.left + r.width / 2)) {
        const [t] = this.tabs.splice(from, 1);
        this.tabs.splice(to, 0, t);
        this.renderTabs();
      }
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      this.tabbar.querySelector('.tab.dragging')?.classList.remove('dragging');
      if (dragging) { this.sidebar.renderOpen(); this.saveSession?.(); }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  renderTabs() {
    this.tabbar.innerHTML = this.tabs.map((t) => {
      const cls = ['tab', t.id === this.active ? 'active' : '', t.dirty ? 'dirty' : '', t.preview ? 'preview' : ''].join(' ');
      const dup = t.path && this.tabs.some((o) => o !== t && o.title === t.title);
      const hint = dup ? `<span class="tab-hint">${escapeHtml(basename(dirname(t.path)))}</span>` : '';
      return `<div class="${cls}" role="tab" aria-selected="${t.id === this.active}" data-id="${t.id}" title="${escapeHtml(t.path || t.title)}">
        ${fileBadge(t.title)}<span class="tab-title">${escapeHtml(t.title)}</span>${hint}
        <span class="tab-end"><span class="tab-dot"></span><button class="tab-close" tabindex="-1" aria-label="Close">${icons.close}</button></span></div>`;
    }).join('');
    this.tabbar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  refresh() {
    const tab = this.activeTab();
    this.renderTabs();
    document.body.classList.toggle('empty', !tab);
    this.welcome.hidden = !!tab;
    this.binaryNote.hidden = !tab?.binary;
    if (tab?.binary) this.binaryNote.innerHTML = `<div><strong>${escapeHtml(tab.title)}</strong><p>This file is binary or uses an unsupported encoding, so it isn't shown here.</p><button class="btn" data-reveal>Show in file manager</button></div>`;
    this.binaryNote.querySelector('[data-reveal]')?.addEventListener('click', () => window.bb.shell.reveal(tab.path));
    this.editorHost.style.visibility = tab && !tab.binary ? 'visible' : 'hidden';
    this.minimapHost.style.visibility = tab && !tab.binary ? 'visible' : 'hidden';
    this.refreshStatus();
    this.sidebar?.render();
    this.updateTitle();
    if (!tab) this.renderRecent();
  }

  async renderRecent() {
    const s = (await window.bb.session.load()) || {};
    const recent = (s.recentFolders || []).filter((f) => f !== this.root).slice(0, 5);
    const box = this.welcome.querySelector('.wl-recent');
    if (!box) return;
    box.innerHTML = recent.length ? `<h2>Recent</h2>${recent.map((f) => `<button class="wl-recent-row" data-recent="${escapeHtml(f)}">${icons.folder}<span>${escapeHtml(basename(f))}</span><span class="wl-recent-path">${escapeHtml(dirname(f))}</span></button>`).join('')}` : '';
  }

  updateTitle() {
    const t = this.activeTab();
    const folder = this.root ? basename(this.root) : '';
    const title = [t ? t.title + (t.dirty ? ' •' : '') : null, folder, 'Brainbox Code'].filter(Boolean).join(' — ');
    document.title = title;
    window.bb.win.setTitle(title);
    window.bb.win.setEdited(this.tabs.some((x) => x.dirty));
  }

  refreshStatus() {
    const t = this.activeTab();
    const s = this.settings;
    const left = [];
    const right = [];
    if (this.root) left.push(`<button class="sb-item" data-cmd="view.sidebar" title="Toggle sidebar">${icons.folder}<span>${escapeHtml(basename(this.root))}</span></button>`);
    if (t && !t.binary) {
      const st = this.view.state;
      const sel = st.selection;
      const head = sel.main.head;
      const line = st.doc.lineAt(head);
      const col = countCol(line.text, head - line.from, st.tabSize) + 1;
      left.push(`<button class="sb-item" data-cmd="palette.line" title="Go to line">Ln ${line.number}, Col ${col}</button>`);
      if (sel.ranges.length > 1) left.push(`<span class="sb-item sb-item--brand">${sel.ranges.length} cursors</span>`);
      else if (!sel.main.empty) {
        const n = sel.main.to - sel.main.from;
        const lines = st.doc.lineAt(sel.main.to).number - st.doc.lineAt(sel.main.from).number + 1;
        left.push(`<span class="sb-item">${n} selected${lines > 1 ? ` · ${lines} lines` : ''}</span>`);
      }
      right.push(`<button class="sb-item" data-cmd="indent.pick" title="Indentation">${s.insertSpaces ? 'Spaces' : 'Tab size'}: ${s.tabSize}</button>`);
      right.push(`<span class="sb-item sb-item--meta">UTF-8${t.bom ? ' BOM' : ''}</span>`);
      right.push(`<button class="sb-item sb-item--meta" data-cmd="eol.toggle" title="Line endings">${t.eol}</button>`);
      right.push(`<button class="sb-item" data-cmd="lang.pick" title="Set syntax">${escapeHtml(t.langName)}</button>`);
    }
    right.push(`<button class="sb-item sb-item--icon" data-cmd="view.wrap" title="Word wrap ${s.wordWrap ? 'on' : 'off'}" aria-pressed="${s.wordWrap}">${icons.wrap}</button>`);
    right.push(`<button class="sb-item sb-item--icon" data-cmd="view.minimap" title="Minimap ${s.minimap ? 'on' : 'off'}" aria-pressed="${s.minimap}">${icons.map}</button>`);
    this.status.innerHTML = `<div class="st-left">${left.join('')}</div><div class="st-right">${right.join('')}</div>`;
  }

  onEditorUpdate(u) {
    const tab = this.activeTab();
    if (!tab || tab.binary) return;
    if (u.docChanged) {
      const dirty = !u.state.doc.eq(tab.savedDoc);
      if (tab.preview) tab.preview = false;
      if (dirty !== tab.dirty) {
        tab.dirty = dirty;
        this.renderTabs();
        this.sidebar.render();
        this.updateTitle();
      }
      this.fileSymbolsCache = null;
      this.saveSession?.();
    }
    if (u.docChanged || u.viewportChanged || u.geometryChanged) this.minimap.schedule();
    if (u.docChanged || u.selectionSet) this.refreshStatusSoon();
  }

  refreshStatusSoon = debounce(() => this.refreshStatus(), 30);

  // ---------- Languages ----------
  async loadLanguage(desc) {
    if (!desc) return [];
    if (!this.langCache.has(desc.name)) this.langCache.set(desc.name, desc.load());
    try { return await this.langCache.get(desc.name); } catch { return []; }
  }

  async detectLanguage(tab) {
    let desc = tab.path ? LanguageDescription.matchFilename(languages, basename(tab.path)) : null;
    if (!desc && tab.state) {
      const first = tab.state.doc.line(1).text;
      if (/^#!.*\b(bash|sh|zsh)\b/.test(first)) desc = languages.find((l) => l.name === 'Shell');
      else if (/^#!.*\bpython/.test(first)) desc = languages.find((l) => l.name === 'Python');
      else if (/^#!.*\bnode/.test(first)) desc = languages.find((l) => l.name === 'JavaScript');
    }
    await this.setLanguage(tab, desc);
  }

  async setLanguage(tab, desc) {
    tab.langDesc = desc || null;
    tab.langName = desc ? desc.name : 'Plain text';
    const support = await this.loadLanguage(desc);
    tab.langSupport = support;
    this.applyLanguageToTab(tab);
    this.refreshStatus();
  }

  applyLanguageToTab(tab) {
    const effect = comp.language.reconfigure(tab.langSupport || []);
    if (tab === this.activeTab()) this.view.dispatch({ effects: effect });
    else if (tab.state) tab.state = tab.state.update({ effects: effect }).state;
    this.minimap?.schedule();
  }

  // ---------- Saving ----------
  async save(tab = this.activeTab(), { as = false } = {}) {
    if (!tab || tab.binary) return false;
    if (tab === this.activeTab()) tab.state = this.view.state;
    let path = tab.path;
    if (!path || as) {
      path = await window.bb.dialog.saveAs(tab.path || (this.root ? this.root + '/' + tab.title : tab.title));
      if (!path) return false;
    }
    // Optional whitespace clean-ups on save.
    if (tab === this.activeTab()) {
      const changes = [];
      if (this.settings.trimTrailingWhitespaceOnSave) changes.push(...trimTrailing(this.view.state));
      if (this.settings.ensureNewlineAtEOF && this.view.state.doc.length && !this.view.state.doc.sliceString(this.view.state.doc.length - 1).endsWith('\n')) changes.push({ from: this.view.state.doc.length, insert: '\n' });
      if (changes.length) this.view.dispatch({ changes });
      tab.state = this.view.state;
    }
    try {
      const r = await window.bb.fs.writeFile(path, tab.state.doc.toString(), { eol: tab.eol, bom: tab.bom });
      tab.mtime = r.mtime;
    } catch (err) {
      this.toast(`Couldn't save ${basename(path)}: ${String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'danger');
      return false;
    }
    const renamed = path !== tab.path;
    tab.path = path; tab.title = basename(path);
    tab.savedDoc = tab.state.doc; tab.dirty = false; tab.preview = false;
    if (renamed) await this.detectLanguage(tab);
    if (path === this.settingsPath) await this.reloadSettings();
    this.refresh();
    if (this.root && path.startsWith(this.root)) { this.sidebar.reload(); this.fileIndex = null; }
    this.saveSession?.();
    return true;
  }

  async saveAll() { for (const t of this.tabs.filter((t) => t.dirty)) if (!(await this.save(t))) return false; return true; }

  onRenamed(from, to) {
    for (const t of this.tabs) {
      if (t.path === from || (t.path && t.path.startsWith(from + '/')) || (t.path && t.path.startsWith(from + '\\'))) {
        t.path = to + t.path.slice(from.length);
        t.title = basename(t.path);
      }
    }
    this.fileIndex = null;
    this.refresh();
  }

  // ---------- Folder ----------
  async openFolder(dir) {
    if (!dir) return;
    this.root = dir;
    this.fileIndex = null;
    await this.sidebar.setRoot(dir);
    window.bb.fs.watch(dir);
    document.body.classList.remove('no-sidebar');
    this.showSidebarView('files');
    const s = (await window.bb.session.load()) || {};
    this.recentFolders = [dir, ...(s.recentFolders || []).filter((f) => f !== dir)].slice(0, 10);
    this.refresh();
    this.saveSession?.();
    this.indexFiles();
  }

  async indexFiles() {
    if (!this.root) return;
    const root = this.root;
    this.fileIndex = Object.assign([], { loading: true });
    const files = await window.bb.fs.listFiles(root, this.settings.ignoredFolders);
    if (root !== this.root) return;
    this.fileIndex = files;
    if (this.palette.isOpen && this.palette.mode() === 'files') this.palette.refresh();
  }

  // ---------- Palette sources ----------
  fileItems() {
    const open = this.tabs.filter((t) => t.path);
    const openSet = new Set(open.map((t) => t.path));
    const items = [];
    // Recently used open files first.
    for (const t of open) items.push({ label: t.title, detail: this.root ? relative(this.root, dirname(t.path)) || '.' : dirname(t.path), search: this.root ? relative(this.root, t.path) : t.path, badge: t.title, tag: 'open', boost: 3, run: () => this.openFile(t.path) });
    for (const t of this.tabs.filter((t) => !t.path)) items.push({ label: t.title, detail: 'unsaved', badge: t.title, tag: 'open', run: () => this.activate(t.id) });
    if (this.root) {
      if (!this.fileIndex) this.indexFiles();
      for (const p of this.fileIndex || []) {
        if (openSet.has(p)) continue;
        const rel = relative(this.root, p);
        items.push({ label: basename(p), detail: relative(this.root, dirname(p)) || '', search: rel, badge: basename(p), run: () => this.openFile(p, { pin: true }), preview: null });
      }
      if (this.fileIndex?.loading) items.loading = true;
    }
    return items;
  }

  symbolItems() {
    const tab = this.activeTab();
    if (!tab || tab.binary) return [];
    const doc = this.view.state.doc;
    const lang = tab.langName;
    const out = [];
    const patterns = symbolPatterns(lang);
    const max = Math.min(doc.lines, 50000);
    for (let n = 1; n <= max; n++) {
      const text = doc.line(n).text;
      if (text.length > 500) continue;
      for (const [re, kind] of patterns) {
        const m = re.exec(text);
        if (m && m[1] && !NOT_SYMBOLS.has(m[1])) {
          const indent = /^\s*/.exec(text)[0].replace(/\t/g, '    ').length;
          out.push({ label: m[1], detail: `line ${n}`, tag: kind, line: n, indent, run: () => this.gotoLine(n, (text.indexOf(m[1]) || 0) + 1, m[1].length), preview: () => this.peekLine(n) });
          break;
        }
      }
    }
    return out;
  }

  peekLine(n) {
    const line = this.view.state.doc.line(Math.min(n, this.view.state.doc.lines));
    this.view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
  }

  gotoLine(n, col = 1, len = 0) {
    const doc = this.view.state.doc;
    const line = doc.line(Math.max(1, Math.min(n, doc.lines)));
    const from = line.from + Math.max(0, Math.min(col - 1, line.length));
    this.view.dispatch({ selection: EditorSelection.range(from, from + len), effects: EditorView.scrollIntoView(from, { y: 'center' }) });
    this.view.focus();
  }

  commandItems() {
    return this.commandsList.filter((c) => !c.hidden && (!c.when || c.when())).map((c) => ({ label: c.title, key: c.key, run: () => this.run(c.id), checked: c.checked?.() }));
  }

  // ---------- Commands ----------
  registerCommands() {
    const ed = (fn) => () => { if (this.activeTab() && !this.activeTab().binary) { fn(this.view); this.view.focus(); } };
    const hasTab = () => !!this.activeTab();
    const C = (id, title, run, key, extra = {}) => this.commandsList.push({ id, title, run, key, ...extra });
    C('file.new', 'File: New file', () => this.newUntitled(), 'Mod+N');
    C('window.new', 'File: New window', () => window.bb.win.newWindow(), 'Mod+Shift+N');
    C('file.open', 'File: Open file…', async () => { for (const p of await window.bb.dialog.openFile()) await this.openFile(p, { pin: true }); }, 'Mod+O');
    C('folder.open', 'File: Open folder…', async () => this.openFolder(await window.bb.dialog.openFolder()), 'Mod+Shift+O');
    C('folder.close', 'File: Close folder', () => { this.root = null; this.fileIndex = null; this.sidebar.setRoot(null); window.bb.fs.watch(null); this.refresh(); this.saveSession(); }, null, { when: () => !!this.root });
    C('file.save', 'File: Save', () => this.save(), 'Mod+S', { when: hasTab });
    C('file.saveAs', 'File: Save as…', () => this.save(undefined, { as: true }), 'Mod+Shift+S', { when: hasTab });
    C('file.saveAll', 'File: Save all', () => this.saveAll(), 'Mod+Alt+S');
    C('file.revert', 'File: Revert to saved', () => this.revert(), null, { when: () => !!this.activeTab()?.path });
    C('file.reveal', 'File: Reveal in file manager', () => window.bb.shell.reveal(this.activeTab().path), null, { when: () => !!this.activeTab()?.path });
    C('file.copyPath', 'File: Copy path', () => { navigator.clipboard.writeText(this.activeTab().path); this.toast('Path copied'); }, null, { when: () => !!this.activeTab()?.path });
    C('file.revealSidebar', 'File: Reveal in sidebar', () => { this.showSidebarView('files'); this.sidebar.reveal(this.activeTab().path); }, null, { when: () => !!this.activeTab()?.path && !!this.root });
    C('tab.close', 'Tab: Close', () => this.activeTab() ? this.closeTab(this.active) : this.tabs.length === 0 && window.close(), 'Mod+W');
    C('tab.closeOthers', 'Tab: Close others', () => this.closeOthers(this.active), null, { when: hasTab });
    C('tab.closeAll', 'Tab: Close all', async () => { for (const t of [...this.tabs]) if (!(await this.closeTab(t.id))) break; });
    C('tab.reopen', 'Tab: Reopen closed tab', () => { const p = this.closed.pop(); if (p) this.openFile(p, { pin: true }); }, 'Mod+Shift+T');
    C('tab.next', 'Tab: Next', () => this.cycleTab(1), 'Ctrl+Tab');
    C('tab.prev', 'Tab: Previous', () => this.cycleTab(-1), 'Ctrl+Shift+Tab');

    C('palette.commands', 'Show command palette', () => this.palette.open('>'), 'Mod+Shift+P', { hidden: true });
    C('palette.files', 'Go to file…', () => this.palette.open(''), 'Mod+P');
    C('palette.symbols', 'Go to symbol…', () => this.palette.open('@'), 'Mod+R', { when: hasTab });
    C('palette.line', 'Go to line…', () => this.palette.open(':'), 'Ctrl+G', { when: hasTab });

    C('find.open', 'Find: Find…', ed(openSearchPanel), 'Mod+F', { when: hasTab });
    C('find.replace', 'Find: Replace…', ed(openReplace), isMac ? 'Mod+Alt+F' : 'Ctrl+H', { when: hasTab });
    C('find.next', 'Find: Next', ed(findNext), 'F3', { when: hasTab, hidden: true });
    C('find.prev', 'Find: Previous', ed(findPrevious), 'Shift+F3', { when: hasTab, hidden: true });
    C('find.inFolder', 'Find: In folder…', () => this.findInFolder(), 'Mod+Shift+F', { when: () => !!this.root });

    C('edit.undo', 'Edit: Undo', ed(undo), 'Mod+Z', { hidden: true });
    C('edit.redo', 'Edit: Redo', ed(redo), 'Mod+Shift+Z', { hidden: true });
    C('edit.toggleComment', 'Edit: Toggle comment', ed(toggleComment), 'Mod+/', { when: hasTab });
    C('edit.duplicateLine', 'Edit: Duplicate line', ed(copyLineDown), 'Mod+Shift+D', { when: hasTab });
    C('edit.deleteLine', 'Edit: Delete line', ed(deleteLine), 'Mod+Shift+K', { when: hasTab });
    C('edit.moveLineUp', 'Edit: Move line up', ed(moveLineUp), isMac ? 'Mod+Ctrl+Up' : 'Ctrl+Shift+Up', { when: hasTab });
    C('edit.moveLineDown', 'Edit: Move line down', ed(moveLineDown), isMac ? 'Mod+Ctrl+Down' : 'Ctrl+Shift+Down', { when: hasTab });
    C('edit.joinLines', 'Edit: Join lines', ed(joinLines), 'Mod+J', { when: hasTab });
    C('edit.indent', 'Edit: Indent', ed(indentMore), 'Mod+]', { when: hasTab });
    C('edit.outdent', 'Edit: Outdent', ed(indentLess), 'Mod+[', { when: hasTab });
    C('edit.sortLines', 'Edit: Sort lines', ed(sortLines), 'F5', { when: hasTab });
    C('edit.reverseLines', 'Edit: Reverse lines', ed(reverseLines), null, { when: hasTab });
    C('edit.uniqueLines', 'Edit: Remove duplicate lines', ed(uniqueLines), null, { when: hasTab });
    C('edit.upper', 'Edit: Convert to upper case', ed(upperCase), null, { when: hasTab });
    C('edit.lower', 'Edit: Convert to lower case', ed(lowerCase), null, { when: hasTab });
    C('edit.title', 'Edit: Convert to title case', ed(titleCase), null, { when: hasTab });
    C('edit.trim', 'Edit: Trim trailing whitespace', ed((v) => v.dispatch({ changes: trimTrailing(v.state) })), null, { when: hasTab });
    C('edit.foldAll', 'Edit: Fold all', ed(foldAll), null, { when: hasTab });
    C('edit.unfoldAll', 'Edit: Unfold all', ed(unfoldAll), null, { when: hasTab });

    C('sel.addNext', 'Selection: Add next occurrence', ed(selectNextOccurrence), 'Mod+D', { when: hasTab });
    C('sel.all', 'Selection: Select all occurrences', ed(selectMatches), isMac ? 'Mod+Ctrl+G' : 'Alt+F3', { when: hasTab });
    C('sel.splitLines', 'Selection: Split into lines', ed(splitSelectionIntoLines), 'Mod+Shift+L', { when: hasTab });
    C('sel.cursorAbove', 'Selection: Add cursor above', ed(addCursorAbove), 'Mod+Alt+Up', { when: hasTab });
    C('sel.cursorBelow', 'Selection: Add cursor below', ed(addCursorBelow), 'Mod+Alt+Down', { when: hasTab });
    C('sel.line', 'Selection: Expand to line', ed(selectLine), 'Mod+L', { when: hasTab });
    C('sel.brackets', 'Selection: Expand to enclosing block', ed(selectParentSyntax), 'Mod+Shift+M', { when: hasTab });

    C('view.sidebar', 'View: Toggle sidebar', () => { document.body.classList.toggle('no-sidebar'); this.saveSession(); }, 'Mod+B');
    C('view.minimap', 'View: Toggle minimap', () => this.updateSetting('minimap', !this.settings.minimap), 'Mod+Shift+J', { checked: () => this.settings.minimap });
    C('view.wrap', 'View: Toggle word wrap', () => this.updateSetting('wordWrap', !this.settings.wordWrap), 'Alt+Z', { checked: () => this.settings.wordWrap });
    C('view.theme', 'View: Toggle light and dark theme', () => this.updateSetting('theme', this.isDark() ? 'light' : 'dark'));
    C('theme.pick', 'Preferences: Color theme…', () => this.pickTheme());
    C('view.focus', 'View: Focus mode', () => { document.body.classList.toggle('focus-mode'); this.view.requestMeasure(); }, isMac ? 'Mod+Ctrl+Shift+F' : 'Shift+F11');
    C('view.fullscreen', 'View: Toggle full screen', () => window.bb.win.toggleFullscreen(), isMac ? 'Mod+Ctrl+F' : 'F11');
    C('view.zoomIn', 'View: Increase font size', () => this.updateSetting('fontSize', Math.min(32, this.settings.fontSize + 1)), 'Mod+=');
    C('view.zoomOut', 'View: Decrease font size', () => this.updateSetting('fontSize', Math.max(9, this.settings.fontSize - 1)), 'Mod+-');
    C('view.zoomReset', 'View: Reset font size', () => this.updateSetting('fontSize', 14), 'Mod+0');
    C('view.ligatures', 'View: Toggle font ligatures', () => this.updateSetting('ligatures', !this.settings.ligatures), null, { checked: () => this.settings.ligatures });
    C('view.filesPanel', 'View: Show files', () => this.showSidebarView('files'), 'Mod+Shift+E');

    C('lang.pick', 'Set syntax…', () => this.pickLanguage(), null, { when: hasTab });
    C('indent.pick', 'Indentation: Configure…', () => this.pickIndent(), null);
    C('indent.convertSpaces', 'Indentation: Convert to spaces', ed((v) => convertIndent(v, true)), null, { when: hasTab });
    C('indent.convertTabs', 'Indentation: Convert to tabs', ed((v) => convertIndent(v, false)), null, { when: hasTab });
    C('eol.toggle', 'Line endings: Switch between LF and CRLF', () => { const t = this.activeTab(); if (!t) return; t.eol = t.eol === 'LF' ? 'CRLF' : 'LF'; t.dirty = true; t.savedDoc = EditorState.create({ doc: '\u0000' }).doc; this.refresh(); }, null, { when: hasTab });
    C('settings.open', 'Preferences: Open settings', () => this.openFile(this.settingsPath, { pin: true }), 'Mod+,');
    C('settings.reset', 'Preferences: Reset settings to defaults', async () => { const { defaults } = await window.bb.settings.load(); await window.bb.settings.save(defaults); await this.reloadSettings(); });
    C('help.shortcuts', 'Help: Keyboard shortcuts', () => this.palette.open('>'));
    C('help.welcome', 'Help: Welcome', () => { this.stashActive(); this.active = null; this.refresh(); });
    C('app.about', 'Help: About Brainbox Code', async () => { const i = await window.bb.app.info(); this.toast(`Brainbox Code ${i.version} · Electron ${i.electron}`); });
  }

  run(id) {
    const c = this.commandsList.find((x) => x.id === id);
    if (c) c.run();
  }

  // Global shortcuts. Editing keys live in the CodeMirror keymap; these are app-level.
  bindKeys() {
    const map = this.commandsList.filter((c) => c.key && !c.id.startsWith('edit.') && !c.id.startsWith('sel.') && !c.id.startsWith('find.next') && !c.id.startsWith('find.prev') && c.id !== 'find.replace' && c.id !== 'edit.sortLines');
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented && !this.palette.isOpen) return;
      // Number keys jump to tab N.
      if ((isMac ? e.metaKey : e.altKey) && !e.shiftKey && /^[1-9]$/.test(e.key)) {
        const i = e.key === '9' ? this.tabs.length - 1 : +e.key - 1;
        if (this.tabs[i]) { e.preventDefault(); this.activate(this.tabs[i].id); }
        return;
      }
      if (isMac && e.metaKey && e.shiftKey && (e.key === '[' || e.key === '{' || e.key === ']' || e.key === '}')) { e.preventDefault(); this.cycleTab(e.key === ']' || e.key === '}' ? 1 : -1); return; }
      for (const c of map) {
        if (matchKey(e, c.key)) {
          if (this.palette.isOpen && !c.id.startsWith('palette.')) return;
          if (this.palette.isOpen) this.palette.close(false);
          e.preventDefault(); e.stopPropagation();
          c.run();
          return;
        }
      }
      if (e.key === 'Escape' && document.body.classList.contains('focus-mode') && !this.palette.isOpen) document.body.classList.remove('focus-mode');
    }, true);
  }

  bindIpc() {
    window.bb.win.onCommand((id) => {
      if (id.startsWith('edit.') || id.startsWith('sel.') || id.startsWith('find.')) this.view.focus();
      this.run(id);
    });
    window.bb.win.onOpenPaths((paths) => this.openPaths(paths));
    window.bb.win.onFullscreen((fs) => document.body.classList.toggle('fullscreen', fs));
    window.bb.win.onRequestClose(() => this.requestClose());
    window.bb.fs.onChanged(() => { this.sidebar.reload(); this.fileIndex = null; this.checkExternalChanges(); });
    window.addEventListener('focus', () => this.checkExternalChanges());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.settings.theme === 'system' && this.applyAppearance());
    window.bb.win.onMenuPicked((id) => { const fn = this.pendingMenu; this.pendingMenu = null; fn?.(id); });
  }

  // Reload files changed on disk; keep the buffer when it has unsaved edits.
  checkExternalChanges = debounce(async () => {
    for (const t of this.tabs) {
      if (!t.path || t.binary) continue;
      const st = await window.bb.fs.stat(t.path);
      if (!st || !t.mtime || st.mtime <= t.mtime + 1) continue;
      if (t.dirty) { t.mtime = st.mtime; this.toast(`${t.title} changed on disk. Your unsaved edits are kept.`); continue; }
      const data = await window.bb.fs.readFile(t.path);
      if (data.binary) continue;
      t.mtime = data.mtime;
      const state = t === this.activeTab() ? this.view.state : t.state;
      const tr = state.update({ changes: { from: 0, to: state.doc.length, insert: data.text } });
      if (t === this.activeTab()) { this.view.dispatch(tr); t.state = this.view.state; } else t.state = tr.state;
      t.savedDoc = t.state.doc; t.dirty = false;
    }
    this.refresh();
  }, 300);

  async revert() {
    const t = this.activeTab();
    const data = await window.bb.fs.readFile(t.path);
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: data.text } });
    t.state = this.view.state; t.savedDoc = t.state.doc; t.dirty = false; t.mtime = data.mtime;
    this.refresh();
  }

  bindDrop() {
    window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop-hover'); });
    window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop-hover'); });
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      document.body.classList.remove('drop-hover');
      const paths = [...(e.dataTransfer?.files || [])].map((f) => window.bb.pathForFile(f)).filter(Boolean);
      if (paths.length) this.openPaths(paths);
    });
  }

  contextMenu(items, onPick) {
    this.pendingMenu = onPick;
    window.bb.win.popup(items);
  }

  // ---------- Pickers ----------
  pickLanguage() {
    const tab = this.activeTab();
    const items = [{ label: 'Plain text', desc: null }, ...languages.map((l) => ({ label: l.name, detail: l.extensions.slice(0, 4).map((x) => '.' + x).join(' '), desc: l }))]
      .map((it) => ({ ...it, checked: it.label === tab.langName }));
    this.palette.open('', { placeholder: 'Set syntax for this file', items, onPick: (it) => this.setLanguage(tab, it.desc) });
  }

  pickIndent() {
    const s = this.settings;
    const items = [
      ...[2, 4, 8].map((n) => ({ label: `Indent using spaces: ${n}`, checked: s.insertSpaces && s.tabSize === n, run: async () => { await this.updateSetting('insertSpaces', true); await this.updateSetting('tabSize', n); } })),
      ...[2, 4, 8].map((n) => ({ label: `Indent using tabs, width ${n}`, checked: !s.insertSpaces && s.tabSize === n, run: async () => { await this.updateSetting('insertSpaces', false); await this.updateSetting('tabSize', n); } })),
      { label: 'Convert indentation to spaces', run: () => this.run('indent.convertSpaces') },
      { label: 'Convert indentation to tabs', run: () => this.run('indent.convertTabs') }
    ];
    this.palette.open('', { placeholder: 'Indentation', items, onPick: (it) => it.run() });
  }

  pickTheme() {
    const before = this.settings.theme;
    const items = [
      { label: 'Brainbox Night', detail: 'Dark', value: 'dark' },
      { label: 'Brainbox Day', detail: 'Light', value: 'light' },
      { label: 'Match system', detail: 'Follows your OS setting', value: 'system' }
    ].map((it) => ({ ...it, checked: it.value === before, preview: () => { this.settings.theme = it.value; this.applyAppearance(); } }));
    this.palette.open('', { placeholder: 'Color theme', items, onPick: (it) => this.updateSetting('theme', it.value), onCancel: () => { this.settings.theme = before; this.applyAppearance(); } });
  }

  toast(msg, tone = 'info') {
    const t = el('div', { class: `toast toast--${tone}`, role: 'status' }, msg);
    this.toasts.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 3200);
  }

  // ---------- Session ----------
  sessionData() {
    this.stashActive();
    return {
      root: this.root,
      active: this.tabs.findIndex((t) => t.id === this.active),
      sidebarHidden: document.body.classList.contains('no-sidebar'),
      sidebarWidth: getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w').trim(),
      recentFolders: this.recentFolders || [],
      tabs: this.tabs.filter((t) => !t.binary || t.path).map((t) => ({
        path: t.path, title: t.title,
        // Hot exit: unsaved text survives a restart.
        text: t.dirty && t.state && t.state.doc.length < 4e6 ? t.state.doc.toString() : undefined,
        anchor: t.state?.selection.main.anchor, head: t.state?.selection.main.head,
        scrollTop: t.scrollTop || 0, lang: t.langName, eol: t.eol
      }))
    };
  }

  async persistSession() { try { await window.bb.session.save(this.sessionData()); } catch {} }

  async restore(s) {
    if (s.sidebarWidth) document.documentElement.style.setProperty('--sidebar-w', s.sidebarWidth);
    document.body.classList.toggle('no-sidebar', !!s.sidebarHidden);
    this.recentFolders = s.recentFolders || [];
    if (s.root && (await window.bb.fs.stat(s.root))?.isDir) {
      this.root = s.root;
      await this.sidebar.setRoot(s.root);
      window.bb.fs.watch(s.root);
      this.indexFiles();
    }
    for (const st of s.tabs || []) {
      let tab;
      if (st.path) {
        if (!(await window.bb.fs.stat(st.path))) { if (st.text == null) continue; }
        tab = await this.openFile(st.path, { pin: true, background: true }).catch(() => null);
        if (!tab && st.text != null) {
          tab = this.newTab({ path: st.path, title: st.title });
          tab.state = EditorState.create({ doc: '', extensions: this.extensions() });
          tab.savedDoc = tab.state.doc;
          this.tabs.push(tab);
        }
      } else {
        this.untitledCount++;
        tab = this.newTab({ title: st.title });
        tab.state = EditorState.create({ doc: '', extensions: this.extensions() });
        tab.savedDoc = tab.state.doc;
        this.tabs.push(tab);
      }
      if (!tab || tab.binary) continue;
      if (st.text != null) {
        tab.state = tab.state.update({ changes: { from: 0, to: tab.state.doc.length, insert: st.text } }).state;
        tab.dirty = !tab.state.doc.eq(tab.savedDoc);
      }
      const len = tab.state.doc.length;
      if (st.anchor != null) tab.state = tab.state.update({ selection: EditorSelection.single(Math.min(st.anchor, len), Math.min(st.head, len)) }).state;
      tab.scrollTop = st.scrollTop;
      if (st.lang && st.lang !== tab.langName) await this.setLanguage(tab, languages.find((l) => l.name === st.lang));
    }
    const act = this.tabs[s.active] || this.tabs[0];
    if (act) this.activate(act.id);
  }

  async requestClose() {
    const dirty = this.tabs.filter((t) => t.dirty);
    if (dirty.length && !this.settings.restoreSession) {
      const r = await window.bb.dialog.confirmUnsaved(dirty.map((t) => t.title));
      if (r === 'cancel') return;
      if (r === 'save' && !(await this.saveAll())) return;
    }
    await this.persistSession();
    window.bb.win.closeConfirmed();
  }
}

// ---------- helpers ----------
function countCol(text, ch, tabSize) {
  let col = 0;
  for (let i = 0; i < ch; i++) col += text[i] === '\t' ? tabSize - (col % tabSize) : 1;
  return col;
}

function convertIndent(view, toSpaces) {
  const { state } = view;
  const ts = state.tabSize;
  const changes = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    const m = /^[ \t]+/.exec(line.text);
    if (!m) continue;
    const width = countCol(m[0], m[0].length, ts);
    const insert = toSpaces ? ' '.repeat(width) : '\t'.repeat(Math.floor(width / ts)) + ' '.repeat(width % ts);
    if (insert !== m[0]) changes.push({ from: line.from, to: line.from + m[0].length, insert });
  }
  view.dispatch({ changes });
}

function matchKey(e, spec) {
  const parts = spec.split('+');
  const key = parts.pop();
  const want = { mod: false, ctrl: false, shift: false, alt: false };
  for (const p of parts) {
    if (p === 'Mod') want.mod = true; else if (p === 'Ctrl') want.ctrl = true; else if (p === 'Shift') want.shift = true; else if (p === 'Alt') want.alt = true;
  }
  if (isMac) {
    if (want.mod !== e.metaKey || want.ctrl !== e.ctrlKey) return false;
  } else {
    if (e.metaKey || (want.mod || want.ctrl) !== e.ctrlKey) return false;
  }
  if (want.shift !== e.shiftKey || want.alt !== e.altKey) return false;
  if (!isMac && e.metaKey) return false;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const target = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight' }[key] || (key.length === 1 ? key.toLowerCase() : key);
  if (k === target) return true;
  // Shifted punctuation and Alt-modified keys report a different e.key: fall back to e.code.
  const code = e.code;
  if (/^[a-z]$/.test(target)) return code === 'Key' + target.toUpperCase();
  if (/^[0-9]$/.test(target)) return code === 'Digit' + target;
  return ({ '=': 'Equal', '-': 'Minus', '/': 'Slash', ',': 'Comma', '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash' }[target]) === code;
}

const NOT_SYMBOLS = new Set(['if', 'else', 'for', 'while', 'switch', 'catch', 'return', 'function', 'do', 'try', 'with', 'new', 'await', 'typeof', 'sizeof', 'foreach', 'elif', 'until', 'unless']);

function symbolPatterns(lang) {
  const js = [
    [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, 'function'],
    [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, 'class'],
    [/^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, 'type'],
    [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/, 'function'],
    [/^\s+(?:static\s+|async\s+|get\s+|set\s+|public\s+|private\s+|protected\s+|readonly\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\([^)]*\)\s*(?::[^={]+)?\{\s*$/, 'method']
  ];
  const table = {
    JavaScript: js, TypeScript: js, JSX: js, TSX: js,
    Python: [[/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, 'function'], [/^\s*class\s+([A-Za-z_]\w*)/, 'class']],
    Rust: [[/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, 'function'], [/^\s*(?:pub\s+)?(?:struct|enum|trait|type)\s+([A-Za-z_]\w*)/, 'type'], [/^\s*impl(?:<[^>]*>)?\s+([A-Za-z_][\w:<>]*)/, 'impl'], [/^\s*(?:pub\s+)?mod\s+([A-Za-z_]\w*)/, 'module']],
    Go: [[/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, 'function'], [/^type\s+([A-Za-z_]\w*)/, 'type']],
    Markdown: [[/^(#{1,6}\s+.+)$/, 'heading']],
    CSS: [[/^\s*([^\s{][^{]*?)\s*\{\s*$/, 'rule']], SCSS: [[/^\s*([^\s{][^{]*?)\s*\{\s*$/, 'rule']], LESS: [[/^\s*([^\s{][^{]*?)\s*\{\s*$/, 'rule']],
    Ruby: [[/^\s*def\s+([\w.?!]+)/, 'method'], [/^\s*(?:class|module)\s+([A-Z][\w:]*)/, 'class']],
    PHP: [[/^\s*(?:public|private|protected|static|\s)*function\s+([A-Za-z_]\w*)/, 'function'], [/^\s*(?:abstract\s+|final\s+)?class\s+([A-Za-z_]\w*)/, 'class']],
    Shell: [[/^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{?/, 'function']],
    YAML: [[/^([A-Za-z_][\w-]*):/, 'key']],
    HTML: [[/<(?:h[1-6]|section|article|main|nav|header|footer)[^>]*\bid="([^"]+)"/, 'id']]
  };
  const generic = [
    [/^\s*(?:public|private|protected|internal|static|final|abstract|virtual|override|async|\s)*(?:class|struct|interface|enum|record)\s+([A-Za-z_]\w*)/, 'type'],
    [/^\s*(?:public|private|protected|internal|static|final|virtual|override|inline|async|\s)*[\w<>[\],*&:\s]+?\s+\**([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?\{?\s*$/, 'function']
  ];
  return table[lang] || generic;
}

const app = new App();
window.addEventListener('DOMContentLoaded', () => app.init().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">${escapeHtml(String(err.stack || err))}</pre>`);
}));
window.__bb = app; // handy for debugging from devtools
