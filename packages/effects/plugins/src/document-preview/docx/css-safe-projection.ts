import type { CssNode, Declaration, Selector } from 'css-tree';
import { generate, ident, List } from 'css-tree';
import { decodeCssName } from './css-preflight';
import { expandSafeDeclaration } from './css-values';

export const DOCX_HTML_TAGS = [
  'section', 'article', 'header', 'footer', 'p', 'span', 'div', 'table', 'thead',
  'tbody', 'tfoot', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'img',
];
const ELEMENTS = new Set(DOCX_HTML_TAGS);
export function projectPreviewDeclarations(ast: CssNode): Declaration[] {
  if (ast.type !== 'DeclarationList' && ast.type !== 'Block') throw new TypeError('Invalid DOCX declaration context');
  return ast.children.toArray().flatMap((node) => {
    if (node.type !== 'Declaration') throw new TypeError('Unsupported DOCX declaration');
    return expandSafeDeclaration(node);
  });
}
function projectSelector(selector: Selector, classes: ReadonlyMap<string, string>): Selector | null {
  const children = new List<CssNode>();
  let discard = false;
  let hasAnchor = false;
  for (const node of selector.children) {
    if (node.type === 'ClassSelector') {
      const normalized = classes.get(ident.decode(node.name));
      if (!normalized) throw new TypeError('DOCX CSS selector escapes owned scope');
      children.appendData({ type: 'ClassSelector', name: normalized });
      hasAnchor = true;
    } else if (node.type === 'TypeSelector') {
      const name = decodeCssName(node.name);
      if (['html', 'body'].includes(name) || name.includes('|')) throw new TypeError('DOCX CSS selector escapes owned scope');
      if (!ELEMENTS.has(name)) discard = true;
      else children.appendData({ type: 'TypeSelector', name });
    } else if (node.type === 'Combinator') {
      if (![' ', '>'].includes(node.name)) discard = true;
      else children.appendData({ type: 'Combinator', name: node.name });
    } else if (node.type === 'PseudoClassSelector' || node.type === 'PseudoElementSelector') {
      const name = decodeCssName(node.name);
      if (name === 'root') throw new TypeError('DOCX CSS root selector is forbidden');
      if (name !== 'before' || node.children) throw new TypeError('Unsupported DOCX CSS selector');
      discard = true;
    } else throw new TypeError('Unproved DOCX CSS selector scope');
  }
  if (discard) {
    if (!hasAnchor) throw new TypeError('Unproved DOCX CSS selector scope');
    return null;
  }
  const scoped = new List<CssNode>();
  scoped.appendData({ type: 'ClassSelector', name: 'sn-docx-root' });
  scoped.appendData({ type: 'Combinator', name: ' ' });
  scoped.appendList(children);
  return { type: 'Selector', children: scoped };
}
export function projectPreviewCss(ast: CssNode, classes: ReadonlyMap<string, string>) {
  if (ast.type !== 'StyleSheet') throw new TypeError('Invalid DOCX stylesheet context');
  const rules = new List<CssNode>();
  for (const node of ast.children) {
    if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') throw new TypeError('Unsupported DOCX CSS rule');
    const declarations = projectPreviewDeclarations(node.block);
    const selectors = new List<CssNode>();
    for (const selector of node.prelude.children) {
      if (selector.type !== 'Selector') throw new TypeError('Unsupported DOCX CSS selector');
      const projected = projectSelector(selector, classes);
      if (projected) selectors.appendData(projected);
    }
    if (selectors.size && declarations.length) rules.appendData({
      type: 'Rule', prelude: { type: 'SelectorList', children: selectors },
      block: { type: 'Block', children: new List<CssNode>().fromArray(declarations) },
    });
  }
  return generate({ type: 'StyleSheet', children: rules });
}
