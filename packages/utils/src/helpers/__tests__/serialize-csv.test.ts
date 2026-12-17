import { describe, expect, it } from 'vitest';

import { serializeCsv } from '../serialize-csv';

describe('serializeCsv', () => {
  it('preserves Chinese, quotes, commas, line breaks and scalar values', () => {
    expect(serializeCsv([
      ['名称', '值'],
      ['甲,"乙"\n丙', 0, false, null, undefined],
    ])).toBe('\uFEFF"名称","值"\r\n"甲,""乙""\n丙","0","false","",""');
  });

  it('supports empty exports and readonly input without mutation', () => {
    const rows = Object.freeze([Object.freeze(['值', -20] as const)]);
    expect(serializeCsv(rows)).toBe('\uFEFF"值","-20"');
    expect(serializeCsv([])).toBe('\uFEFF');
    expect(rows[0]).toEqual(['值', -20]);
  });

  it.each(['=1+1', '+SUM(A1)', '@SUM(A1)', '-2+3', '-1+HYPERLINK("evil")', '  =1', '\uFEFF=1', '\t=1', '\r=1', '\n=1', '\u0000=1', ' \t@1', '\t普通文字', '\t-20'])('neutralizes unsafe text %j', (value) => {
    expect(serializeCsv([[value]])).toBe(`\uFEFF"'${value.replaceAll('"', '""')}"`);
  });

  it.each(['-20', '-20.00', '-1,000.50', ' -20', '普通文字', '编号-20', 'a\tb', 'a\nb'])('preserves legitimate values %j', (value) => {
    expect(serializeCsv([[value]])).toBe(`\uFEFF"${value}"`);
  });

  it.each(['-1,2', '-1,000+2', '-1e3', '-20 '])('does not mistake arbitrary negative-prefixed text for a number %j', (value) => {
    expect(serializeCsv([[value]])).toBe(`\uFEFF"'${value}"`);
  });
});
