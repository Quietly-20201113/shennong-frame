import type { CellValue } from 'exceljs';
import type { XlsxCellSource } from './xlsx-sheet-preflight';
import type { XlsxCellValue } from './xlsx-types';
import { parseXlsxNumber, parseXlsxUtcDate } from './xlsx-scalar-values';

const DAY_MILLISECONDS = 86400000;
const EXCEL_1900_OFFSET = 25569;
const EXCEL_1904_OFFSET = 24107;
const FICTITIOUS_DAY = 60;

function convertExcelDate(serial: number, date1904: boolean) {
  if (
    !Number.isFinite(serial) ||
    (!date1904 && serial >= FICTITIOUS_DAY && serial < FICTITIOUS_DAY + 1)
  )
    throw new TypeError('Invalid or fictional Excel date');
  const offset = date1904
    ? EXCEL_1904_OFFSET
    : EXCEL_1900_OFFSET - (serial < FICTITIOUS_DAY ? 1 : 0);
  const date = new Date(Math.round((serial - offset) * DAY_MILLISECONDS));
  if (!Number.isFinite(date.getTime()))
    throw new TypeError('Invalid Excel date');
  return date;
}

export function normalizeXlsxValue(
  value: CellValue | undefined,
  source: XlsxCellSource | undefined,
  date1904: boolean,
): XlsxCellValue {
  // ExcelJS 4 parses explicit ISO dates as numbers; use the validated XML instead.
  if (source?.cellType === 'd' && source.valueText !== undefined)
    return parseXlsxUtcDate(source.valueText);
  if (source?.hasFormula) {
    // Empty string caches are lost by ExcelJS; presence and type came from actual XML.
    if (source.cellType === 'str') return source.valueText!;
    if (source.cellType === 'b') return source.valueText === '1';
    if (source.cellType === 'n') {
      const numeric = parseXlsxNumber(source.valueText!);
      const isDate =
        value instanceof Date ||
        (!!value &&
          typeof value === 'object' &&
          'result' in value &&
          value.result instanceof Date);
      return isDate ? convertExcelDate(numeric, date1904) : numeric;
    }
  }
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Nonfinite XLSX number');
    return value;
  }
  if (value instanceof Date) {
    if (source?.valueText !== undefined && source.cellType === 'n')
      return convertExcelDate(parseXlsxNumber(source.valueText), date1904);
    if (!Number.isFinite(value.getTime()))
      throw new TypeError('Invalid XLSX date');
    return new Date(value.getTime());
  }
  if ('error' in value) throw new TypeError('Workbook contains error cells');
  if ('richText' in value)
    return value.richText.map((run) => run.text).join('');
  if ('hyperlink' in value) {
    const text: unknown = value.text;
    if (typeof text === 'string') return text;
    if (
      text &&
      typeof text === 'object' &&
      'richText' in text &&
      Array.isArray(text.richText)
    )
      return text.richText
        .map((run: unknown) => {
          if (
            !run ||
            typeof run !== 'object' ||
            !('text' in run) ||
            typeof run.text !== 'string'
          )
            throw new TypeError('Invalid hyperlink display text');
          return run.text;
        })
        .join('');
    throw new TypeError('Hyperlink has no display text');
  }
  if ('result' in value && value.result !== undefined)
    return normalizeXlsxValue(
      value.result,
      source && { ...source, hasFormula: false },
      date1904,
    );
  throw new TypeError('Unsupported XLSX cell value');
}
