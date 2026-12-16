// Sidebar: open editors on top, the folder tree below. Children load lazily.
import { el, icons, fileBadge, basename, dirname, join, escapeHtml } from './util.js';

export class Sidebar {
  constructor(host, app) {
    this.app = app;
    this.root = null;
    this.children = new Map();   // dir -> entries
    this.expanded = new Set();
    this.selected = null;

    this.openHead = el('div', { class: 'sb-head' }, el('span', {}, 'Open files'));
    this.openList = el('div', { class: 'sb-open' });
    this.treeTitle = el('span', { class: 'sb-title' }, 'Folder');
    this.treeActions = el('div', { class: 'sb-actions' },
      el('button', { title: 'New file', html: icons.newFile, onClick: () => this.promptCreate(this.targetDir(), false) }),
      el('button', { title: 'New folder', html: icons.newFolder, onClick: () => this.promptCreate(this.targetDir(), true) }),
      el('button', { title: 'Refresh', html: icons.refresh, onClick: () => this.reload() }),
      el('button', { title: 'Collapse all', html: icons.collapse, onClick: () => { this.expanded.clear(); this.render(); } }));
    this.treeHead = el('div', { class: 'sb-head sb-head--tree' }, this.treeTitle, this.treeActions);
    this.tree = el('div', { class: 'sb-tree', tabindex: '0', role: 'tree' });
    this.empty = el('div', { class: 'sb-empty' },
      el('p', {}, 'No folder open'),
      el('button', { class: 'btn btn--primary', onClick: () => app.run('folder.open') }, 'Open folder'),
      el('p', { class: 'sb-empty-hint' }, 'or drop one onto the window'));
    this.openSection = el('section', { class: 'sb-section sb-section--open' }, this.openHead, this.openList);
    this.treeSection = el('section', { class: 'sb-section sb-section--tree' }, this.treeHead, this.tree, this.empty);
    host.append(this.openSection, this.treeSection);

    this.tree.addEventListener('click', (e) => this.onClick(e));
    this.tree.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.sb-row');
      if (row && row.dataset.dir !== '1') this.app.openFile(row.dataset.path, { pin: true });
    });
    this.tree.addEventListener('contextmenu', (e) => this.onContext(e));
    this.tree.addEventListener('keydown', (e) => this.onKey(e));
    this.openList.addEventListener('click', (e) => {
      const close = e.target.closest('.sb-close');
      const row = e.target.closest('.sb-orow');
      if (!row) return;
      if (close) this.app.closeTab(row.dataset.id); else this.app.activate(row.dataset.id);
    });
    this.render();
  }

  async setRoot(root) {
    this.root = root;
    this.children.clear();
    this.expanded = new Set(root ? [root] : []);
    this.selected = null;
    if (root) await this.load(root);
    this.render();
  }

  async load(dir) {
    try {
      this.children.set(dir, await window.bb.fs.readDir(dir, this.app.settings.ignoredFolders));
    } catch {
      this.children.set(dir, []);
    }
  }

  async reload() {
    if (!this.root) return;
    const dirs = [...this.expanded].filter((d) => this.children.has(d));
    await Promise.all(dirs.map((d) => this.load(d)));
    this.render();
  }

  targetDir() {
    if (!this.selected) return this.root;
    const isDir = this.children.has(this.selected) || this.expanded.has(this.selected);
    return isDir ? this.selected : dirname(this.selected);
  }

  // Flattened visible rows.
  rows() {
    const out = [];
    const walk = (dir, depth) => {
      for (const ent of this.children.get(dir) || []) {
        out.push({ ...ent, depth });
        if (ent.isDir && this.expanded.has(ent.path)) walk(ent.path, depth + 1);
      }
    };
    if (this.root) walk(this.root, 0);
    return out;
  }

  render() {
    const hasRoot = !!this.root;
    this.empty.hidden = hasRoot;
    this.tree.hidden = !hasRoot;
    this.treeActions.hidden = !hasRoot;
    this.treeTitle.textContent = hasRoot ? basename(this.root) : 'Folder';
    this.treeTitle.title = this.root || '';
    const active = this.app.activeTab()?.path;
    const dirty = new Set(this.app.tabs.filter((t) => t.dirty && t.path).map((t) => t.path));
    this.tree.innerHTML = this.rows().map((r) => {
      const open = r.isDir && this.expanded.has(r.path);
      const cls = ['sb-row', r.isDir ? 'is-dir' : 'is-file', open ? 'open' : '', r.path === active ? 'active' : '', r.path === this.selected ? 'selected' : '', r.name.startsWith('.') ? 'dim' : ''].join(' ');
      const lead = r.isDir ? `<span class="sb-chev">${icons.chevron}</span>` : '<span class="sb-chev sb-chev--none"></span>';
      const ico = r.isDir ? `<span class="sb-ico">${open ? icons.folderOpen : icons.folder}</span>` : fileBadge(r.name);
      const mark = dirty.has(r.path) ? '<span class="sb-dirty"></span>' : '';
      return `<div class="${cls}" role="treeitem" data-path="${escapeHtml(r.path)}" data-dir="${r.isDir ? 1 : 0}" style="--depth:${r.depth}">${lead}${ico}<span class="sb-name">${escapeHtml(r.name)}</span>${mark}</div>`;
    }).join('');
    this.renderOpen();
  }

  renderOpen() {
    const tabs = this.app.tabs;
    this.openSection.hidden = tabs.length === 0;
    const activeId = this.app.active;
    this.openList.innerHTML = tabs.map((t) => `<div class="sb-orow${t.id === activeId ? ' active' : ''}${t.dirty ? ' dirty' : ''}" data-id="${t.id}" title="${escapeHtml(t.path || t.title)}">
      ${fileBadge(t.title)}<span class="sb-name">${escapeHtml(t.title)}</span>
      <button class="sb-close" title="Close">${icons.close}</button><span class="sb-dirty"></span></div>`).join('');
  }

  async toggle(dir) {
    if (this.expanded.has(dir)) this.expanded.delete(dir);
    else {
      this.expanded.add(dir);
      if (!this.children.has(dir)) await this.load(dir);
    }
    this.render();
  }

  async reveal(path) {
    if (!this.root || !path || !path.startsWith(this.root)) return;
    let d = dirname(path);
    const chain = [];
    while (d && d.length >= this.root.length) { chain.unshift(d); if (d === this.root) break; d = dirname(d); }
    for (const dir of chain) { this.expanded.add(dir); if (!this.children.has(dir)) await this.load(dir); }
    this.selected = path;
    this.render();
    this.tree.querySelector(`.sb-row[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  onClick(e) {
    const row = e.target.closest('.sb-row');
    if (!row) return;
    const p = row.dataset.path;
    this.selected = p;
    if (row.dataset.dir === '1') this.toggle(p);
    else { this.app.openFile(p, { preview: true }); this.render(); }
  }

  onKey(e) {
    const rows = this.rows();
    let i = rows.findIndex((r) => r.path === this.selected);
    const cur = rows[i];
    if (e.key === 'ArrowDown') { i = Math.min(rows.length - 1, i + 1); }
    else if (e.key === 'ArrowUp') { i = Math.max(0, i - 1); }
    else if (e.key === 'ArrowRight' && cur?.isDir) { if (!this.expanded.has(cur.path)) this.toggle(cur.path); e.preventDefault(); return; }
    else if (e.key === 'ArrowLeft' && cur) {
      if (cur.isDir && this.expanded.has(cur.path)) this.toggle(cur.path);
      else { this.selected = dirname(cur.path) === this.root ? cur.path : dirname(cur.path); this.render(); }
      e.preventDefault(); return;
    } else if (e.key === 'Enter' && cur) {
      if (cur.isDir) this.toggle(cur.path); else this.app.openFile(cur.path, { pin: true });
      e.preventDefault(); return;
    } else if ((e.key === 'F2') && cur) { this.promptRename(cur.path); return; }
    else if ((e.key === 'Delete' || (e.metaKey && e.key === 'Backspace')) && cur) { this.trash(cur.path); return; }
    else return;
    e.preventDefault();
    if (rows[i]) { this.selected = rows[i].path; this.render(); this.tree.querySelector('.sb-row.selected')?.scrollIntoView({ block: 'nearest' }); }
  }

  onContext(e) {
    e.preventDefault();
    const row = e.target.closest('.sb-row');
    const p = row?.dataset.path || this.root;
    const isDir = row ? row.dataset.dir === '1' : true;
    this.selected = row ? p : null;
    this.render();
    const dir = isDir ? p : dirname(p);
    const items = [
      { label: 'New file', id: 'new-file' }, { label: 'New folder', id: 'new-folder' }, '-',
      ...(row ? [{ label: 'Rename…', id: 'rename' }, { label: 'Move to trash', id: 'trash' }, '-'] : []),
      { label: 'Copy path', id: 'copy-path' },
      { label: navigator.platform.startsWith('Mac') ? 'Reveal in Finder' : 'Reveal in file manager', id: 'reveal' },
      ...(isDir ? [{ label: 'Find in folder…', id: 'find' }] : [])
    ];
    this.app.contextMenu(items, (id) => {
      if (id === 'new-file') this.promptCreate(dir, false);
      else if (id === 'new-folder') this.promptCreate(dir, true);
      else if (id === 'rename') this.promptRename(p);
      else if (id === 'trash') this.trash(p);
      else if (id === 'copy-path') navigator.clipboard.writeText(p);
      else if (id === 'reveal') window.bb.shell.reveal(p);
      else if (id === 'find') this.app.findInFolder(p);
    });
  }

  // Inline input in the tree for new names and renames.
  inlineInput(afterPath, depth, initial, onDone) {
    const input = el('input', { class: 'sb-input', value: initial, spellcheck: 'false' });
    const wrap = el('div', { class: 'sb-row sb-row--input', style: `--depth:${depth}` }, el('span', { class: 'sb-chev sb-chev--none' }), input);
    const anchor = afterPath ? this.tree.querySelector(`.sb-row[data-path="${CSS.escape(afterPath)}"]`) : null;
    if (anchor) anchor.after(wrap); else this.tree.prepend(wrap);
    input.focus();
    const dot = initial.lastIndexOf('.');
    input.setSelectionRange(0, dot > 0 ? dot : initial.length);
    let done = false;
    const finish = (ok) => {
      if (done) return; done = true;
      const v = input.value.trim();
      wrap.remove();
      if (ok && v && !/[\\/]/.test(v)) onDone(v); else this.render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      e.stopPropagation();
    });
    input.addEventListener('blur', () => finish(true));
  }

  async promptCreate(dir, isDir) {
    if (!this.root) return;
    dir = dir || this.root;
    if (!this.expanded.has(dir)) { this.expanded.add(dir); await this.load(dir); this.render(); }
    const depth = dir === this.root ? 0 : (this.rows().find((r) => r.path === dir)?.depth ?? -1) + 1;
    this.inlineInput(dir === this.root ? null : dir, depth, '', async (name) => {
      const p = join(dir, name);
      try {
        await window.bb.fs.create(p, isDir);
        await this.load(dir);
        this.selected = p;
        this.render();
        if (!isDir) this.app.openFile(p, { pin: true });
      } catch (err) { this.app.toast(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'danger'); this.render(); }
    });
  }

  promptRename(p) {
    const row = this.rows().find((r) => r.path === p);
    if (!row) return;
    const rowEl = this.tree.querySelector(`.sb-row[data-path="${CSS.escape(p)}"]`);
    rowEl?.classList.add('renaming');
    this.inlineInput(p, row.depth, basename(p), async (name) => {
      const to = join(dirname(p), name);
      if (to === p) return this.render();
      try {
        await window.bb.fs.rename(p, to);
        this.app.onRenamed(p, to);
        await this.load(dirname(p));
        this.selected = to;
        this.render();
      } catch (err) { this.app.toast(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'danger'); this.render(); }
    });
    rowEl?.remove();
  }

  async trash(p) {
    try {
      await window.bb.fs.trash(p);
      this.app.toast(`Moved ${basename(p)} to the trash`);
      await this.load(dirname(p));
      this.render();
    } catch (err) { this.app.toast(String(err.message || err), 'danger'); }
  }
}
