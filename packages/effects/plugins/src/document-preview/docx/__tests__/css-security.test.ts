import { describe, expect, it } from 'vitest';
import { createCssBudget, inspectPreviewCss } from '../css-preflight';
import { projectPreviewCss } from '../css-safe-projection';

const inspect = (text: string, inline = false) =>
  inspectPreviewCss(text, inline ? 'declarationList' : 'stylesheet', createCssBudget());
const project = (text: string) =>
  projectPreviewCss(inspect(text), new Map([['docx', 'sn-c0'], ['docx-wrapper', 'sn-c1']]));

describe('DOCX CSS full-source security', () => {
  it.each([
    '.docx{color:red', '.docx{width:calc(1px}', '.docx{/* unfinished',
    '.docx{font-family:"Arial}', '.docx{color:rgb(1,2))}',
    '.docx{background:url(https://host/image)}',
    '.docx{unknown:u\\72l("https://host")}',
    '.docx{--custom:URL(data:image/png;base64,AA)}',
    '.docx:before{content:url("https://host")}',
    '.docx{width:\\65xpression(alert(1))}',
    '.docx{b\\65havior:url("x")}',
    '@\\69mport "https://host";',
    '@media screen{.docx{color:red}}',
    '.docx{background:IMAGE-SET("x" 1x)}',
  ])('rejects dangerous or incomplete CSS before projection: %s', (text) => {
    expect(() => inspect(text)).toThrow();
  });
  it('rejects unterminated inline string despite parser tolerance', () => {
    expect(() => inspect('font-family:"Arial', true)).toThrow();
  });
  it('counts discarded styles in the cumulative byte budget', () => {
    const budget = createCssBudget({ maxCssBytes: 24 });
    inspectPreviewCss('.docx{unknown:1}', 'stylesheet', budget);
    expect(() => inspectPreviewCss('.docx{color:red}', 'stylesheet', budget)).toThrow(/budget/i);
  });
  it('retains safe counter AST until projection then removes numbering rules', () => {
    expect(project('.docx:before{content:counter(item)}.docx{color:red}')).toContain('color:red');
    expect(project('.docx:before{content:counter(item)}')).toBe('');
  });
  it.each(['html', 'body', ':root', '#escape', '[href]', '.outside'])(
    'rejects selectors whose scope cannot be proved: %s', (selector) => {
      expect(() => project(selector + '{color:red}')).toThrow();
    },
  );
  it('scopes normalized classes and preserves table padding, font and border', () => {
    const output = project('.docx table>tbody td{padding:2pt 4px;border:1px solid #123;font-size:12pt;color:rgb(1,2,3)}');
    expect(output).toContain('.sn-docx-root .sn-c0 table>tbody td');
    expect(output).toContain('padding-left:4px');
    expect(output).toContain('border-top-width:1px');
    expect(output).toContain('font-size:12pt');
    expect(output).not.toContain('.docx ');
  });
  it('drops unsupported ordinary layout and functions, not text', () => {
    const output = project('.docx{position:relative;z-index:1;transform:rotate(1deg);width:calc(1px);color:red}');
    expect(output).toContain('color:red');
    expect(output).not.toMatch(/position|z-index|transform|calc/);
  });
  it('enforces exact numeric boundaries without allowing global or important values', () => {
    const output = project('.docx{width:4096px;padding-left:192px;border-top-width:4px;font-size:72pt;line-height:3;color:red!important;height:4097px;margin-right:193px}');
    expect(output).toContain('width:4096px');
    expect(output).toContain('padding-left:192px');
    expect(output).toContain('border-top-width:4px');
    expect(output).not.toMatch(/(?:^|[;{])(?:height|margin-right|color):|!important/);
  });
  it('drops percentage spacing longhands before they bypass the absolute limit', () => {
    for (const prefix of ['margin', 'padding']) {
      for (const side of ['top', 'right', 'bottom', 'left']) {
        for (const value of ['0%', '100%']) {
          expect(project(`.docx{${prefix}-${side}:${value};width:4096px}`)).toBe('.sn-docx-root .sn-c0{width:4096px}');
        }
      }
    }
  });
  it('drops percentage spacing shorthands instead of expanding unsafe sides', () => {
    for (const spacing of ['margin', 'padding']) {
      for (const value of ['0%', '100%', '0% 100%', '100% 0% 100% 0%']) {
        expect(project(`.docx{${spacing}:${value}}`)).toBe('');
      }
    }
  });
  it('retains bounded absolute sides but drops percentage sides in mixed spacing', () => {
    const output = project('.docx{padding:0 100% 192px 0%;margin:192px 0% 0 100%}');
    expect(output).toContain('padding-top:0');
    expect(output).toContain('padding-bottom:192px');
    expect(output).toContain('margin-top:192px');
    expect(output).toContain('margin-bottom:0');
    expect(output).not.toMatch(/(?:margin|padding)-(?:left|right):|%/);
  });
  it('preserves zero and hundred percent for width and height dimensions', () => {
    for (const property of ['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height']) {
      for (const value of ['0%', '100%']) {
        expect(project(`.docx{${property}:${value}}`)).toContain(`${property}:${value}`);
      }
      expect(project(`.docx{${property}:101%}`)).toBe('');
    }
  });
  it('preserves spacing zero and 192px boundaries for longhands and shorthands', () => {
    for (const spacing of ['margin', 'padding']) {
      for (const value of ['0', '0px', '192px']) {
        for (const side of ['top', 'right', 'bottom', 'left']) {
          expect(project(`.docx{${spacing}-${side}:${value}}`)).toContain(`${spacing}-${side}:${value}`);
          expect(project(`.docx{${spacing}:${value}}`)).toContain(`${spacing}-${side}:${value}`);
          expect(project(`.docx{${spacing}-${side}:193px}`)).toBe('');
        }
      }
      expect(project(`.docx{${spacing}:193px}`)).toBe('');
    }
  });
  it('rejects too-deep tokens before recursive AST parsing', () => {
    expect(() => inspect('.docx{unknown:' + 'f('.repeat(9) + '1' + ')'.repeat(9) + '}')).toThrow(/depth|budget/i);
  });
  it('rejects excessive AST depth even when token nesting alone remains below eight', () => {
    expect(() => inspect('.docx{unknown:f(f(f(1)))}')).toThrow(/budget/i);
  });
  it('counts sixteen simple selector items, not their descendant combinators', () => {
    const selector = Array(16).fill('.docx').join(' ');
    expect(() => inspect(selector + '{color:red}')).not.toThrow();
    expect(() => inspect(selector + ' .docx{color:red}')).toThrow(/budget/i);
  });
  it.each([
    ['maxCssRules', '.docx{color:red}', '.docx{color:blue}'],
    ['maxCssDeclarations', '.docx{unknown:1}', '.docx{color:red}'],
    ['maxCssSelectors', '.docx{color:red}', '.docx{color:blue}'],
  ] as const)('counts cumulative %s even for discarded output', (key, first, second) => {
    const budget = createCssBudget({ [key]: 1 });
    expect(() => inspectPreviewCss(first, 'stylesheet', budget)).not.toThrow();
    expect(() => inspectPreviewCss(second, 'stylesheet', budget)).toThrow(/budget/i);
  });
  it('uses UTF-8 byte counts rather than JavaScript string lengths at the exact boundary', () => {
    const css = '.docx{font-family:"神农"}';
    const length = new TextEncoder().encode(css).length;
    expect(() => inspectPreviewCss(css, 'stylesheet', createCssBudget({ maxCssBytes: length }))).not.toThrow();
    expect(() => inspectPreviewCss(css, 'stylesheet', createCssBudget({ maxCssBytes: length - 1 }))).toThrow(/budget/i);
  });
});
