// One quick-pick overlay for commands, files, symbols, lines and simple lists.
// Prefixes switch mode as you type: ">" commands, "@" symbols, ":" line, none = files.
import { el, fuzzy, highlight, escapeHtml, keyHint, icons, fileBadge } from './util.js';

export class Palette {
  constructor(host, providers) {
    this.providers = providers; // { commands(), files(), symbols(), gotoLine(n), ... }
    this.input = el('input', { class: 'pal-input', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Quick open' });
    this.modeIcon = el('span', { class: 'pal-mode' });
    this.list = el('div', { class: 'pal-list', role: 'listbox' });
    this.hint = el('div', { class: 'pal-hint' });
    this.box = el('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true' },
      el('div', { class: 'pal-head' }, this.modeIcon, this.input),
      this.list, this.hint);
    this.backdrop = el('div', { class: 'pal-backdrop', onMousedown: (e) => { if (e.target === this.backdrop) this.close(); } }, this.box);
    host.append(this.backdrop);
    this.items = [];
    this.sel = 0;
    this.custom = null;

    this.input.addEventListener('input', () => this.refresh());
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.list.addEventListener('mousemove', (e) => {
      const row = e.target.closest('.pal-row');
      if (row && +row.dataset.i !== this.sel) { this.sel = +row.dataset.i; this.paintSel(false); }
    });
    this.list.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.pal-row');
      if (row) { e.preventDefault(); this.sel = +row.dataset.i; this.accept(); }
    });
  }

  get isOpen() { return this.backdrop.classList.contains('open'); }

  open(prefix = '', custom = null) {
    this.custom = custom;
    this.restoreFocus = document.activeElement;
    this.backdrop.classList.add('open');
    this.input.value = custom ? '' : prefix;
    this.input.placeholder = custom?.placeholder || 'Search files by name · type > for commands, @ for symbols, : for a line';
    this.refresh();
    this.input.focus();
    if (!custom && prefix) this.input.setSelectionRange(prefix.length, prefix.length);
  }

  close(refocus = true) {
    if (!this.isOpen) return;
    this.backdrop.classList.remove('open');
    if (this.custom?.onCancel) this.custom.onCancel();
    this.custom = null;
    if (refocus) this.providers.focusEditor();
  }

  mode() {
    if (this.custom) return 'custom';
    const v = this.input.value;
    if (v.startsWith('>')) return 'commands';
    if (v.startsWith('@')) return 'symbols';
    if (v.startsWith(':')) return 'line';
    return 'files';
  }

  refresh() {
    const mode = this.mode();
    const raw = this.input.value;
    const q = mode === 'files' || mode === 'custom' ? raw.trim() : raw.slice(1).trim();
    this.modeIcon.innerHTML = { commands: icons.command, symbols: icons.symbol, line: icons.hash, files: icons.search, custom: icons.search }[mode];
    this.box.dataset.mode = mode;
    let items = [];
    let hint = '';

    if (mode === 'line') {
      const total = this.providers.lineCount();
      const n = parseInt(q, 10);
      items = [{ label: Number.isFinite(n) ? `Go to line ${Math.min(Math.max(n, 1), total)}` : `Type a line number between 1 and ${total}`, run: () => Number.isFinite(n) && this.providers.gotoLine(n), disabled: !Number.isFinite(n) }];
      hint = 'Tip: "120:8" goes to line 120, column 8';
      const m = /^(\d+)(?::(\d+))?$/.exec(q);
      if (m) items[0].run = () => this.providers.gotoLine(+m[1], m[2] ? +m[2] : 1);
    } else {
      const source = mode === 'custom' ? this.custom.items
        : mode === 'commands' ? this.providers.commands()
        : mode === 'symbols' ? this.providers.symbols()
        : this.providers.files();
      if (mode === 'files' && source.loading) hint = 'Indexing folder…';
      if (mode === 'files' && !this.providers.hasFolder()) hint = 'No folder open: showing open files. Open a folder to search its files.';
      if (!q) {
        items = source.slice(0, 200).map((it) => ({ ...it, m: null }));
      } else {
        const scored = [];
        for (const it of source) {
          const text = it.search || it.label;
          const m = fuzzy(q, text);
          if (m) scored.push({ ...it, m, score: m.score + (it.boost || 0) });
        }
        scored.sort((a, b) => b.score - a.score);
        items = scored.slice(0, 200);
      }
      if (mode === 'symbols' && !source.length) hint = 'No symbols found in this file';
      if (mode === 'commands') hint = hint || '↑↓ to move · ↵ to run · Esc to close';
    }
    this.items = items;
    this.sel = 0;
    this.render(mode, q);
    this.hint.textContent = hint;
    this.hint.hidden = !hint;
    if (mode === 'symbols' && this.items[0]) this.items[0].preview?.();
  }

  render(mode) {
    const html = this.items.map((it, i) => {
      const label = labelHtml(it);
      const detail = it.detail ? `<span class="pal-detail">${escapeHtml(it.detail)}</span>` : '';
      const left = it.badge ? fileBadge(it.badge) : it.icon ? `<span class="pal-ico">${it.icon}</span>` : '';
      const key = it.key ? `<span class="pal-key">${keyHint(it.key).split(' ').map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join('')}</span>` : '';
      const tag = it.tag ? `<span class="pal-tag">${escapeHtml(it.tag)}</span>` : '';
      return `<div class="pal-row${it.disabled ? ' disabled' : ''}${it.checked ? ' checked' : ''}" role="option" data-i="${i}">${left}<span class="pal-text"><span class="pal-label">${label}</span>${detail}</span>${tag}${key}</div>`;
    }).join('');
    this.list.innerHTML = html || `<div class="pal-empty">${mode === 'files' ? 'No matching files' : 'No matches'}</div>`;
    this.paintSel(true);
  }

  paintSel(scroll) {
    for (const r of this.list.querySelectorAll('.pal-row.sel')) r.classList.remove('sel');
    const row = this.list.querySelector(`.pal-row[data-i="${this.sel}"]`);
    if (row) { row.classList.add('sel'); if (scroll) row.scrollIntoView({ block: 'nearest' }); }
  }

  onKey(e) {
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); this.move(1); }
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); this.move(-1); }
    else if (e.key === 'PageDown') { e.preventDefault(); this.move(10); }
    else if (e.key === 'PageUp') { e.preventDefault(); this.move(-10); }
    else if (e.key === 'Enter') { e.preventDefault(); this.accept(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
  }

  move(d) {
    if (!this.items.length) return;
    this.sel = Math.max(0, Math.min(this.items.length - 1, this.sel + d));
    this.paintSel(true);
    this.items[this.sel]?.preview?.();
  }

  accept() {
    const it = this.items[this.sel];
    if (!it || it.disabled) return;
    const custom = this.custom;
    this.custom = null; // keep onCancel from firing
    this.backdrop.classList.remove('open');
    if (custom?.onPick) custom.onPick(it); else it.run?.();
    if (!it.keepFocus) this.providers.focusEditor();
  }
}

// Fuzzy indices refer to it.search (e.g. "src/app.js"); highlight the ones that fall in the label.
function labelHtml(it) {
  if (!it.m) return escapeHtml(it.label);
  if (!it.search || it.search === it.label) return highlight(it.label, it.m.idx);
  const off = it.search.length - it.label.length;
  if (it.search.slice(off) !== it.label) return escapeHtml(it.label);
  return highlight(it.label, it.m.idx.filter((i) => i >= off).map((i) => i - off));
}
