import type { XlsxIncrementalWriteProgress } from '@shennong/plugins/office';

import { iteratePagedRecordPages } from '@shennong/hooks';
import { generateXlsxWorkbookFromRows } from '@shennong/plugins/office';

const PAGE_SIZE = 500;
const CANCEL_AFTER_ROWS = 1500;
const MAX_CELLS = 4_000_000;
const CLEANUP_DEADLINE_MS = 5000;
const RECORD_ID_WIDTH = 6;
const COLUMN_LABEL_WIDTH = 2;
const VALUE_SCALE = 100;
const PERCENTILE = 0.95;

interface Definition {
  id: string;
  records: number;
  columns: number;
  outcome: 'complete' | 'cancel' | 'budget';
}

interface SerializedError { name: string; message: string; stack?: string }

interface FixtureState {
  ready: boolean;
  running: boolean;
  done: boolean;
  lastProgress?: XlsxIncrementalWriteProgress;
  report?: Record<string, unknown>;
  probeClicks: number;
  probeDuringGeneration: number;
  release: () => void;
}

declare global { interface Window { incrementalExportFixture: FixtureState } }

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function describeError(error: unknown): SerializedError {
  return error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : { name: 'Error', message: String(error) };
}

function dataValue(id: number, column: number) {
  if (column === 0) return `ID-${String(id).padStart(RECORD_ID_WIDTH, '0')}`;
  if (column === 1) return id;
  if (column === 2) return `名称<&>"'${id}`;
  if (column === 3) return `=ID(${id})`;
  if (column === 4) return id % 2 === 0;
  return id * VALUE_SCALE + column;
}

function createRowSource(definition: Definition, signal: AbortSignal) {
  const expectedPages = Math.ceil(definition.records / PAGE_SIZE);
  const ledger = { pageCalls: 0, pageNumbers: [] as number[], sourceRecordsYielded: 0, outstandingPages: 0, peakOutstandingPages: 0, sourceClosed: false };
  let markClosed!: () => void;
  const closed = new Promise<void>(resolve => { markClosed = resolve; });
  async function readPage(context: { pageIndex: number; pageSize: number; signal?: AbortSignal }) {
    check(context.signal === signal, 'The original signal did not reach the page reader');
    check(!signal.aborted, 'A new page was requested after cancellation');
    check(context.pageIndex === ledger.pageCalls && context.pageSize === PAGE_SIZE, 'Unexpected page index/size');
    check(ledger.outstandingPages === 0, 'The previous page was not consumed before the next request');
    ledger.pageCalls += 1;
    ledger.pageNumbers.push(context.pageIndex + 1);
    ledger.outstandingPages += 1;
    ledger.peakOutstandingPages = Math.max(ledger.peakOutstandingPages, ledger.outstandingPages);
    const first = context.pageIndex * PAGE_SIZE;
    return { rows: Array.from({ length: Math.min(PAGE_SIZE, definition.records - first) }, (_, index) => ({ id: first + index + 1 })), total: definition.records, totalPages: expectedPages, capacity: PAGE_SIZE, done: context.pageIndex + 1 === expectedPages };
  }
  async function* rows() {
    try {
      yield Array.from({ length: definition.columns }, (_, column) => `字段${String(column + 1).padStart(COLUMN_LABEL_WIDTH, '0')}`);
      for await (const page of iteratePagedRecordPages({ readPage, getKey: record => record.id, pageSize: PAGE_SIZE, maxPages: expectedPages, maxRecords: definition.records, signal })) {
        check(page.progress.total === definition.records && page.progress.totalPages === expectedPages, 'Unexpected page totals');
        try {
          for (const record of page.rows) {
            ledger.sourceRecordsYielded += 1;
            yield Array.from({ length: definition.columns }, (_, column) => dataValue(record.id, column));
          }
        } finally { ledger.outstandingPages -= 1; }
      }
    } finally { ledger.sourceClosed = true; markClosed(); }
  }
  return { rows: rows(), ledger, closed, expectedPages };
}

async function waitForCleanup(closed: Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([closed, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Source cleanup did not complete within the diagnostic deadline')), CLEANUP_DEADLINE_MS); })]);
  } finally { clearTimeout(timer); }
}

function measureFrames() {
  const intervals: number[] = [];
  let lastFrame = performance.now();
  let handle = 0;
  const sample = (time: number) => {
    intervals.push(time - lastFrame);
    lastFrame = time;
    handle = requestAnimationFrame(sample);
  };
  handle = requestAnimationFrame(sample);
  return () => {
    cancelAnimationFrame(handle);
    const endGapMs = performance.now() - lastFrame;
    const sorted = [...intervals].sort((left, right) => left - right);
    return { frames: intervals.length, measured: intervals.length > 0, maxGapMs: intervals.length ? Math.max(endGapMs, ...intervals) : null, p95GapMs: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * PERCENTILE))] : null, endGapMs, boundary: 'Observed requestAnimationFrame gaps during generation; no acceptance threshold was prescribed.' };
  };
}

const definitionsNode = document.querySelector('#definitions');
check(definitionsNode?.textContent, 'Synthetic case definitions were not supplied');
const definitions = JSON.parse(definitionsNode.textContent) as Definition[];
const definition = definitions.find(candidate => candidate.id === new URLSearchParams(location.search).get('case'));
check(definition, 'Unknown synthetic capacity case');
const startButton = document.querySelector<HTMLButtonElement>('#start');
const probeButton = document.querySelector<HTMLButtonElement>('#probe');
const status = document.querySelector<HTMLOutputElement>('#status');
const counter = document.querySelector<HTMLOutputElement>('#counter');
check(startButton && probeButton && status && counter, 'The isolated fixture controls were not found');
let downloadUrl: string | undefined;
window.incrementalExportFixture = { ready: true, running: false, done: false, probeClicks: 0, probeDuringGeneration: 0, release: () => { if (downloadUrl) URL.revokeObjectURL(downloadUrl); downloadUrl = undefined; } };
const state = window.incrementalExportFixture;
probeButton.addEventListener('click', () => {
  state.probeClicks += 1;
  if (state.running && (state.lastProgress?.generatedRows ?? 0) > 0) state.probeDuringGeneration += 1;
  counter.value = String(state.probeClicks);
});

async function runCase(current: Definition) {
  const controller = new AbortController();
  const source = createRowSource(current, controller.signal);
  const startedAt = new Date().toISOString(), started = performance.now();
  const stopFrames = measureFrames();
  let progressEvents = 0, callsAtCancel: number | undefined, cancelledAt: number | undefined;
  let blob: Blob | undefined, generationError: unknown;
  state.running = true;
  startButton!.disabled = true;
  status!.value = '生成中';
  try {
    blob = await generateXlsxWorkbookFromRows({ sheets: [{ name: 'Synthetic records', rows: source.rows }] }, {
      signal: controller.signal,
      onProgress: progress => {
        check(progress.generatedRows >= (state.lastProgress?.generatedRows ?? 0), 'Generated row progress regressed');
        check(progress.generatedCells === progress.generatedRows * current.columns, 'Generated cell progress is not based on real rows');
        state.lastProgress = progress;
        progressEvents += 1;
        if (current.outcome === 'cancel' && !controller.signal.aborted && progress.generatedRows >= CANCEL_AFTER_ROWS) {
          callsAtCancel = source.ledger.pageCalls;
          cancelledAt = performance.now();
          controller.abort();
        }
      },
    });
  } catch (error) { generationError = error; }
  const generation = { startedAt, finishedAt: new Date().toISOString(), elapsedMs: performance.now() - started, frames: stopFrames(), progressEvents, lastProgress: state.lastProgress, error: generationError ? describeError(generationError) : undefined, returnedBlob: blob instanceof Blob, outputBytes: blob?.size };
  state.running = false;
  const report: Record<string, unknown> = { id: current.id, definition: current, status: 'PASS', generation, source: source.ledger, browserRuntime: { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, reportedDeviceMemoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null }, boundary: 'Synthetic installed public APIs in Chromium; no business adoption, real API, constant-memory or 8GB device acceptance claim.' };
  try {
    await waitForCleanup(source.closed);
    check(source.ledger.sourceClosed && source.ledger.outstandingPages === 0 && source.ledger.peakOutstandingPages === 1, 'The page source was not released correctly');
    if (current.outcome === 'cancel') {
      check(generationError instanceof Error && generationError.name === 'AbortError' && blob === undefined, 'Cancellation returned a success or the wrong failure');
      check(source.ledger.pageCalls === callsAtCancel, 'Pages continued after cancellation');
      check(source.ledger.sourceRecordsYielded < current.records, 'Cancellation consumed all rows');
      report.cancellation = { noSuccessfulFile: true, noContinuedPages: true, sourceCleanupMs: performance.now() - cancelledAt!, cleanupDeadlineMs: CLEANUP_DEADLINE_MS };
    } else if (current.outcome === 'budget') {
      check(generationError instanceof RangeError && /cells budget/u.test(generationError.message) && blob === undefined, 'The original cell budget did not reject the actual stream');
      check(source.ledger.sourceRecordsYielded === Math.floor(MAX_CELLS / current.columns), 'The budget was not reached by actual incremental consumption');
      report.budgetRejection = { maxCells: MAX_CELLS, noSuccessfulFile: true, actualRowsConsumedBeforeReject: source.ledger.sourceRecordsYielded };
    } else {
      if (generationError) throw generationError;
      check(blob instanceof Blob, 'No final workbook was returned');
      check(source.ledger.pageCalls === source.expectedPages && source.ledger.sourceRecordsYielded === current.records, 'The successful workbook did not consume every page');
      check(state.lastProgress?.generatedRows === current.records + 1, 'Final generated row progress omitted data or the header');
      downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = `${current.id}.xlsx`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    }
  } catch (error) { report.status = 'FAIL'; report.error = describeError(error); }
  report.source = { ...source.ledger, pageSize: PAGE_SIZE, expectedPages: source.expectedPages, fixtureBusinessApiCalls: 0, mode: 'Deterministic sequential synthetic pages; at most one outstanding page' };
  report.responsiveness = { probeClicks: state.probeClicks, probeDuringGeneration: state.probeDuringGeneration, observedDuringGeneration: state.probeDuringGeneration > 0 };
  state.report = report;
  state.done = true;
  status!.value = String(report.status);
}

startButton.addEventListener('click', () => {
  if (state.running || state.done) return;
  void runCase(definition).catch(error => { state.running = false; state.done = true; state.report = { id: definition.id, status: 'FAIL', error: describeError(error) }; status!.value = 'FAIL'; });
});
