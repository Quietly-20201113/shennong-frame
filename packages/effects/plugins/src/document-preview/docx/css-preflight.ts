import type { CssNode } from 'css-tree';
import { ident, parse, tokenize, tokenTypes, TokenStream, walk } from 'css-tree';

export type CssSafetyLimits = {
  maxCssBytes: number;
  maxCssRules: number;
  maxCssDeclarations: number;
  maxCssSelectors: number;
  maxCssDepth: number;
  maxSelectorItems: number;
};
export const DEFAULT_CSS_LIMITS: Readonly<CssSafetyLimits> = Object.freeze({
  maxCssBytes: 256 * 1024, maxCssRules: 1024, maxCssDeclarations: 8192,
  maxCssSelectors: 2048, maxCssDepth: 8, maxSelectorItems: 16,
});
export type CssBudget = {
  limits: CssSafetyLimits;
  bytes: number;
  rules: number;
  declarations: number;
  selectors: number;
};
export function createCssBudget(overrides: Partial<CssSafetyLimits> = {}): CssBudget {
  const limits = { ...DEFAULT_CSS_LIMITS };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in limits) || !Number.isSafeInteger(value) || value <= 0 ||
        value > limits[key as keyof CssSafetyLimits])
      throw new RangeError('Invalid DOCX CSS limit');
    limits[key as keyof CssSafetyLimits] = value;
  }
  return { limits, bytes: 0, rules: 0, declarations: 0, selectors: 0 };
}
export function decodeCssName(name: string) {
  return ident.decode(name).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}
function assertMaximum(value: number, maximum: number) {
  if (value > maximum) throw new RangeError('DOCX CSS budget exceeded');
}
function inspectCssTokens(css: string, maximumDepth: number) {
  const stream = new TokenStream(css, tokenize);
  const knownTypes = new Set(Object.values(tokenTypes));
  const stack: number[] = [];
  stream.forEachToken((type, start, end, index) => {
    if (!knownTypes.has(type) || type === tokenTypes.BadString || type === tokenTypes.BadUrl)
      throw new TypeError('Invalid DOCX CSS token');
    if (type === tokenTypes.Comment && !css.slice(start, end).endsWith('*/'))
      throw new TypeError('Unterminated DOCX CSS comment');
    if (type === tokenTypes.String) {
      const quoted = css.slice(start, end);
      let backslashes = 0;
      for (let cursor = quoted.length - 2; cursor >= 0 && quoted[cursor] === '\\'; cursor--)
        backslashes++;
      if (quoted.length < 2 || quoted[0] !== quoted.at(-1) || backslashes % 2)
        throw new TypeError('Unterminated DOCX CSS string');
    }
    if (stream.isBlockOpenerTokenType(type)) {
      const pair = stream.getBlockTokenPairIndex(index);
      if (pair <= index) throw new TypeError('Unclosed DOCX CSS block');
      stack.push(pair);
      assertMaximum(stack.length, maximumDepth);
    } else if (stream.isBlockCloserTokenType(type)) {
      if (stack.pop() !== index || stream.getBlockTokenPairIndex(index) < 0)
        throw new TypeError('Mismatched DOCX CSS block');
    }
  });
  if (stack.length) throw new TypeError('Unclosed DOCX CSS block');
}
const ALLOWED_AST = new Set([
  'StyleSheet', 'Rule', 'Block', 'DeclarationList', 'Declaration', 'Value', 'SelectorList', 'Selector',
  'TypeSelector', 'ClassSelector', 'IdSelector', 'AttributeSelector',
  'PseudoClassSelector', 'PseudoElementSelector', 'Combinator',
  'Function', 'Identifier', 'Number', 'Dimension', 'Percentage', 'String',
  'Hash', 'Operator', 'Parentheses', 'Brackets', 'Ratio', 'AnPlusB', 'Nth', 'UnicodeRange',
]);
const DANGEROUS_FUNCTIONS = new Set([
  'url', 'expression', 'image-set', '-webkit-image-set', 'src', 'paint', 'element', '-moz-element',
]);
const DANGEROUS_PROPERTIES = new Set(['behavior', '-ms-behavior', '-moz-binding']);
export function inspectPreviewCss(
  css: string,
  context: 'stylesheet' | 'declarationList',
  budget: CssBudget,
): CssNode {
  budget.bytes += new TextEncoder().encode(css).length;
  assertMaximum(budget.bytes, budget.limits.maxCssBytes);
  inspectCssTokens(css, budget.limits.maxCssDepth);
  let recovered = false;
  const ast = parse(css, {
    context, parseValue: true, parseRulePrelude: true,
    parseAtrulePrelude: true, parseCustomProperty: true,
    onParseError() { recovered = true; },
  });
  if (recovered) throw new TypeError('Recovered DOCX CSS syntax is unsupported');
  let depth = 0;
  walk(ast, { enter(node: CssNode) {
    assertMaximum(++depth, budget.limits.maxCssDepth);
    if (!ALLOWED_AST.has(node.type)) throw new TypeError('Unsafe DOCX CSS structure');
    if (node.type === 'Function' && DANGEROUS_FUNCTIONS.has(decodeCssName(node.name)))
      throw new TypeError('DOCX CSS resource or executable content');
    if (node.type === 'Declaration') {
      if (DANGEROUS_PROPERTIES.has(decodeCssName(node.property)))
        throw new TypeError('DOCX CSS executable property');
      assertMaximum(++budget.declarations, budget.limits.maxCssDeclarations);
    }
    if (node.type === 'Rule') assertMaximum(++budget.rules, budget.limits.maxCssRules);
    if (node.type === 'Selector') {
      assertMaximum(++budget.selectors, budget.limits.maxCssSelectors);
      assertMaximum(node.children.toArray().filter((child) => child.type !== 'Combinator').length, budget.limits.maxSelectorItems);
    }
  }, leave() { depth--; } });
  return ast;
}
