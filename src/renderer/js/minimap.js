// Code overview on the right edge: each character is a 1px block coloured by its
// syntax scope. Click or drag to scroll. Only the rows on screen are drawn.
import { syntaxTree } from '@codemirror/language';
import { highlightTree, tagHighlighter, tags as t } from '@lezer/highlight';
import { resolveVar } from './theme.js';

const mapHighlighter = tagHighlighter([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword, t.modifier, t.operatorKeyword], class: '--syntax-keyword' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.heading], class: '--syntax-function' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], class: '--syntax-string' },
  { tag: [t.number, t.bool, t.null, t.atom, t.constant(t.name)], class: '--syntax-number' },
  { tag: [t.typeName, t.className, t.tagName, t.namespace], class: '--syntax-type' },
  { tag: [t.comment, t.lineComment, t.blockComment], class: '--syntax-comment' },
  { tag: [t.attributeName, t.propertyName], class: '--syntax-property' },
  { tag: [t.operator, t.punctuation, t.bracket, t.paren, t.brace, t.squareBracket], class: '--syntax-operator' }
]);

const ROW = 3;      // px per line
const CHAR = 1.35;  // px per character
const PAD = 8;

export class Minimap {
  constructor(host) {
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.slider = document.createElement('div');
    this.slider.className = 'minimap-slider';
    host.append(this.canvas, this.slider);
    this.ctx = this.canvas.getContext('2d');
    this.view = null;
    this.colors = {};
    this.frame = 0;
    this.dragging = null;

    host.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', () => { this.dragging = null; this.host.classList.remove('dragging'); });
    host.addEventListener('wheel', (e) => { if (this.view) this.view.scrollDOM.scrollTop += e.deltaY; }, { passive: true });
    new ResizeObserver(() => this.schedule()).observe(host);
  }

  attach(view) {
    this.view = view;
    view.scrollDOM.addEventListener('scroll', () => this.schedule(), { passive: true });
    this.schedule();
  }

  refreshColors() {
    this.colors = {};
    for (const v of ['--ink', '--ink-muted', '--syntax-keyword', '--syntax-function', '--syntax-string', '--syntax-number', '--syntax-type', '--syntax-comment', '--syntax-property', '--syntax-operator', '--brand']) {
      this.colors[v] = resolveVar(v);
    }
    this.schedule();
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  }

  // Geometry shared by drawing and mouse handling.
  metrics() {
    const view = this.view;
    const H = this.host.clientHeight;
    const lines = view.state.doc.lines;
    const total = lines * ROW + PAD * 2;
    const sd = view.scrollDOM;
    const maxScroll = Math.max(1, sd.scrollHeight - sd.clientHeight);
    const frac = Math.min(1, sd.scrollTop / maxScroll);
    const offset = total > H ? frac * (total - H) : 0;
    const lh = view.defaultLineHeight || 20;
    const firstLine = Math.floor(sd.scrollTop / lh);
    const visLines = Math.ceil(sd.clientHeight / lh);
    return { H, lines, total, offset, firstLine, visLines, lh, maxScroll };
  }

  draw() {
    const view = this.view;
    if (!view || !this.host.clientWidth) return;
    if (!this.colors['--ink']) this.refreshColors();
    const dpr = window.devicePixelRatio || 1;
    const W = this.host.clientWidth;
    const m = this.metrics();
    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(m.H * dpr)) {
      this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(m.H * dpr);
      this.canvas.style.width = W + 'px'; this.canvas.style.height = m.H + 'px';
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, m.H);

    const doc = view.state.doc;
    const first = Math.max(1, Math.floor((m.offset - PAD) / ROW) + 1);
    const last = Math.min(doc.lines, Math.ceil((m.offset + m.H) / ROW) + 1);
    if (first > last) return;
    const from = doc.line(first).from;
    const to = doc.line(last).to;

    // Collect colour spans for the visible slice of the document.
    const spans = [];
    const tree = syntaxTree(view.state);
    highlightTree(tree, mapHighlighter, (f, tt, cls) => spans.push([f, tt, cls.split(' ')[0]]), from, to);
    let si = 0;
    const tabSize = view.state.tabSize;
    const maxCols = Math.floor((W - 6) / CHAR);

    for (let n = first; n <= last; n++) {
      const line = doc.line(n);
      const y = PAD + (n - 1) * ROW - m.offset;
      let col = 0, runStart = -1, runColor = null;
      const flush = (endCol) => {
        if (runStart >= 0 && runColor) {
          ctx.fillStyle = runColor;
          ctx.fillRect(4 + runStart * CHAR, y, Math.max(1, (Math.min(endCol, maxCols) - runStart) * CHAR - 0.3), ROW - 1);
        }
        runStart = -1;
      };
      const text = line.text.length > 400 ? line.text.slice(0, 400) : line.text;
      for (let i = 0; i < text.length && col < maxCols; i++) {
        const pos = line.from + i;
        while (si < spans.length && spans[si][1] <= pos) si++;
        const ch = text.charCodeAt(i);
        if (ch === 32 || ch === 9) {
          flush(col);
          col += ch === 9 ? tabSize - (col % tabSize) : 1;
          continue;
        }
        const span = spans[si] && spans[si][0] <= pos ? spans[si][2] : '--ink';
        const color = this.colors[span] || this.colors['--ink'];
        if (color !== runColor) { flush(col); runStart = col; runColor = color; }
        else if (runStart < 0) runStart = col;
        col++;
      }
      flush(col);
    }
    ctx.globalAlpha = 1;

    // Visible-region slider.
    const top = PAD + m.firstLine * ROW - m.offset;
    this.slider.style.transform = `translateY(${Math.max(0, top)}px)`;
    this.slider.style.height = Math.max(12, m.visLines * ROW) + 'px';
  }

  lineAtY(y) {
    const m = this.metrics();
    return Math.max(0, Math.min(m.lines - 1, Math.floor((y + m.offset - PAD) / ROW)));
  }

  onDown(e) {
    if (!this.view || e.button !== 0) return;
    e.preventDefault();
    const rect = this.host.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const m = this.metrics();
    const sliderTop = PAD + m.firstLine * ROW - m.offset;
    const sliderH = m.visLines * ROW;
    if (y >= sliderTop && y <= sliderTop + sliderH) {
      this.dragging = { startY: e.clientY, startScroll: this.view.scrollDOM.scrollTop };
    } else {
      // Jump so the clicked line is centred, then allow dragging from there.
      const line = this.lineAtY(y);
      const target = line * m.lh - this.view.scrollDOM.clientHeight / 2;
      this.view.scrollDOM.scrollTop = Math.max(0, target);
      this.dragging = { startY: e.clientY, startScroll: this.view.scrollDOM.scrollTop };
    }
    this.host.classList.add('dragging');
  }

  onMove(e) {
    if (!this.dragging || !this.view) return;
    const m = this.metrics();
    const dy = e.clientY - this.dragging.startY;
    // Map slider movement to document scroll.
    const mapRange = Math.min(m.total, m.H) - m.visLines * ROW;
    const ratio = mapRange > 0 ? m.maxScroll / mapRange : 1;
    this.view.scrollDOM.scrollTop = this.dragging.startScroll + dy * ratio;
  }
}
