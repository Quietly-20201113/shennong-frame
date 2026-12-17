import type { XlsxCellValue } from './xlsx-types';
import type { XlsxWriteLimits, XlsxWriteOptions, XlsxWriteWorkbook } from './xlsx-write-types';
import { assertXlsxBudget, assertXlsxNotAborted, yieldXlsxReading } from './xlsx-budget';

const MEBIBYTE = 1024 * 1024;
const YIELD_ROWS = 128;
const COLUMN_RADIX = 26;
const EXCEL_OFFSET = 25569;
const DAY_MILLISECONDS = 86400000;
const MAX_COLUMN_WIDTH = 255;
const MAX_SHEET_NAME = 31;
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DEFAULT_LIMITS: XlsxWriteLimits = { maxSheets: 20, maxRows: 100001, maxColumns: 256, maxCells: 4000000, maxTextLength: 32767, maxUncompressedBytes: 256 * MEBIBYTE, maxOutputBytes: 64 * MEBIBYTE };

function escapeXml(text: string) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text) || [...text].some((character) => character.length === 1 && /[\ud800-\udfff]/u.test(character))) throw new TypeError('Invalid XML text');
  return text.replace(/[<>&"']/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]!);
}
function columnName(index: number): string {
  let result = '';
  for (let position = index + 1; position > 0; position = Math.floor((position - 1) / COLUMN_RADIX)) result = String.fromCharCode(65 + (position - 1) % COLUMN_RADIX) + result;
  return result;
}
function writeCell(value: XlsxCellValue, address: string, limits: XlsxWriteLimits) {
  if (value === null) return '';
  if (typeof value === 'string') {
    assertXlsxBudget(value.length, limits.maxTextLength, 'text length');
    // Strings always stay inline strings, including formula-like user input and numeric identifiers.
    return `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  }
  if (typeof value === 'boolean') return `<c r="${address}" t="b"><v>${value ? 1 : 0}</v></c>`;
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${address}"><v>${value}</v></c>`;
  if (value instanceof Date && Number.isFinite(value.getTime()) && value.getUTCFullYear() >= 1 && value.getUTCFullYear() <= 9999) {
    let serial = value.getTime() / DAY_MILLISECONDS + EXCEL_OFFSET;
    if (serial < 61) serial--;
    return `<c r="${address}" s="1"><v>${serial}</v></c>`;
  }
  throw new TypeError('Unsupported XLSX cell value');
}
function resolveWriteLimits(overrides: Partial<XlsxWriteLimits> = {}) {
  const limits = { ...DEFAULT_LIMITS };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in limits) || !Number.isSafeInteger(value) || value <= 0 || value > limits[key as keyof XlsxWriteLimits]) throw new RangeError(`Invalid XLSX limit: ${key}`);
    limits[key as keyof XlsxWriteLimits] = value;
  }
  return limits;
}
export async function generateXlsxWorkbook(workbook: XlsxWriteWorkbook, options: XlsxWriteOptions = {}): Promise<Blob> {
  assertXlsxNotAborted(options.signal);
  const limits = resolveWriteLimits(options.limits);
  if (!Array.isArray(workbook?.sheets) || !workbook.sheets.length) throw new TypeError('Workbook needs sheets');
  assertXlsxBudget(workbook.sheets.length, limits.maxSheets, 'sheets');
  const { strToU8, zipSync } = await import('fflate');
  assertXlsxNotAborted(options.signal);
  const files: Record<string, Uint8Array> = {};
  let size = 0;
  let cells = 0;
  const addPart = (path: string, xml: string) => {
    const bytes = strToU8(xml);
    size += bytes.length;
    assertXlsxBudget(size, limits.maxUncompressedBytes, 'write expansion');
    files[path] = bytes;
  };
  const names = new Set<string>();
  const sheets: string[] = [];
  const relationships: string[] = [];
  for (const [index, sheet] of workbook.sheets.entries()) {
    if (typeof sheet.name !== 'string' || !sheet.name.length || sheet.name.length > MAX_SHEET_NAME || /[\[\]:*?\/\\]/u.test(sheet.name) || /^'|'$/u.test(sheet.name) || names.has(sheet.name.toLowerCase())) throw new TypeError('Invalid or duplicate sheet name');
    names.add(sheet.name.toLowerCase());
    assertXlsxBudget(sheet.rows.length, limits.maxRows, 'rows');
    const sheetRows: string[] = [];
    let sheetBytes = 0;
    for (const [rowIndex, row] of sheet.rows.entries()) {
      if (rowIndex % YIELD_ROWS === 0) await yieldXlsxReading(options.signal);
      assertXlsxBudget(row.length, limits.maxColumns, 'columns');
      cells += row.length;
      assertXlsxBudget(cells, limits.maxCells, 'cells');
      const xml = `<row r="${rowIndex + 1}">${row.map((value, column) => writeCell(value, `${columnName(column)}${rowIndex + 1}`, limits)).join('')}</row>`;
      sheetBytes += strToU8(xml).length;
      assertXlsxBudget(size + sheetBytes, limits.maxUncompressedBytes, 'write expansion');
      sheetRows.push(xml);
    }
    const widths = sheet.widths ?? [];
    assertXlsxBudget(widths.length, limits.maxColumns, 'column widths');
    const columns = widths.map((width, column) => {
      if (!Number.isFinite(width) || width <= 0 || width > MAX_COLUMN_WIDTH) throw new RangeError('Invalid XLSX column width');
      return `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`;
    }).join('');
    addPart(`xl/worksheets/sheet${index + 1}.xml`, `<worksheet xmlns="${MAIN_NS}">${columns ? `<cols>${columns}</cols>` : ''}<sheetData>${sheetRows.join('')}</sheetData></worksheet>`);
    sheets.push(`<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`);
    relationships.push(`<Relationship Id="rId${index + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`);
  }
  addPart('xl/workbook.xml', `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>${sheets.join('')}</sheets></workbook>`);
  addPart('xl/styles.xml', `<styleSheet xmlns="${MAIN_NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss.000"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" xfId="0"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`);
  addPart('xl/_rels/workbook.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}<Relationship Id="styles" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`);
  addPart('_rels/.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  addPart('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  await yieldXlsxReading(options.signal);
  const bytes = zipSync(files);
  assertXlsxNotAborted(options.signal);
  assertXlsxBudget(bytes.length, limits.maxOutputBytes, 'output');
  return new Blob([Uint8Array.from(bytes).buffer], { type: XLSX_MIME_TYPE });
}

export { columnName, escapeXml, resolveWriteLimits, writeCell };
