import type { XlsxCellValue } from '../xlsx-types';
import type { XlsxIncrementalWriteProgress, XlsxRowSource, XlsxWriteLimits } from '../xlsx-write-types';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync, Zip } from 'fflate';
import { generateXlsxWorkbook, resolveWriteLimits, XLSX_MIME_TYPE } from '../generate-xlsx-workbook';
import { generateXlsxWorkbookFromRows } from '../generate-xlsx-workbook-from-rows';
import { readXlsxWorkbook } from '../read-xlsx-workbook';

const GENERATED_ROW_COUNT = 257;
const PROGRESS_BATCH_SIZE = 128;
const MEBIBYTE = 1024 * 1024;
afterEach(() => vi.restoreAllMocks());

async function readZip(blob: Blob) {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}

describe('incremental XLSX generation', () => {
  it('matches the existing serializer for synchronous and asynchronous sources, including empty sheets', async () => {
    const headers = Array.from({ length: 33 }, (_, index) => String(index));
    const values: XlsxCellValue[] = ['0001', '=HYPERLINK("https://invalid")', '<&>"\'\n ', 0, false, null, new Date('1900-01-01T00:00:00Z'), new Date('2026-10-20T06:12:00Z')];
    async function* source() { yield headers; yield values; }
    const rows = [headers, values];
    const original = await generateXlsxWorkbook({ sheets: [{ name: 'A & B', rows, widths: [24] }, { name: 'Empty', rows: [] }] });
    const blob = await generateXlsxWorkbookFromRows({ sheets: [{ name: 'A & B', rows: source(), widths: [24] }, { name: 'Empty', rows: [] }] });
    expect(blob.type).toBe(XLSX_MIME_TYPE);
    const before = await readZip(original), after = await readZip(blob);
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    for (const path of Object.keys(before)) expect(strFromU8(after[path]!)).toBe(strFromU8(before[path]!));
    expect(strFromU8(after['xl/worksheets/sheet1.xml']!)).not.toContain('<f>');
    const workbook = await readXlsxWorkbook(await blob.arrayBuffer());
    expect(workbook.sheets[0]?.rows[0]).toEqual(headers);
    expect(workbook.sheets[0]?.rows[1]?.slice(0, values.length)).toEqual(values);
    expect(workbook.sheets[1]?.rows).toEqual([]);
  });

  it('writes and reports real rows before an asynchronous producer has completed', async () => {
    const progress: XlsxIncrementalWriteProgress[] = [];
    let isSourceComplete = false;
    let reportedBeforeCompletion = false;
    async function* source() {
      for (let index = 0; index < GENERATED_ROW_COUNT; index += 1) yield [index, `Row ${index}`];
      isSourceComplete = true;
    }
    const blob = await generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: source() }] }, {
      onProgress: value => {
        progress.push(value);
        if (value.generatedRows === PROGRESS_BATCH_SIZE) reportedBeforeCompletion = !isSourceComplete;
      },
    });
    expect(reportedBeforeCompletion).toBe(true);
    expect(progress.length).toBeGreaterThan(1);
    expect(progress.at(-1)).toEqual({ generatedRows: GENERATED_ROW_COUNT, generatedCells: GENERATED_ROW_COUNT * 2, sheetIndex: 0, sheetGeneratedRows: GENERATED_ROW_COUNT });
    expect(progress.every((value, index) => value.generatedRows > (progress[index - 1]?.generatedRows ?? -1))).toBe(true);
    const workbook = await readXlsxWorkbook(await blob.arrayBuffer());
    expect(workbook.sheets[0]?.rows).toHaveLength(GENERATED_ROW_COUNT);
  });

  it('retains every existing write budget and refuses raised or unknown limits', async () => {
    expect(resolveWriteLimits()).toEqual({ maxSheets: 20, maxRows: 100001, maxColumns: 256, maxCells: 4000000, maxTextLength: 32767, maxUncompressedBytes: 256 * MEBIBYTE, maxOutputBytes: 64 * MEBIBYTE });
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [] }] }, { limits: { maxRows: 100002 } })).rejects.toThrow(/limit/);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [] }] }, { limits: { maxRows: 1, unknown: 1 } as Partial<XlsxWriteLimits> })).rejects.toThrow(/limit/);
  });

  it.each([
    { limit: { maxRows: 1 }, rows: [['a'], ['b']] },
    { limit: { maxColumns: 1 }, rows: [['a', 'b']] },
    { limit: { maxCells: 1 }, rows: [['a'], ['b']] },
    { limit: { maxTextLength: 1 }, rows: [['ab']] },
    { limit: { maxUncompressedBytes: 1 }, rows: [['a']] },
    { limit: { maxOutputBytes: 1 }, rows: [['a']] },
  ])('terminates without a partial Blob when a resource budget is exceeded ($limit)', async ({ limit, rows }) => {
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows }] }, { limits: limit })).rejects.toThrow(/budget/);
    expect(terminate).toHaveBeenCalledOnce();
  });

  it('counts cells across sheets and rows within each sheet', async () => {
    const sheets = [{ name: 'First', rows: [['a'], ['b']] }, { name: 'Second', rows: [['c'], ['d']] }];
    await expect(generateXlsxWorkbookFromRows({ sheets }, { limits: { maxRows: 2, maxCells: 3 } })).rejects.toThrow(/cells budget/);
    const blob = await generateXlsxWorkbookFromRows({ sheets }, { limits: { maxRows: 2, maxCells: 4 } });
    const workbook = await readXlsxWorkbook(await blob.arrayBuffer());
    expect(workbook.sheets.map(sheet => sheet.rows.length)).toEqual([2, 2]);
    await expect(generateXlsxWorkbookFromRows({ sheets }, { limits: { maxSheets: 1 } })).rejects.toThrow(/sheets budget/);
  });

  it.each([NaN, Infinity, undefined, { formula: '1+1' }, '\u0000', '\ud800', new Date('invalid'), new Date('10000-01-01T00:00:00Z')])('rejects unsupported values without retaining a successful file (%s)', async value => {
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [[value as never]] }] })).rejects.toThrow();
    expect(terminate).toHaveBeenCalledOnce();
  });

  it('rejects invalid names and widths, including case-insensitive duplicates', async () => {
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [] }, { name: 'ROWS', rows: [] }] })).rejects.toThrow(/duplicate/);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'bad/name', rows: [] }] })).rejects.toThrow(/name/);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [], widths: [-1] }] })).rejects.toThrow(/width/);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [], widths: [256] }] })).rejects.toThrow(/width/);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [], widths: [1, 1] }] }, { limits: { maxColumns: 1 } })).rejects.toThrow(/widths budget/);
  });

  it('does not pull any row from an already cancelled source', async () => {
    const controller = new AbortController();
    const next = vi.fn(() => ({ done: true as const, value: undefined }));
    controller.abort();
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: { [Symbol.iterator]: () => ({ next }) } }] }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(next).not.toHaveBeenCalled();
  });

  it('aborts between bounded writing batches and closes the source', async () => {
    const controller = new AbortController();
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    let pulled = 0;
    let isSourceClosed = false;
    function* source() {
      try {
        for (let index = 0; index < GENERATED_ROW_COUNT; index += 1) { pulled += 1; yield [index]; }
      } finally { isSourceClosed = true; }
    }
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: source() }] }, {
      signal: controller.signal,
      onProgress: value => { if (value.generatedRows === PROGRESS_BATCH_SIZE) controller.abort(); },
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledOnce();
    expect(pulled).toBe(PROGRESS_BATCH_SIZE);
    expect(isSourceClosed).toBe(true);
  });

  it('cancels a pending async pull without waiting for that producer or accepting its late row', async () => {
    const controller = new AbortController();
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    let markStarted!: () => void;
    const started = new Promise<void>(resolve => { markStarted = resolve; });
    let release!: (result: IteratorResult<readonly XlsxCellValue[]>) => void;
    const row = new Promise<IteratorResult<readonly XlsxCellValue[]>>(resolve => { release = resolve; });
    const next = vi.fn(() => { markStarted(); return row; });
    const close = vi.fn(async () => ({ done: true as const, value: undefined }));
    const source: XlsxRowSource = { [Symbol.asyncIterator]: () => ({ next, return: close }) };
    const progress = vi.fn();
    const pending = generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: source }] }, { signal: controller.signal, onProgress: progress });
    await started;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    release({ done: false, value: ['late'] });
    await row;
    expect(progress).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it('checks cancellation after ZIP metadata finishes and before returning the Blob', async () => {
    const controller = new AbortController();
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    const finish = Zip.prototype.end;
    vi.spyOn(Zip.prototype, 'end').mockImplementation(function (this: Zip) {
      finish.call(this);
      controller.abort();
    });
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [['first']] }] }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledOnce();
  });

  it('propagates source failure and progress failure after terminating output', async () => {
    const sourceError = new Error('source failed');
    const progressError = new Error('progress failed');
    const terminate = vi.spyOn(Zip.prototype, 'terminate');
    let isSourceClosed = false;
    async function* source() {
      try { yield ['first']; throw sourceError; }
      finally { isSourceClosed = true; }
    }
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: source() }] })).rejects.toBe(sourceError);
    expect(isSourceClosed).toBe(true);
    await expect(generateXlsxWorkbookFromRows({ sheets: [{ name: 'Rows', rows: [['first']] }] }, { onProgress: () => { throw progressError; } })).rejects.toBe(progressError);
    expect(terminate).toHaveBeenCalledTimes(2);
  });
});
