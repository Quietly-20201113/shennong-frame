import type { CssNode, Declaration } from 'css-tree';
import { List, string as cssString } from 'css-tree';
import { decodeCssName } from './css-preflight';

const POINT_PX = 96 / 72;
const LENGTH_FACTORS: Readonly<Record<string, number>> = { px: 1, pt: POINT_PX, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
const COLOR_WORDS = new Set('transparent black white red green blue yellow gray silver maroon purple fuchsia lime olive navy teal aqua'.split(' '));
const ENUM_VALUES: Readonly<Record<string, string[]>> = {
  'font-style': ['normal', 'italic', 'oblique'],
  'text-align': ['left', 'center', 'right', 'justify'],
  'text-decoration': ['none', 'underline', 'line-through'],
  'white-space': ['normal', 'pre', 'pre-wrap', 'nowrap'],
  'overflow-wrap': ['normal', 'break-word', 'anywhere'],
  'vertical-align': ['top', 'middle', 'bottom', 'baseline'],
  'border-collapse': ['collapse', 'separate'], 'table-layout': ['auto', 'fixed'],
  'list-style-type': ['none', 'disc', 'circle', 'square', 'decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'],
};
const BORDER_STYLES = ['none', 'solid', 'dashed', 'dotted', 'double'];
const identifier = (name: string): CssNode => ({ type: 'Identifier', name });
const numeric = (value: number): CssNode => ({ type: 'Number', value: String(value) });
function finiteValue(node: CssNode): number | null {
  if (!['Number', 'Percentage', 'Dimension'].includes(node.type) || !('value' in node)) return null;
  const value = Number(node.value);
  return Number.isFinite(value) ? value : null;
}
function safeColor(node: CssNode): CssNode | null {
  if (node.type === 'Identifier') {
    const name = decodeCssName(node.name);
    return COLOR_WORDS.has(name) ? identifier(name) : null;
  }
  if (node.type === 'Hash') return /^(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(node.value)
    ? { type: 'Hash', value: node.value.toLowerCase() } : null;
  if (node.type !== 'Function') return null;
  const name = decodeCssName(node.name);
  if (!['rgb', 'rgba', 'hsl', 'hsla'].includes(name)) return null;
  const tokens = node.children.toArray();
  const arguments_: CssNode[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (index % 2) {
      if (token.type !== 'Operator' || token.value !== ',') return null;
    } else arguments_.push(token);
  }
  const hasAlpha = name.endsWith('a');
  if (arguments_.length !== (hasAlpha ? 4 : 3) || tokens.length !== arguments_.length * 2 - 1) return null;
  const children = new List<CssNode>();
  for (let index = 0; index < arguments_.length; index++) {
    const token = arguments_[index]!;
    const value = finiteValue(token);
    if (value === null || value < 0) return null;
    if (index === 3) {
      if (token.type !== 'Number' || value > 1) return null;
    } else if (name.startsWith('rgb')) {
      if (token.type === 'Percentage' ? value > 100 : token.type !== 'Number' || value > 255) return null;
    } else if (index === 0) {
      if ((token.type !== 'Number' && !(token.type === 'Dimension' && decodeCssName(token.unit) === 'deg')) || value > 360) return null;
    } else if (token.type !== 'Percentage' || value > 100) return null;
    if (index) children.appendData({ type: 'Operator', value: ',' });
    children.appendData(token.type === 'Dimension' ? { type: 'Dimension', value: String(value), unit: 'deg' } :
      token.type === 'Percentage' ? { type: 'Percentage', value: String(value) } : numeric(value));
  }
  return { type: 'Function', name, children };
}
function safeLength(property: string, node: CssNode): CssNode | null {
  if (node.type === 'Identifier') {
    const name = decodeCssName(node.name);
    if ((['width', 'height'].includes(property) && name === 'auto') ||
        (['max-width', 'max-height'].includes(property) && name === 'none')) return identifier(name);
    return null;
  }
  const value = finiteValue(node);
  if (value === null || value < 0) return null;
  if (node.type === 'Number') return value === 0 && property !== 'font-size' ? numeric(0) : null;
  if (node.type === 'Percentage') return /^(?:min-|max-)?(?:width|height)$/.test(property) && value <= 100
    ? { type: 'Percentage', value: String(value) } : null;
  if (node.type !== 'Dimension') return null;
  const unit = decodeCssName(node.unit);
  const factor = LENGTH_FACTORS[unit];
  if (!factor) return null;
  const pixels = value * factor;
  const maximum = property.startsWith('border-') ? 4 :
    /^(margin|padding)-/.test(property) ? 192 : 4096;
  if (property === 'font-size') {
    if (pixels < 8 * POINT_PX || pixels > 72 * POINT_PX) return null;
  } else if (pixels > maximum) return null;
  return { type: 'Dimension', value: String(value), unit };
}
function fontFamily(tokens: CssNode[]): CssNode[] | null {
  const output: CssNode[] = [];
  let part: string[] = [];
  let count = 0;
  const flush = () => {
    const name = part.join(' ');
    if (!name || Array.from(name).length > 128 || ++count > 8) return false;
    if (output.length) output.push({ type: 'Operator', value: ',' });
    output.push({ type: 'String', value: cssString.decode(cssString.encode(name)) });
    part = [];
    return true;
  };
  for (const token of tokens) {
    if (token.type === 'Operator' && token.value === ',') { if (!flush()) return null; }
    else if (token.type === 'String' && part.length === 0) part.push(token.value);
    else if (token.type === 'Identifier') part.push(decodeCssName(token.name));
    else return null;
  }
  return flush() ? output : null;
}
export function createSafeDeclaration(property: string, tokens: CssNode[]): Declaration | null {
  let values: CssNode[] | null = null;
  const single = tokens.length === 1 ? tokens[0]! : null;
  if (property === 'font-family') values = fontFamily(tokens);
  else if (single) {
    let value: CssNode | null = null;
    if (property === 'color' || property === 'background-color' || /^border-(top|right|bottom|left)-color$/.test(property)) value = safeColor(single);
    else if (/^(?:(?:min-|max-)?(?:width|height)|font-size|(?:margin|padding)-(?:top|right|bottom|left)|border-(?:top|right|bottom|left)-width)$/.test(property)) value = safeLength(property, single);
    else if (property === 'font-weight') {
      const number = finiteValue(single);
      if (single.type === 'Identifier' && ['normal', 'bold'].includes(decodeCssName(single.name))) value = identifier(decodeCssName(single.name));
      else if (single.type === 'Number' && number !== null && number >= 100 && number <= 900 && number % 100 === 0) value = numeric(number);
    } else if (property === 'line-height') {
      const number = finiteValue(single);
      if (single.type === 'Identifier' && decodeCssName(single.name) === 'normal') value = identifier('normal');
      else if (single.type === 'Number' && number !== null && number >= 0.8 && number <= 3) value = numeric(number);
    } else if (single.type === 'Identifier') {
      const name = decodeCssName(single.name);
      const allowed = /^border-(top|right|bottom|left)-style$/.test(property) ? BORDER_STYLES : ENUM_VALUES[property];
      if (allowed?.includes(name)) value = identifier(name);
    }
    if (value) values = [value];
  }
  return values?.length ? { type: 'Declaration', property, important: false,
    value: { type: 'Value', children: new List<CssNode>().fromArray(values) } } : null;
}
export function expandSafeDeclaration(declaration: Declaration): Declaration[] {
  if (declaration.important || declaration.value.type !== 'Value') return [];
  const property = decodeCssName(declaration.property);
  const tokens = declaration.value.children.toArray();
  const direct = createSafeDeclaration(property, tokens);
  if (direct) return [direct];
  const sides = ['top', 'right', 'bottom', 'left'];
  if (/^(margin|padding|border-(?:width|style|color))$/.test(property) && tokens.length >= 1 && tokens.length <= 4) {
    const values = [tokens[0], tokens[1] ?? tokens[0], tokens[2] ?? tokens[0], tokens[3] ?? tokens[1] ?? tokens[0]];
    return sides.flatMap((side, index) => {
      const name = property.startsWith('border-') ? 'border-' + side + '-' + property.slice(7) : property + '-' + side;
      const value = createSafeDeclaration(name, [values[index]!]);
      return value ? [value] : [];
    });
  }
  if (/^border(?:-(?:top|right|bottom|left))?$/.test(property) && tokens.length <= 3) {
    const selected: Record<string, CssNode> = {};
    for (const token of tokens) {
      const kind = ['width', 'style', 'color'].find((part) =>
        !selected[part] && createSafeDeclaration('border-top-' + part, [token]));
      if (!kind) return [];
      selected[kind] = token;
    }
    return (property === 'border' ? sides : [property.slice(7)]).flatMap((side) =>
      Object.entries(selected).flatMap(([kind, token]) => {
        const value = createSafeDeclaration('border-' + side + '-' + kind, [token]);
        return value ? [value] : [];
      }));
  }
  return [];
}
