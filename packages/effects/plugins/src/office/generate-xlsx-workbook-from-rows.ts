import type { ZipDeflate as XlsxZipEntry } from 'fflate';
import type { XlsxCellValue } from './xlsx-types';
import type { XlsxIncrementalWorkbook, XlsxIncrementalWriteOptions, XlsxRowSource } from './xlsx-write-types';

import { columnName, escapeXml, resolveWriteLimits, writeCell, XLSX_MIME_TYPE } from './generate-xlsx-workbook';
import { assertXlsxBudget, assertXlsxNotAborted, yieldXlsxReading } from './xlsx-budget';

const YIELD_ROWS = 128;
const MAX_COLUMN_WIDTH = 255;
const MAX_SHEET_NAME = 31;
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
type WorkbookRow = readonly XlsxCellValue[];
type RowIterator = Iterator<WorkbookRow> | AsyncIterator<WorkbookRow>;

function readRowIterator(rows: XlsxRowSource): RowIterator {
  if (rows === null || rows === undefined) throw new TypeError('Worksheet needs a row source');
  const asyncIterator = (rows as Partial<AsyncIterable<WorkbookRow>>)[Symbol.asyncIterator];
  if (typeof asyncIterator === 'function') return asyncIterator.call(rows);
  const iterator = (rows as Partial<Iterable<WorkbookRow>>)[Symbol.iterator];
  if (typeof iterator === 'function') return iterator.call(rows);
  throw new TypeError('Worksheet needs an iterable row source');
}

function readNextRow(iterator: RowIterator, signal?: AbortSignal): Promise<IteratorResult<WorkbookRow>> {
  assertXlsxNotAborted(signal);
  if (!signal) return Promise.resolve(iterator.next());
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Workbook writing cancelled', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve().then(() => {
      assertXlsxNotAborted(signal);
      return iterator.next();
    }).then(result => {
      cleanup();
      if (signal.aborted) onAbort();
      else resolve(result);
    }, error => {
      cleanup();
      reject(error);
    });
  });
}

function closeRowIterator(iterator?: RowIterator) {
  if (!iterator?.return) return;
  // A cancelled async generator may still await its producer; cleanup must not hold the caller open.
  void Promise.resolve().then(() => iterator.return!()).catch(() => undefined);
}

export async function generateXlsxWorkbookFromRows(
  workbook: XlsxIncrementalWorkbook,
  options: XlsxIncrementalWriteOptions = {},
): Promise<Blob> {
  assertXlsxNotAborted(options.signal);
  const limits = resolveWriteLimits(options.limits);
  if (!Array.isArray(workbook?.sheets) || !workbook.sheets.length) throw new TypeError('Workbook needs sheets');
  assertXlsxBudget(workbook.sheets.length, limits.maxSheets, 'sheets');
  const { strToU8, Zip, ZipDeflate } = await import('fflate');
  assertXlsxNotAborted(options.signal);
  const outputChunks: BlobPart[] = [];
  let outputBytes = 0;
  let uncompressedBytes = 0;
  let generatedRows = 0;
  let generatedCells = 0;
  let isFinished = false;
  let activeIterator: RowIterator | undefined;
  const zip = new Zip((error, chunk, final) => {
    if (error) throw error;
    assertXlsxNotAborted(options.signal);
    outputBytes += chunk.byteLength;
    assertXlsxBudget(outputBytes, limits.maxOutputBytes, 'output');
    outputChunks.push(Uint8Array.from(chunk).buffer);
    if (final) isFinished = true;
  });
  const pushXml = (entry: XlsxZipEntry, xml: string, final = false) => {
    assertXlsxNotAborted(options.signal);
    const bytes = strToU8(xml);
    uncompressedBytes += bytes.byteLength;
    assertXlsxBudget(uncompressedBytes, limits.maxUncompressedBytes, 'write expansion');
    entry.push(bytes, final);
  };
  const addPart = (path: string, xml: string) => {
    const entry = new ZipDeflate(path);
    zip.add(entry);
    pushXml(entry, xml, true);
  };
  const names = new Set<string>();
  const sheets: string[] = [];
  const relationships: string[] = [];
  try {
    for (const [sheetIndex, sheet] of workbook.sheets.entries()) {
      assertXlsxNotAborted(options.signal);
      if (typeof sheet.name !== 'string' || !sheet.name.length || sheet.name.length > MAX_SHEET_NAME || /[\[\]:*?\/\\]/u.test(sheet.name) || /^'|'$/u.test(sheet.name) || names.has(sheet.name.toLowerCase())) throw new TypeError('Invalid or duplicate sheet name');
      names.add(sheet.name.toLowerCase());
      const widths = sheet.widths ?? [];
      assertXlsxBudget(widths.length, limits.maxColumns, 'column widths');
      const columns = widths.map((width, column) => {
        if (!Number.isFinite(width) || width <= 0 || width > MAX_COLUMN_WIDTH) throw new RangeError('Invalid XLSX column width');
        return `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`;
      }).join('');
      const entry = new ZipDeflate(`xl/worksheets/sheet${sheetIndex + 1}.xml`);
      zip.add(entry);
      pushXml(entry, `<worksheet xmlns="${MAIN_NS}">${columns ? `<cols>${columns}</cols>` : ''}<sheetData>`);
      assertXlsxNotAborted(options.signal);
      activeIterator = readRowIterator(sheet.rows);
      assertXlsxNotAborted(options.signal);
      let sheetGeneratedRows = 0;
      const reportProgress = () => {
        options.onProgress?.({ generatedRows, generatedCells, sheetIndex, sheetGeneratedRows });
        assertXlsxNotAborted(options.signal);
      };
      for (;;) {
        const next = await readNextRow(activeIterator, options.signal);
        assertXlsxNotAborted(options.signal);
        if (!next || typeof next !== 'object') throw new TypeError('Invalid worksheet iterator result');
        if (next.done) break;
        const row = next.value;
        if (!Array.isArray(row)) throw new TypeError('Worksheet row must be an array');
        const rowNumber = sheetGeneratedRows + 1;
        assertXlsxBudget(rowNumber, limits.maxRows, 'rows');
        assertXlsxBudget(row.length, limits.maxColumns, 'columns');
        generatedCells += row.length;
        assertXlsxBudget(generatedCells, limits.maxCells, 'cells');
        const xml = `<row r="${rowNumber}">${row.map((value, column) => writeCell(value, `${columnName(column)}${rowNumber}`, limits)).join('')}</row>`;
        pushXml(entry, xml);
        sheetGeneratedRows = rowNumber;
        generatedRows += 1;
        if (sheetGeneratedRows % YIELD_ROWS === 0) {
          reportProgress();
          await yieldXlsxReading(options.signal);
        }
      }
      activeIterator = undefined;
      pushXml(entry, '</sheetData></worksheet>', true);
      if (sheetGeneratedRows % YIELD_ROWS !== 0 || sheetGeneratedRows === 0) reportProgress();
      sheets.push(`<sheet name="${escapeXml(sheet.name)}" sheetId="${sheetIndex + 1}" r:id="rId${sheetIndex + 1}"/>`);
      relationships.push(`<Relationship Id="rId${sheetIndex + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${sheetIndex + 1}.xml"/>`);
    }
    addPart('xl/workbook.xml', `<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>${sheets.join('')}</sheets></workbook>`);
    addPart('xl/styles.xml', `<styleSheet xmlns="${MAIN_NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss.000"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" xfId="0"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`);
    addPart('xl/_rels/workbook.xml.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}<Relationship Id="styles" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`);
    addPart('_rels/.rels', `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    addPart('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
    await yieldXlsxReading(options.signal);
    zip.end();
    if (!isFinished) throw new Error('Workbook ZIP did not finish');
    await yieldXlsxReading(options.signal);
    const blob = new Blob(outputChunks, { type: XLSX_MIME_TYPE });
    outputChunks.length = 0;
    return blob;
  } catch (error) {
    zip.terminate();
    outputChunks.length = 0;
    closeRowIterator(activeIterator);
    throw error;
  }
}
