import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { generateXlsxWorkbook, XLSX_MIME_TYPE } from '../generate-xlsx-workbook';
import { readXlsxWorkbook } from '../read-xlsx-workbook';

describe('neutral XLSX generation', () => {
  it('round trips AA+ columns, XML, formula-like text, zero, false and UTC dates', async () => {
    const row = Array.from({ length: 33 }, (_, index) => String(index));
    const values = ['0001', '=HYPERLINK("https://invalid")', '<&>"\'\n ', 0, false, null, new Date('1900-01-01T00:00:00Z'), new Date('2026-10-20T06:12:00Z')];
    const blob = await generateXlsxWorkbook({ sheets: [{ name: 'A & B', rows: [row, values], widths: [24] }, { name: '第二表', rows: [['同名', '同名']] }] });
    expect(blob.type).toBe(XLSX_MIME_TYPE);
    const bytes = await blob.arrayBuffer();
    const files = unzipSync(new Uint8Array(bytes));
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(xml).toContain('r="AG1"');
    expect(xml).not.toContain('<f>');
    expect(xml).toContain('width="24"');
    const result = await readXlsxWorkbook(bytes);
    expect(result.sheets.map((sheet) => sheet.name)).toEqual(['A & B', '第二表']);
    expect(result.sheets[0]?.rows[0]).toEqual(row);
    expect(result.sheets[0]?.rows[1]?.slice(0, values.length)).toEqual(values);
    expect(result.sheets[1]?.rows).toEqual([['同名', '同名']]);
  });
  it.each([NaN, Infinity, undefined, { formula: '1+1' }, '\u0000', '\ud800'])('rejects unsupported values %s', async (value) => {
    await expect(generateXlsxWorkbook({ sheets: [{ name: 'test', rows: [[value as never]] }] })).rejects.toThrow();
  });
  it('enforces limits, duplicate names, widths and cancellation without a partial blob', async () => {
    await expect(generateXlsxWorkbook({ sheets: [{ name: 'test', rows: [['a', 'b']] }] }, { limits: { maxColumns: 1 } })).rejects.toThrow(/budget/);
    await expect(generateXlsxWorkbook({ sheets: [{ name: 'test', rows: [['abc']] }] }, { limits: { maxUncompressedBytes: 1 } })).rejects.toThrow(/budget/);
    await expect(generateXlsxWorkbook({ sheets: [{ name: 'test', rows: [] }, { name: 'TEST', rows: [] }] })).rejects.toThrow(/duplicate/);
    await expect(generateXlsxWorkbook({ sheets: [{ name: 'test', rows: [], widths: [-1] }] })).rejects.toThrow(/width/);
    const controller = new AbortController();
    const pending = generateXlsxWorkbook({ sheets: [{ name: 'test', rows: Array.from({ length: 1000 }, () => ['a']) }] }, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
