import type { SpreadsheetReadOptions, SpreadsheetWorkbook } from './spreadsheet-types';
import type { XlsxCellValue, XlsxWorkbook } from './xlsx-types';
import { assertXlsxBudget, assertXlsxNotAborted, resolveXlsxLimits, yieldXlsxReading } from './xlsx-budget';
import { assertXlsContainer, inspectXlsRecords } from './xls-preflight';
import { readXlsxWorkbook } from './read-xlsx-workbook';

const YIELD_ROWS = 128;
const DAY_MILLISECONDS = 86400000;
const EXCEL_1900_OFFSET = 25569;
const EXCEL_1904_OFFSET = 24107;
type CompoundFile = { FullPaths: string[]; FileIndex: { name: string; type: number; size: number; content?: Uint8Array }[] };

export async function readSpreadsheetWorkbook(buffer: ArrayBuffer, options: SpreadsheetReadOptions = {}): Promise<SpreadsheetWorkbook> {
  assertXlsxNotAborted(options.signal);
  if (!(buffer instanceof ArrayBuffer)) throw new TypeError('Spreadsheet input must be an ArrayBuffer');
  const limits = resolveXlsxLimits(options.limits);
  assertXlsxBudget(buffer.byteLength, limits.maxInputBytes, 'input');
  const bytes = Uint8Array.from(new Uint8Array(buffer));
  const isXlsx = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isXlsx) assertXlsContainer(bytes);
  // Keep the established ZIP/XML/formula safety gate unchanged before the formatted-text parser.
  const validated: XlsxWorkbook | undefined = isXlsx ? await readXlsxWorkbook(bytes.buffer, options) : undefined;
  const engine = await import('xlsx');
  assertXlsxNotAborted(options.signal);
  if (!isXlsx) {
    const compound = engine.CFB.read(bytes, { type: 'array' }) as CompoundFile;
    assertXlsxBudget(compound.FileIndex.length, limits.maxZipEntries, 'compound entries');
    let expanded = 0;
    let workbookStream: Uint8Array | undefined;
    compound.FileIndex.forEach((entry, index) => {
      if (entry.type !== 2 || entry.name === '\u0001Sh33tJ5') return;
      const path = compound.FullPaths[index]?.replace(/^[^/]+\//, '');
      if (!['Workbook', 'Book', '\u0005SummaryInformation', '\u0005DocumentSummaryInformation'].includes(path ?? '')) throw new TypeError('XLS embedded content is unsupported');
      assertXlsxBudget(entry.size, limits.maxEntryBytes, 'compound entry');
      expanded += entry.size;
      assertXlsxBudget(expanded, limits.maxUncompressedBytes, 'compound expansion');
      if (entry.name === 'Workbook' || entry.name === 'Book') {
        if (workbookStream || !entry.content) throw new TypeError('Invalid XLS workbook stream');
        workbookStream = Uint8Array.from(entry.content);
      }
    });
    if (!workbookStream) throw new TypeError('XLS workbook stream missing');
    inspectXlsRecords(workbookStream, limits);
  }
  await yieldXlsxReading(options.signal);
  const parsed = engine.read(bytes, { type: 'array', cellDates: false, cellNF: true, cellText: true, cellFormula: true, cellHTML: false, bookVBA: false, WTF: true });
  assertXlsxNotAborted(options.signal);
  assertXlsxBudget(parsed.SheetNames.length, limits.maxSheets, 'sheets');
  if (validated && parsed.SheetNames.join('\u0000') !== validated.sheets.map((sheet) => sheet.name).join('\u0000')) throw new TypeError('Spreadsheet parsers disagree on sheets');
  const sheets: SpreadsheetWorkbook['sheets'] = [];
  let cellCount = 0;
  for (const [index, name] of parsed.SheetNames.entries()) {
    const sheet = parsed.Sheets[name]!;
    const range = engine.utils.decode_range(sheet['!ref'] ?? 'A1:A1');
    const trusted = validated?.sheets[index];
    const rows = trusted?.rows ?? [];
    const rowCount = trusted ? rows.length : sheet['!ref'] ? range.e.r + 1 : 0;
    const columnCount = trusted ? Math.max(0, ...rows.map((row) => row.length)) : sheet['!ref'] ? range.e.c + 1 : 0;
    assertXlsxBudget(rowCount, limits.maxRows, 'rows');
    assertXlsxBudget(columnCount, limits.maxColumns, 'columns');
    cellCount += rowCount * columnCount;
    assertXlsxBudget(cellCount, limits.maxCells, 'cells');
    const formattedRows: (string | null)[][] = [];
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      if (rowIndex % YIELD_ROWS === 0) await yieldXlsxReading(options.signal);
      const raw: XlsxCellValue[] = [];
      const formatted: (string | null)[] = [];
      for (let column = 0; column < columnCount; column++) {
        const cell = sheet[engine.utils.encode_cell({ r: rowIndex, c: column })];
        let value: XlsxCellValue = trusted?.rows[rowIndex]?.[column] ?? null;
        if (!trusted && cell) {
          if (cell.t === 'e' || (cell.f && cell.v == null)) throw new TypeError('XLS error or uncached formula');
          if (cell.t === 'n') {
            if (!Number.isFinite(cell.v)) throw new TypeError('Invalid XLS numeric value');
            value = cell.v;
            if (engine.SSF.is_date(cell.z ?? '')) {
              const date1904 = !!parsed.Workbook?.WBProps?.date1904;
              if (!date1904 && cell.v >= 60 && cell.v < 61) throw new TypeError('Fictional Excel date');
              value = new Date(Math.round((cell.v - (date1904 ? EXCEL_1904_OFFSET : EXCEL_1900_OFFSET - (cell.v < 60 ? 1 : 0))) * DAY_MILLISECONDS));
            }
          } else if (cell.t === 's' || cell.t === 'b') value = cell.v;
          else if (cell.t !== 'z') throw new TypeError('Unsupported XLS cell');
        }
        raw.push(value);
        formatted.push(value === null ? null : cell?.w ?? (value instanceof Date ? value.toISOString() : String(value)));
      }
      if (!trusted) rows.push(raw);
      formattedRows.push(formatted);
    }
    sheets.push({ name, rows, formattedRows });
  }
  assertXlsxNotAborted(options.signal);
  return { sheets, date1904: !!parsed.Workbook?.WBProps?.date1904 };
}
