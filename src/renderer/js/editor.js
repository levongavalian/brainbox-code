// Editor configuration: extensions, keymaps, custom commands and the find bar.
import { EditorState, EditorSelection, Compartment, Prec } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection,
  dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars, highlightTrailingWhitespace, scrollPastEnd
} from '@codemirror/view';
import {
  defaultKeymap, history, historyKeymap, indentWithTab, toggleComment, copyLineDown, deleteLine,
  moveLineUp, moveLineDown, selectLine, addCursorAbove, addCursorBelow, selectParentSyntax, insertBlankLine
} from '@codemirror/commands';
import {
  search, SearchQuery, setSearchQuery, getSearchQuery, findNext, findPrevious, replaceNext, replaceAll,
  closeSearchPanel, openSearchPanel, selectNextOccurrence, selectMatches, highlightSelectionMatches
} from '@codemirror/search';
import {
  indentOnInput, bracketMatching, foldGutter, foldKeymap, indentUnit, codeFolding
} from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { editorTheme, syntaxTheme } from './theme.js';
import { icons, el } from './util.js';

export const comp = {
  language: new Compartment(),
  tabSize: new Compartment(),
  wrap: new Compartment(),
  gutter: new Compartment(),
  activeLine: new Compartment(),
  brackets: new Compartment(),
  readOnly: new Compartment()
};

// ---------- Commands that CodeMirror does not ship ----------
export const splitSelectionIntoLines = (view) => {
  const { state } = view;
  const ranges = [];
  for (const r of state.selection.ranges) {
    if (r.empty) { ranges.push(r); continue; }
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) {
      const line = state.doc.line(n);
      const end = n === last ? r.to : line.to;
      if (n === last && r.to === line.from && n !== first) continue;
      ranges.push(EditorSelection.cursor(end));
    }
  }
  view.dispatch({ selection: EditorSelection.create(ranges, ranges.length - 1) });
  return true;
};

function transformLines(view, fn) {
  const { state } = view;
  const changes = [];
  for (const r of state.selection.ranges) {
    let from = state.doc.lineAt(r.from).from;
    let to = state.doc.lineAt(r.to).to;
    if (r.empty) { from = 0; to = state.doc.length; }
    const text = state.sliceDoc(from, to);
    changes.push({ from, to, insert: fn(text.split('\n')).join('\n') });
  }
  view.dispatch({ changes, userEvent: 'input' });
  return true;
}
export const sortLines = (view) => transformLines(view, (ls) => ls.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
export const reverseLines = (view) => transformLines(view, (ls) => ls.slice().reverse());
export const uniqueLines = (view) => transformLines(view, (ls) => [...new Set(ls)]);

function transformSelection(view, fn) {
  const { state } = view;
  view.dispatch(state.changeByRange((r) => {
    const range = r.empty ? state.wordAt(r.head) || r : r;
    const insert = fn(state.sliceDoc(range.from, range.to));
    return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.range(range.from, range.from + insert.length) };
  }));
  return true;
}
export const upperCase = (view) => transformSelection(view, (s) => s.toUpperCase());
export const lowerCase = (view) => transformSelection(view, (s) => s.toLowerCase());
export const titleCase = (view) => transformSelection(view, (s) => s.replace(/\b\w/g, (c) => c.toUpperCase()));

export const joinLines = (view) => {
  const { state } = view;
  view.dispatch(state.changeByRange((r) => {
    const line = state.doc.lineAt(r.to);
    if (line.number === state.doc.lines) return { range: r };
    const next = state.doc.line(line.number + 1);
    const lead = /^\s*/.exec(next.text)[0].length;
    return { changes: { from: line.to, to: next.from + lead, insert: ' ' }, range: EditorSelection.cursor(line.to) };
  }));
  return true;
};

export const insertLineAbove = (view) => {
  const { state } = view;
  view.dispatch(state.changeByRange((r) => {
    const line = state.doc.lineAt(r.head);
    const indent = /^\s*/.exec(line.text)[0];
    return { changes: { from: line.from, insert: indent + '\n' }, range: EditorSelection.cursor(line.from + indent.length) };
  }));
  return true;
};

export const trimTrailing = (state) => {
  const changes = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    const m = /[ \t]+$/.exec(line.text);
    if (m) changes.push({ from: line.from + m.index, to: line.to });
  }
  return changes;
};

// ---------- Find bar ----------
// A compact, single-row find bar with an optional replace row.
function createFindPanel(view) {
  let query = getSearchQuery(view.state);
  let showReplace = false;

  const find = el('input', { class: 'fp-input', placeholder: 'Find', spellcheck: 'false', 'aria-label': 'Find', 'main-field': 'true' });
  const repl = el('input', { class: 'fp-input', placeholder: 'Replace', spellcheck: 'false', 'aria-label': 'Replace' });
  const count = el('span', { class: 'fp-count' });
  const toggle = (name, title, icon) => el('button', { class: 'fp-toggle', title, 'aria-pressed': 'false', 'data-opt': name, html: icon });
  const tCase = toggle('caseSensitive', 'Match case', icons.caseSens);
  const tWord = toggle('wholeWord', 'Whole word', icons.word);
  const tRegex = toggle('regexp', 'Regular expression', icons.regex);
  const expand = el('button', { class: 'fp-expand', title: 'Toggle replace', html: icons.chevron });
  const btn = (label, title, fn) => el('button', { class: 'fp-btn', title, onClick: fn }, label);
  const prev = el('button', { class: 'fp-icon', title: 'Previous match (Shift+Enter)', html: '<svg class="icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m4 10 4-4 4 4"/></svg>', onClick: () => { findPrevious(view); update(); } });
  const next = el('button', { class: 'fp-icon', title: 'Next match (Enter)', html: '<svg class="icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg>', onClick: () => { findNext(view); update(); } });
  const all = btn('All', 'Select all matches (Alt+Enter)', () => { selectMatches(view); view.focus(); });
  const close = el('button', { class: 'fp-icon', title: 'Close (Esc)', html: icons.close, onClick: () => { closeSearchPanel(view); view.focus(); } });
  const replaceRow = el('div', { class: 'fp-row fp-row--replace' }, repl,
    btn('Replace', 'Replace (Enter)', () => { replaceNext(view); update(); }),
    btn('Replace all', 'Replace all (Mod+Alt+Enter)', () => { replaceAll(view); update(); }));
  const dom = el('div', { class: 'find-panel' },
    expand,
    el('div', { class: 'fp-rows' },
      el('div', { class: 'fp-row' }, el('div', { class: 'fp-field' }, find, el('div', { class: 'fp-toggles' }, tCase, tWord, tRegex)), count, prev, next, all, close),
      replaceRow));

  const commit = () => {
    const q = new SearchQuery({
      search: find.value, replace: repl.value,
      caseSensitive: tCase.getAttribute('aria-pressed') === 'true',
      wholeWord: tWord.getAttribute('aria-pressed') === 'true',
      regexp: tRegex.getAttribute('aria-pressed') === 'true'
    });
    if (!q.eq(query)) { query = q; view.dispatch({ effects: setSearchQuery.of(q) }); }
    update();
  };
  const update = () => {
    const q = getSearchQuery(view.state);
    if (!q.search) { count.textContent = ''; dom.classList.remove('fp-none'); return; }
    if (!q.valid) { count.textContent = 'Invalid'; dom.classList.add('fp-none'); return; }
    let n = 0, cur = 0;
    const sel = view.state.selection.main;
    const it = q.getCursor(view.state);
    for (let r = it.next(); !r.done && n < 9999; r = it.next()) {
      n++;
      if (r.value.from === sel.from && r.value.to === sel.to) cur = n;
    }
    count.textContent = n === 0 ? 'No results' : cur ? `${cur} of ${n}` : `${n} found`;
    dom.classList.toggle('fp-none', n === 0);
  };
  const setReplace = (on) => {
    showReplace = on;
    dom.classList.toggle('show-replace', on);
    expand.setAttribute('aria-expanded', String(on));
  };

  find.value = query.search;
  repl.value = query.replace;
  for (const [b, k] of [[tCase, 'caseSensitive'], [tWord, 'wholeWord'], [tRegex, 'regexp']]) {
    b.setAttribute('aria-pressed', String(!!query[k]));
    b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); commit(); find.focus(); });
  }
  expand.addEventListener('click', () => { setReplace(!showReplace); (showReplace ? repl : find).focus(); });
  find.addEventListener('input', commit);
  repl.addEventListener('input', commit);
  find.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.altKey) { e.preventDefault(); selectMatches(view); view.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); (e.shiftKey ? findPrevious : findNext)(view); update(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSearchPanel(view); view.focus(); }
  });
  repl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); replaceAll(view); update(); }
    else if (e.key === 'Enter') { e.preventDefault(); replaceNext(view); update(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSearchPanel(view); view.focus(); }
  });

  return {
    dom,
    top: true,
    mount() {
      setReplace(!!view.dom.dataset.wantReplace);
      delete view.dom.dataset.wantReplace;
      // Seed from the selection like most editors do.
      const sel = view.state.selection.main;
      if (!sel.empty && sel.to - sel.from < 200) {
        const text = view.state.sliceDoc(sel.from, sel.to);
        if (!text.includes('\n')) { find.value = text; commit(); }
      }
      find.select(); update();
    },
    update(u) {
      const q = getSearchQuery(u.state);
      if (!q.eq(query)) {
        query = q; find.value = q.search; repl.value = q.replace;
        tCase.setAttribute('aria-pressed', String(q.caseSensitive));
        tWord.setAttribute('aria-pressed', String(q.wholeWord));
        tRegex.setAttribute('aria-pressed', String(q.regexp));
      }
      if (u.docChanged || u.selectionSet) update();
      if (view.dom.dataset.wantReplace) { setReplace(true); delete view.dom.dataset.wantReplace; repl.focus(); }
    }
  };
}

export function openReplace(view) {
  view.dom.dataset.wantReplace = '1';
  openSearchPanel(view);
  view.dispatch({}); // the panel may already be open: nudge an update
  return true;
}

// ---------- Extension set ----------
export function baseExtensions({ settings, onUpdate, isMac }) {
  const editingKeys = [
    { key: 'Mod-d', run: selectNextOccurrence, preventDefault: true },
    { key: isMac ? 'Mod-Ctrl-g' : 'Alt-F3', run: selectMatches, preventDefault: true },
    { key: 'Mod-Shift-l', run: splitSelectionIntoLines, preventDefault: true },
    { key: 'Mod-Alt-ArrowUp', run: addCursorAbove, preventDefault: true },
    { key: 'Mod-Alt-ArrowDown', run: addCursorBelow, preventDefault: true },
    { key: 'Mod-l', run: selectLine, preventDefault: true },
    { key: 'Mod-Shift-m', run: selectParentSyntax, preventDefault: true },
    { key: 'Mod-/', run: toggleComment, preventDefault: true },
    { key: 'Mod-Shift-d', run: copyLineDown, preventDefault: true },
    { key: 'Mod-Shift-k', run: deleteLine, preventDefault: true },
    { key: isMac ? 'Mod-Ctrl-ArrowUp' : 'Ctrl-Shift-ArrowUp', run: moveLineUp, preventDefault: true },
    { key: isMac ? 'Mod-Ctrl-ArrowDown' : 'Ctrl-Shift-ArrowDown', run: moveLineDown, preventDefault: true },
    { key: 'Mod-j', run: joinLines, preventDefault: true },
    { key: 'Mod-Enter', run: insertBlankLine, preventDefault: true },
    { key: 'Mod-Shift-Enter', run: insertLineAbove, preventDefault: true },
    { key: 'F5', run: sortLines, preventDefault: true },
    { key: isMac ? 'Mod-Alt-f' : 'Ctrl-h', run: openReplace, preventDefault: true },
    { key: 'F3', run: findNext, shift: findPrevious, preventDefault: true },
    { key: 'Mod-g', run: findNext, shift: findPrevious, preventDefault: true }
  ];

  return [
    comp.gutter.of(settings.lineNumbers ? [lineNumbers(), highlightActiveLineGutter(), foldGutter({
      markerDOM: (open) => {
        const s = document.createElement('span');
        s.className = 'fold-marker' + (open ? ' open' : '');
        s.innerHTML = icons.chevron;
        return s;
      }
    })] : [codeFolding()]),
    highlightSpecialChars(),
    history(),
    drawSelection({ cursorBlinkRate: 1100 }),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    syntaxTheme,
    bracketMatching(),
    comp.brackets.of(settings.autoCloseBrackets ? closeBrackets() : []),
    autocompletion({ activateOnTyping: true, icons: true }),
    rectangularSelection(),
    crosshairCursor(),
    comp.activeLine.of(settings.highlightActiveLine ? highlightActiveLine() : []),
    highlightSelectionMatches({ minSelectionLength: 2, maxMatches: 500 }),
    highlightTrailingWhitespace(),
    search({ top: true, createPanel: createFindPanel }),
    comp.tabSize.of(tabConfig(settings)),
    comp.wrap.of(settings.wordWrap ? EditorView.lineWrapping : []),
    comp.readOnly.of([]),
    comp.language.of([]),
    editorTheme,
    Prec.high(keymap.of(editingKeys)),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab]),
    EditorView.updateListener.of(onUpdate)
  ];
}

export function tabConfig(settings) {
  const unit = settings.insertSpaces ? ' '.repeat(settings.tabSize) : '\t';
  return [EditorState.tabSize.of(settings.tabSize), indentUnit.of(unit)];
}
