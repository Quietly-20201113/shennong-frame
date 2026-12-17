import type { XlsxWorkbook } from '../../office/xlsx-types';
import type { PreviewContext } from '../operation';
import type { XlsxPreviewHandle, XlsxPreviewLimits } from '../types';

const YIELD_ROWS = 128;

function displayCell(value: XlsxWorkbook['sheets'][number]['rows'][number][number]) {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Invalid workbook number');
    return String(value);
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const iso = value.toISOString();
    return iso.slice(0, -1).replace('T', ' ');
  }
  throw new TypeError('Invalid workbook value');
}

export async function projectXlsxValues(workbook: XlsxWorkbook, limits: XlsxPreviewLimits, context: PreviewContext) {
  const sheets: { name: string; rows: string[][] }[] = [];
  context.own(() => {
    for (const sheet of sheets) {
      for (const row of sheet.rows) row.length = 0;
      sheet.rows.length = 0;
    }
    sheets.length = 0;
  });
  let totalCodePoints = 0;
  for (const sheet of workbook.sheets) {
    const rows: string[][] = [];
    sheets.push({ name: sheet.name, rows });
    for (const [index, row] of sheet.rows.entries()) {
      if (index % YIELD_ROWS === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
      context.assertActive();
      const projected: string[] = [];
      for (const value of row) {
        const text = displayCell(value);
        let cellCodePoints = 0;
        for (const _codePoint of text) {
          cellCodePoints++;
          totalCodePoints++;
          if (cellCodePoints > limits.maxCellCodePoints || totalCodePoints > limits.maxTotalCodePoints)
            throw new RangeError('Workbook display text budget exceeded');
        }
        projected.push(text);
      }
      rows.push(projected);
    }
  }
  context.assertActive();
  return sheets satisfies XlsxPreviewHandle['sheets'];
}
