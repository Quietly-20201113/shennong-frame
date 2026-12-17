import type { CssNode } from 'css-tree';
import type { DocxPreviewLimits } from '../types';
import DOMPurify from 'dompurify';
import { generate, ident, List, walk } from 'css-tree';
import { createCssBudget, inspectPreviewCss } from './css-preflight';
import { DOCX_HTML_TAGS, projectPreviewCss, projectPreviewDeclarations } from './css-safe-projection';
import { assertDocxMaximum } from './docx-limits';

export const DOCX_SCOPE_CLASS = 'sn-docx-root';
function collectElements(hosts: readonly HTMLElement[], maximum: number) {
  const elements: Element[] = [];
  let nodes = 0;
  for (const host of hosts) {
    const walker = host.ownerDocument.createTreeWalker(host);
    while (walker.nextNode()) {
      assertDocxMaximum(++nodes, maximum, 'DOM nodes');
      if (walker.currentNode.nodeType === Node.ELEMENT_NODE && walker.currentNode instanceof Element)
        elements.push(walker.currentNode);
    }
  }
  return elements;
}
function createClassMap(elements: readonly Element[], styles: readonly CssNode[]) {
  const classes = new Map<string, string>();
  function add(name: string) {
    if (!classes.has(name)) classes.set(name, 'sn-c' + classes.size);
  }
  for (const element of elements)
    for (const name of element.classList) add(name);
  for (const style of styles) walk(style, (node) => {
    if (node.type === 'ClassSelector') {
      const name = ident.decode(node.name);
      if (name === 'docx' || name.startsWith('docx-') || name.startsWith('docx_')) add(name);
    }
  });
  return classes;
}
export function sanitizeDocxHosts(
  body: HTMLElement, styles: HTMLElement, limits: DocxPreviewLimits, approvedImages: ReadonlySet<string>,
) {
  const elements = collectElements([body, styles], limits.maxDomNodes);
  assertDocxMaximum(body.querySelectorAll('section.docx').length, limits.maxPages, 'pages');
  const budget = createCssBudget({
    maxCssBytes: limits.maxCssBytes, maxCssRules: limits.maxCssRules,
    maxCssDeclarations: limits.maxCssDeclarations, maxCssSelectors: limits.maxCssSelectors,
    maxCssDepth: limits.maxCssDepth, maxSelectorItems: limits.maxSelectorItems,
  });
  const sheets: CssNode[] = [];
  const inline = new Map<Element, CssNode>();
  // Scan ALL styles first, including nodes that HTML purification will subsequently remove.
  for (const element of elements) {
    if (element.localName === 'style')
      sheets.push(inspectPreviewCss(element.textContent ?? '', 'stylesheet', budget));
    const text = element.getAttribute('style');
    if (text !== null) inline.set(element, inspectPreviewCss(text, 'declarationList', budget));
  }
  const classes = createClassMap(elements, sheets);
  const css = sheets.map((sheet) => projectPreviewCss(sheet, classes)).join('');
  for (const element of elements) {
    if (element.localName === 'img') {
      const source = element.getAttribute('src') ?? '';
      if (!approvedImages.has(source)) throw new TypeError('Unapproved DOCX image');
    }
  }
  for (const element of elements) {
    if (element.localName === 'style') { element.remove(); continue; }
    const declarations = inline.get(element);
    element.removeAttribute('style');
    if (declarations) {
      const safe = projectPreviewDeclarations(declarations);
      if (safe.length) element.setAttribute('style', generate({
        type: 'DeclarationList', children: new List<CssNode>().fromArray(safe),
      }));
    }
    if (element.hasAttribute('class')) {
      const normalized = [...element.classList].map((name) => classes.get(name)).filter((name): name is string => !!name);
      element.setAttribute('class', normalized.join(' '));
    }
    for (const attribute of [...element.attributes])
      if (!['class', 'style', 'colspan', 'rowspan', 'alt', 'title', 'src'].includes(attribute.name) ||
          (attribute.name === 'src' && element.localName !== 'img')) element.removeAttribute(attribute.name);
  }
  const html = DOMPurify.sanitize(body.innerHTML, {
    ALLOWED_TAGS: DOCX_HTML_TAGS,
    ALLOWED_ATTR: ['class', 'style', 'colspan', 'rowspan', 'alt', 'title', 'src'],
    ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'a', 'svg', 'math', 'template'],
    FORBID_CONTENTS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template'],
    RETURN_TRUSTED_TYPE: false,
  });
  return { html, css, scopeClass: DOCX_SCOPE_CLASS };
}
