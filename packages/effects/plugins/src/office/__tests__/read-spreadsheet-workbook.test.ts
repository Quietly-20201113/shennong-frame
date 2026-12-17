import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { readSpreadsheetWorkbook } from '../read-spreadsheet-workbook';
import { strToU8, unzipSync, zipSync } from 'fflate';

function createBook(format: 'xls' | 'xlsx', date1904 = false) {
  const sheet = XLSX.utils.aoa_to_sheet([['编号', '日期', '数量', '布尔', '公式'], [12, 61, 0, false, 0]]);
  sheet.A2!.z = '000000';
  sheet.B2!.z = 'yyyy-mm-dd';
  sheet.E2!.f = '1-1';
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '导入');
  book.Workbook = { WBProps: { date1904 } };
  return XLSX.write(book, { type: 'array', bookType: format === 'xls' ? 'biff8' : 'xlsx' }) as ArrayBuffer;
}
describe('spreadsheet import compatibility', () => {
  it.each(['xls', 'xlsx'] as const)('reads actual %s bytes with raw and formatted values', async (format) => {
    const result = await readSpreadsheetWorkbook(createBook(format));
    expect(result.sheets[0]?.rows[1]).toEqual([12, new Date('1900-03-01T00:00:00Z'), 0, false, 0]);
    expect(result.sheets[0]?.formattedRows[1]).toEqual(['000012', '1900-03-01', '0', 'FALSE', '0']);
  });
  it.each(['xls', 'xlsx'] as const)('honors the 1904 epoch for %s', async (format) => {
    const result = await readSpreadsheetWorkbook(createBook(format, true));
    expect(result.date1904).toBe(true);
    expect(result.sheets[0]?.rows[1]?.[1]).toEqual(new Date('1904-03-02T00:00:00Z'));
  });
  it('rejects unsupported container, resource limits and cancellation', async () => {
    await expect(readSpreadsheetWorkbook(new TextEncoder().encode('<html/>').buffer)).rejects.toThrow(/container/);
    await expect(readSpreadsheetWorkbook(createBook('xls'), { limits: { maxRows: 1 } })).rejects.toThrow(/budget/);
    await expect(readSpreadsheetWorkbook(createBook('xls'), { limits: { maxCells: 2 } })).rejects.toThrow(/budget/);
    const controller = new AbortController();
    const pending = readSpreadsheetWorkbook(createBook('xls'), { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('rejects embedded compound streams instead of returning a partial workbook', async () => {
    const compound = XLSX.CFB.read(new Uint8Array(createBook('xls')), { type: 'array' });
    XLSX.CFB.utils.cfb_add(compound, '_VBA_PROJECT_CUR/PROJECT', new Uint8Array([1]));
    const bytes = XLSX.CFB.write(compound, { type: 'array' });
    await expect(readSpreadsheetWorkbook(Uint8Array.from(bytes).buffer)).rejects.toThrow(/embedded/);
  });
  it('allows an unused XLSB declaration but rejects binary content using it', async () => {
    const files = unzipSync(new Uint8Array(createBook('xlsx')));
    files['xl/unknown.bin'] = strToU8('payload');
    await expect(readSpreadsheetWorkbook(Uint8Array.from(zipSync(files)).buffer)).rejects.toThrow(/Macro/);
  });
});
