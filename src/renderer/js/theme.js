// "Brainbox Night" / "Brainbox Day": one editor theme driven by CSS custom
// properties, so switching light and dark only swaps variables on <html>.
import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

export const editorTheme = EditorView.theme({
  '&': { color: 'var(--ink)', backgroundColor: 'var(--bg)', height: '100%' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--code-size)',
    lineHeight: 'var(--code-lh)',
    fontVariantLigatures: 'var(--code-ligatures)',
    fontFeatureSettings: 'var(--code-features)'
  },
  '.cm-content': { caretColor: 'var(--brand)', padding: '10px 0 40vh' },
  '.cm-line': { padding: '0 16px 0 6px' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--brand)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--selection) !important' },
  '.cm-selectionMatch': { backgroundColor: 'var(--match)', borderRadius: '2px' },
  '.cm-searchMatch': { backgroundColor: 'var(--search-match)', outline: '1px solid var(--search-match-border)', borderRadius: '2px' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--search-match-active)', outline: '1px solid var(--brand)' },
  '.cm-activeLine': { backgroundColor: 'var(--line-highlight)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--line-highlight)', color: 'var(--ink-muted)' },
  '.cm-gutters': { backgroundColor: 'var(--bg)', color: 'var(--ink-faint)', border: 'none', fontFamily: 'var(--font-mono)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 18px', minWidth: '44px', fontSize: 'calc(var(--code-size) - 1px)' },
  '.cm-foldGutter .cm-gutterElement': { padding: '0 4px', color: 'var(--ink-faint)', cursor: 'pointer', opacity: '0', transition: 'opacity .15s' },
  '.cm-gutters:hover .cm-foldGutter .cm-gutterElement': { opacity: '1' },
  '.cm-foldPlaceholder': { background: 'var(--surface-overlay)', border: '1px solid var(--line)', color: 'var(--ink-muted)', borderRadius: '3px', padding: '0 6px', margin: '0 4px' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--brand)', borderRadius: '2px', color: 'inherit' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--danger)' },
  '.cm-tooltip': { background: 'var(--surface-overlay)', border: '1px solid var(--line)', borderRadius: '6px', color: 'var(--ink)', boxShadow: 'var(--shadow-float)', overflow: 'hidden' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: '13px', maxHeight: '16em', padding: '4px' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px !important', borderRadius: '4px', lineHeight: '20px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: 'var(--selection)', color: 'var(--ink)' },
  '.cm-completionIcon': { opacity: '.6', width: '1.2em' },
  '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--brand)', fontWeight: '600' },
  '.cm-panels': { backgroundColor: 'var(--surface-raised)', color: 'var(--ink)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--line)' },
  '.cm-placeholder': { color: 'var(--ink-faint)' },
  '.cm-highlightSpace': { backgroundImage: 'radial-gradient(circle at 50% 55%, var(--ink-faint) 11%, transparent 5%)' },
  '.cm-trailingSpace': { backgroundColor: 'var(--danger-soft)' },
  '.cm-indent-guide': {},
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller::-webkit-scrollbar': { width: '12px', height: '12px' }
}, { dark: true });

export const highlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], color: 'var(--syntax-keyword)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.macroName], color: 'var(--syntax-function)' },
  { tag: [t.definition(t.function(t.variableName)), t.definition(t.propertyName)], color: 'var(--syntax-function)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character, t.attributeValue, t.docString], color: 'var(--syntax-string)' },
  { tag: [t.number, t.bool, t.null, t.atom, t.constant(t.name), t.standard(t.name), t.unit, t.escape], color: 'var(--syntax-number)' },
  { tag: [t.typeName, t.className, t.namespace, t.tagName, t.definition(t.typeName), t.annotation], color: 'var(--syntax-type)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket, t.angleBracket, t.squareBracket, t.paren, t.brace, t.derefOperator], color: 'var(--syntax-operator)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--syntax-property)' },
  { tag: [t.self, t.special(t.variableName)], color: 'var(--syntax-keyword)', fontStyle: 'italic' },
  { tag: [t.variableName, t.name], color: 'var(--ink)' },
  { tag: t.heading, color: 'var(--syntax-function)', fontWeight: '700' },
  { tag: [t.heading1], fontSize: '1.15em' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--syntax-type)', textDecoration: 'underline' },
  { tag: [t.meta, t.processingInstruction], color: 'var(--syntax-comment)' },
  { tag: t.invalid, color: 'var(--danger)' },
  { tag: [t.inserted], color: 'var(--success)' },
  { tag: [t.deleted], color: 'var(--danger)' },
  { tag: [t.changed], color: 'var(--warning)' }
]);

export const syntaxTheme = syntaxHighlighting(highlightStyle);

// Colour lookup for the minimap, resolved from the current CSS variables.
export function resolveVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
