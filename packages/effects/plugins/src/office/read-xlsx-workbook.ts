import type {
  XlsxCellValue,
  XlsxReadOptions,
  XlsxWorkbook,
} from './xlsx-types';
import {
  assertXlsxBudget,
  assertXlsxNotAborted,
  resolveXlsxLimits,
  yieldXlsxReading,
} from './xlsx-budget';
import { inspectXlsxParts } from './xlsx-preflight';
import { isXlsxMergeSlave } from './xlsx-ranges';
import { unpackXlsx } from './xlsx-unzip';
import { normalizeXlsxValue } from './xlsx-values';

const YIELD_ROWS = 128;

export async function readXlsxWorkbook(
  buffer: ArrayBuffer,
  options: XlsxReadOptions = {},
): Promise<XlsxWorkbook> {
  assertXlsxNotAborted(options.signal);
  if (!(buffer instanceof ArrayBuffer))
    throw new TypeError('XLSX input must be an ArrayBuffer');
  const limits = resolveXlsxLimits(options.limits);
  assertXlsxBudget(buffer.byteLength, limits.maxInputBytes, 'input');
  const snapshot = Uint8Array.from(new Uint8Array(buffer));
  const files = await unpackXlsx(snapshot, limits, options.signal);
  let preflight: Awaited<ReturnType<typeof inspectXlsxParts>>;
  try {
    preflight = await inspectXlsxParts(files, limits, options.signal);
  } finally {
    // Release the retained decompression before the document-mode engine expands again.
    files.clear();
  }
  assertXlsxNotAborted(options.signal);
  // The minified browser entry loses unbraced for-await bodies when lowered to ES2015.
  const engine = await import('exceljs/dist/exceljs.js');
  assertXlsxNotAborted(options.signal);
  const workbook = new engine.default.Workbook();
  // ExcelJS's browser signature calls this Buffer but its public loader accepts ArrayBuffer.
  await workbook.xlsx.load(snapshot.buffer);
  assertXlsxNotAborted(options.signal);
  if (workbook.worksheets.length !== preflight.sheets.length)
    throw new TypeError('Workbook parser sheet count disagrees');
  const sheets: XlsxWorkbook['sheets'] = [];
  for (const source of preflight.sheets) {
    const worksheet = workbook.getWorksheet(source.name);
    if (!worksheet)
      throw new TypeError('Workbook parser sheet identity disagrees');
    const rows: XlsxCellValue[][] = [];
    for (let rowNumber = 1; rowNumber <= source.rows; rowNumber++) {
      if ((rowNumber - 1) % YIELD_ROWS === 0)
        await yieldXlsxReading(options.signal);
      const row: XlsxCellValue[] = [];
      for (let column = 1; column <= source.columns; column++) {
        const position = { row: rowNumber, column };
        const cell = worksheet.getCell(rowNumber, column);
        row.push(
          isXlsxMergeSlave(position, source.merges)
            ? null
            : normalizeXlsxValue(
                cell.value,
                source.cells.get(cell.address),
                preflight.date1904,
              ),
        );
      }
      rows.push(row);
    }
    sheets.push({ name: source.name, rows });
  }
  assertXlsxNotAborted(options.signal);
  return { sheets };
}
