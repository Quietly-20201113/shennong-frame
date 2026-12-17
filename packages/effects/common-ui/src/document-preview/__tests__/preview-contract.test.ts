import { describe, expect, it } from 'vitest';

import { buildDocumentPreviewSrcdoc, resolvePreviewLimits, validatePreviewWorkbook } from '../preview-contract';

describe('document preview bounded display contract', () => {
  it('allows only positive integer tightening of each display budget', () => {
    expect(resolvePreviewLimits({ maxBytes: 1 }).maxBytes).toBe(1);
    for (const value of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 10_485_761]) {
      expect(() => resolvePreviewLimits({ maxBytes: value })).toThrow();
    }
  });

  it('validates every sheet, Unicode code point and cumulative text before display', () => {
    const limits = resolvePreviewLimits({ maxCellCharacters: 2, maxWorkbookCharacters: 3 });
    expect(() => validatePreviewWorkbook([{ name: '表一', rows: [['😀😀', '0']] }], limits)).not.toThrow();
    expect(() => validatePreviewWorkbook([{ name: '表一', rows: [['😀😀😀']] }], limits)).toThrow();
    expect(() => validatePreviewWorkbook([{ name: '表一', rows: [['aa']] }, { name: '表二', rows: [['bb']] }], limits)).toThrow();
    expect(() => validatePreviewWorkbook([{ name: '表一', rows: Array.from({ length: 1001 }, () => []) }], limits)).toThrow();
    expect(() => validatePreviewWorkbook([{ name: '表一', rows: [Array.from({ length: 101 }, () => '')] }], limits)).toThrow();
  });

  it('places the fixed CSP before sanitized content and prevents a CSS closing-tag breakout', () => {
    const html = buildDocumentPreviewSrcdoc('<p>正文</p>', 'p{font-family:"</style><script>evil()</script>"}');
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<p>正文</p>'));
    expect(html).toContain("default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'");
    expect(html).not.toContain('<script>');
    expect(html).toContain('<p>正文</p>');
  });
});
