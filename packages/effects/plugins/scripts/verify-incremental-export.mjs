import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { freemem, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getHeapStatistics } from 'node:v8';

const PAGE_SIZE = 500;
const SAMPLE_INTERVAL_MS = 10;
const CLEANUP_DEADLINE_MS = 5000;
const CANCEL_AFTER_ROWS = 1500;
const MAX_CELLS = 4_000_000;
const NANOSECONDS_PER_MS = 1_000_000;
const BYTES_PER_KIBIBYTE = 1024;
const VALUE_SCALE = 100;
const RECORD_ID_WIDTH = 6;
const COLUMN_LABEL_WIDTH = 2;
const COLUMN_RADIX = 26;
const FIRST_COLUMN_CODE = 65;
const VERIFIER_MAX_COLUMNS = COLUMN_RADIX * 2;
const MAX_ROW_REMAINDER = 128 * 1024;
const CASE_ENV = 'SHENNONG_INCREMENTAL_EXPORT_VERIFY_CASE';
const MEMORY_KEYS = ['rss', 'heapUsed', 'heapTotal', 'external', 'arrayBuffers'];
const CASES = [
  ...[1000, 10000, 50000, 100000].map(records => ({ id: `rows-${records}-columns-30`, records, columns: 30, outcome: 'complete' })),
  { id: 'cancel-paged-writing', records: 100000, columns: 30, outcome: 'cancel' },
  { id: 'reject-100000-columns-45', records: 100000, columns: 45, outcome: 'budget' },
];
const EXPECTED_PARTS = ['xl/worksheets/sheet1.xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/_rels/workbook.xml.rels', '_rels/.rels', '[Content_Types].xml'];

function readArguments() {
  const values = new Map();
  for (let index = 2; index < process.argv.length; index += 2) {
    const key = process.argv[index], value = process.argv[index + 1];
    assert(['--consumer-root', '--output-dir'].includes(key) && value && !values.has(key), 'Use --consumer-root <installed application> --output-dir <reports>');
    values.set(key, resolve(value));
  }
  assert(values.size === 2, 'Both --consumer-root and --output-dir are required');
  return { consumerRoot: values.get('--consumer-root'), outputDir: values.get('--output-dir') };
}

function describeError(error) {
  return { name: error?.name ?? 'Error', message: error?.message ?? String(error), stack: error?.stack };
}

function runtimeDetails() {
  return { node: process.version, platform: process.platform, arch: process.arch, systemTotalMemoryBytes: totalmem(), systemFreeMemoryBytes: freemem(), nodeHeapLimitBytes: getHeapStatistics().heap_size_limit,
    boundary: 'Actual Node and system resources; not an 8GB browser/device acceptance or real API measurement.' };
}

async function loadPublicDependencies(consumerRoot) {
  const require = createRequire(join(consumerRoot, 'package.json'));
  const identities = [], modules = {};
  for (const name of ['@shennong/hooks', '@shennong/plugins/office', 'fflate']) {
    const entry = require.resolve(name);
    assert(/\.(?:mjs|cjs|js)$/u.test(entry), `${name} must resolve to an installed compiled public entry`);
    const bytes = await readFile(entry);
    identities.push({ name, entry, sha256: createHash('sha256').update(bytes).digest('hex') });
    const imported = await import(pathToFileURL(entry).href);
    modules[name] = { ...imported.default, ...imported };
  }
  assert.equal(typeof modules['@shennong/hooks'].iteratePagedRecordPages, 'function');
  assert.equal(typeof modules['@shennong/plugins/office'].generateXlsxWorkbookFromRows, 'function');
  assert.equal(typeof modules.fflate.Unzip, 'function');
  return { identities, iteratePages: modules['@shennong/hooks'].iteratePagedRecordPages, writeWorkbook: modules['@shennong/plugins/office'].generateXlsxWorkbookFromRows, fflate: modules.fflate };
}

async function measure(task) {
  const before = process.memoryUsage(), sampledPeak = { ...before };
  const sampleMemory = () => {
    const current = process.memoryUsage();
    for (const key of MEMORY_KEYS) sampledPeak[key] = Math.max(sampledPeak[key], current[key]);
  };
  const delay = monitorEventLoopDelay({ resolution: SAMPLE_INTERVAL_MS });
  delay.enable();
  const interval = setInterval(sampleMemory, SAMPLE_INTERVAL_MS);
  const startedAt = new Date().toISOString(), started = performance.now();
  let value, error;
  try { value = await task(sampleMemory); }
  catch (caught) { error = caught; }
  finally { sampleMemory(); clearInterval(interval); }
  const elapsedMs = performance.now() - started, finishedAt = new Date().toISOString(), after = process.memoryUsage();
  await nextTurn();
  delay.disable();
  const samples = Number(delay.count);
  const milliseconds = value => samples && Number.isFinite(value) ? value / NANOSECONDS_PER_MS : null;
  return { value, error, metrics: { startedAt, finishedAt, elapsedMs,
    memory: { before, after, sampledPeak, sampleIntervalMs: SAMPLE_INTERVAL_MS, exactTransientPeak: false, processLifetimeMaxRssBytes: process.resourceUsage().maxRSS * BYTES_PER_KIBIBYTE },
    eventLoopDelayMs: { samples, measured: samples > 0, mean: milliseconds(delay.mean), max: milliseconds(delay.max), p95: milliseconds(delay.percentile(95)), p99: milliseconds(delay.percentile(99)), drain: 'One setImmediate turn after operation; excluded from elapsedMs' } } };
}

function headerValue(column) { return `字段${String(column + 1).padStart(COLUMN_LABEL_WIDTH, '0')}`; }
function dataValue(id, column) {
  if (column === 0) return `ID-${String(id).padStart(RECORD_ID_WIDTH, '0')}`;
  if (column === 1) return id;
  if (column === 2) return `名称<&>"'${id}`;
  if (column === 3) return `=ID(${id})`;
  if (column === 4) return id % 2 === 0;
  return id * VALUE_SCALE + column;
}

function createRowSource(definition, iteratePages, signal) {
  const ledger = { pageCalls: 0, sourceRecordsYielded: 0, outstandingPages: 0, peakOutstandingPages: 0, sourceClosed: false };
  const pages = Math.ceil(definition.records / PAGE_SIZE);
  let markClosed;
  const closed = new Promise(resolve => { markClosed = resolve; });
  async function readPage(context) {
    assert.equal(context.signal, signal);
    assert(!signal.aborted, 'A new page was requested after cancellation');
    assert.equal(context.pageIndex, ledger.pageCalls);
    assert.equal(context.pageSize, PAGE_SIZE);
    assert.equal(ledger.outstandingPages, 0, 'The previous page was not consumed before the next request');
    ledger.pageCalls += 1;
    ledger.outstandingPages += 1;
    ledger.peakOutstandingPages = Math.max(ledger.peakOutstandingPages, ledger.outstandingPages);
    const first = context.pageIndex * PAGE_SIZE;
    return { rows: Array.from({ length: Math.min(PAGE_SIZE, definition.records - first) }, (_, index) => ({ id: first + index + 1 })), total: definition.records, totalPages: pages, capacity: PAGE_SIZE, done: context.pageIndex + 1 === pages };
  }
  async function* rows() {
    try {
      yield Array.from({ length: definition.columns }, (_, column) => headerValue(column));
      for await (const page of iteratePages({ readPage, getKey: record => record.id, pageSize: PAGE_SIZE, maxPages: pages, maxRecords: definition.records, signal })) {
        assert.equal(page.progress.total, definition.records);
        assert.equal(page.progress.totalPages, pages);
        try {
          for (const record of page.rows) {
            ledger.sourceRecordsYielded += 1;
            yield Array.from({ length: definition.columns }, (_, column) => dataValue(record.id, column));
          }
        } finally { ledger.outstandingPages -= 1; }
      }
    } finally { ledger.sourceClosed = true; markClosed(); }
  }
  return { rows: rows(), ledger, closed, expectedPages: pages };
}

async function waitForCleanup(closed) {
  let timer;
  try {
    await Promise.race([closed, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Source cleanup did not complete within the diagnostic deadline')), CLEANUP_DEADLINE_MS); })]);
  } finally { clearTimeout(timer); }
}

function decodeXml(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  assert(!/&(?!(?:amp|lt|gt|quot|apos);)/u.test(text), 'Unexpected XML entity');
  return text.replace(/&(amp|lt|gt|quot|apos);/gu, (_match, name) => entities[name]);
}

function columnAddress(column) {
  assert(column < VERIFIER_MAX_COLUMNS, 'This verifier uses independent A..AZ coordinates');
  return column < COLUMN_RADIX ? String.fromCharCode(FIRST_COLUMN_CODE + column) : `A${String.fromCharCode(FIRST_COLUMN_CODE + column - COLUMN_RADIX)}`;
}

function verifyRow(xml, expectedRow, definition) {
  const row = /^<row\b([^>]*)>([\s\S]*)<\/row>$/u.exec(xml);
  assert(row && new RegExp(`\\br="${expectedRow}"(?:\\s|$)`, 'u').test(row[1]), `Unexpected row coordinate at ${expectedRow}`);
  const cells = /<c\b([^>]*)>([\s\S]*?)<\/c>/gu;
  let cell, column = 0, cursor = 0;
  while ((cell = cells.exec(row[2]))) {
    assert.equal(cell.index, cursor, 'Unexpected content between cells');
    const attributes = Object.fromEntries([...cell[1].matchAll(/([\w:]+)="([^"]*)"/gu)].map(match => [match[1], match[2]]));
    assert.equal(attributes.r, `${columnAddress(column)}${expectedRow}`);
    const expected = expectedRow === 1 ? headerValue(column) : dataValue(expectedRow - 1, column);
    let actual;
    if (typeof expected === 'string') {
      assert.equal(attributes.t, 'inlineStr');
      const text = /^<is><t\b[^>]*>([\s\S]*)<\/t><\/is>$/u.exec(cell[2]);
      assert(text, 'Expected literal inline text, not a formula');
      actual = decodeXml(text[1]);
    } else {
      const value = /^<v>([^<]*)<\/v>$/u.exec(cell[2]);
      assert(value, 'Expected one scalar value');
      if (typeof expected === 'boolean') { assert.equal(attributes.t, 'b'); assert(['0', '1'].includes(value[1])); actual = value[1] === '1'; }
      else { assert.equal(attributes.t, undefined); assert(value[1].trim()); actual = Number(value[1]); }
    }
    assert.equal(actual, expected, `Value mismatch at row ${expectedRow}, column ${column + 1}`);
    column += 1;
    cursor = cells.lastIndex;
  }
  assert.equal(cursor, row[2].length);
  assert.equal(column, definition.columns, `Missing/extra cells at row ${expectedRow}`);
}

async function readBack(blob, definition, fflate) {
  const seen = new Set(), completed = new Set(), decoder = new TextDecoder(), hash = createHash('sha256');
  let remainder = '', verifiedRows = 0, inflatedWorksheetBytes = 0, hasPrefix = false, failure;
  const unzip = new fflate.Unzip(file => {
    assert(EXPECTED_PARTS.includes(file.name) && !seen.has(file.name), `Unexpected or duplicate ZIP part ${file.name}`);
    seen.add(file.name);
    file.ondata = (error, bytes, final) => {
      if (failure) return;
      try {
        if (error) throw error;
        if (file.name === 'xl/worksheets/sheet1.xml') {
          inflatedWorksheetBytes += bytes.byteLength;
          remainder += decoder.decode(bytes, { stream: !final });
          let start = remainder.indexOf('<row '), end;
          while (start >= 0 && (end = remainder.indexOf('</row>', start)) >= 0) {
            if (!hasPrefix) { assert.equal(remainder.slice(0, start), '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'); hasPrefix = true; }
            else assert.equal(start, 0, 'Unexpected worksheet content');
            verifyRow(remainder.slice(start, end + '</row>'.length), verifiedRows + 1, definition);
            verifiedRows += 1;
            remainder = remainder.slice(end + '</row>'.length);
            start = remainder.indexOf('<row ');
          }
          assert(remainder.length < MAX_ROW_REMAINDER, 'Unexpectedly large unfinished synthetic row');
          if (final) { assert(hasPrefix); assert.equal(remainder, '</sheetData></worksheet>'); }
        }
        if (final) completed.add(file.name);
      } catch (caught) { failure = caught; file.terminate(); }
    };
    file.start();
  });
  unzip.register(fflate.UnzipInflate);
  for await (const chunk of blob.stream()) {
    hash.update(chunk);
    unzip.push(chunk, false);
    if (failure) throw failure;
  }
  unzip.push(new Uint8Array(), true);
  if (failure) throw failure;
  assert.deepEqual([...seen].sort(), [...EXPECTED_PARTS].sort());
  assert.deepEqual([...completed].sort(), [...EXPECTED_PARTS].sort());
  assert.equal(verifiedRows, definition.records + 1);
  return { verifiedRecords: verifiedRows - 1, verifiedRows, verifiedCells: verifiedRows * definition.columns, verifiedEveryCell: true, sha256: hash.digest('hex'), inflatedWorksheetBytes };
}

async function runCase(definition, consumerRoot) {
  const runtime = runtimeDetails();
  let dependencies;
  try { dependencies = await loadPublicDependencies(consumerRoot); }
  catch (error) { return { id: definition.id, status: 'FAIL', runtimeCompatible: false, error: describeError(error), runtime, boundary: 'Public Node import failed; browser verification NOT_RUN. No DOM/polyfill was installed.' }; }
  const controller = new AbortController(), source = createRowSource(definition, dependencies.iteratePages, controller.signal);
  let lastProgress, progressEvents = 0, callsAtCancel, cancelledAt;
  const generation = await measure(async sampleMemory => dependencies.writeWorkbook({ sheets: [{ name: 'Synthetic records', rows: source.rows }] }, {
    signal: controller.signal,
    onProgress: progress => {
      assert(progress.generatedRows >= (lastProgress?.generatedRows ?? 0));
      assert.equal(progress.generatedCells, progress.generatedRows * definition.columns);
      lastProgress = progress;
      progressEvents += 1;
      sampleMemory();
      if (definition.outcome === 'cancel' && !controller.signal.aborted && progress.generatedRows >= CANCEL_AFTER_ROWS) {
        callsAtCancel = source.ledger.pageCalls; cancelledAt = performance.now(); controller.abort();
      }
    },
  }));
  const report = { id: definition.id, definition, status: 'PASS', runtimeCompatible: true, runtime, identities: dependencies.identities,
    source: { ...source.ledger, pageSize: PAGE_SIZE, expectedPages: source.expectedPages, fixtureBusinessApiCalls: 0, globalNetworkObservation: 'NOT_RUN', mode: 'Deterministic synthetic pages; no network latency or business API' },
    generation: { ...generation.metrics, progressEvents, lastProgress, error: generation.error ? describeError(generation.error) : undefined, returnedBlob: generation.value instanceof Blob },
    boundary: 'Public installed package Node sample; sampled memory peaks, not constant-memory/browser/device/real-API acceptance.' };
  try {
    await waitForCleanup(source.closed);
    assert(source.ledger.sourceClosed);
    assert.equal(source.ledger.outstandingPages, 0);
    assert.equal(source.ledger.peakOutstandingPages, 1);
    if (definition.outcome === 'cancel') {
      assert.equal(generation.error?.name, 'AbortError'); assert.equal(generation.value, undefined);
      assert.equal(source.ledger.pageCalls, callsAtCancel, 'Pages continued after cancellation');
      assert(source.ledger.sourceRecordsYielded < definition.records);
      report.cancellation = { noSuccessfulFile: true, noContinuedPages: true, sourceCleanupMs: performance.now() - cancelledAt, cleanupDeadlineMs: CLEANUP_DEADLINE_MS };
    } else if (definition.outcome === 'budget') {
      assert(generation.error instanceof RangeError && /cells budget/u.test(generation.error.message)); assert.equal(generation.value, undefined);
      assert.equal(source.ledger.sourceRecordsYielded, Math.floor(MAX_CELLS / definition.columns), 'The budget was not reached by actual incremental consumption');
      report.budgetRejection = { maxCells: MAX_CELLS, noSuccessfulFile: true, actualRowsConsumedBeforeReject: source.ledger.sourceRecordsYielded };
    } else {
      if (generation.error) throw generation.error;
      assert(generation.value instanceof Blob);
      assert.equal(source.ledger.pageCalls, source.expectedPages);
      assert.equal(source.ledger.sourceRecordsYielded, definition.records);
      assert.equal(lastProgress.generatedRows, definition.records + 1);
      report.generation.outputBytes = generation.value.size;
      const verification = await measure(() => readBack(generation.value, definition, dependencies.fflate));
      report.readback = { ...verification.metrics, ...verification.value, measuredSeparatelyFromGeneration: true, error: verification.error ? describeError(verification.error) : undefined };
      if (verification.error) throw verification.error;
    }
  } catch (error) { report.status = 'FAIL'; report.error = describeError(error); }
  report.source = { ...report.source, ...source.ledger };
  return report;
}

async function writeReport(outputDir, name, report) {
  await writeFile(join(outputDir, name), `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

async function runChild(definition, args) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--consumer-root', args.consumerRoot, '--output-dir', args.outputDir], {
    cwd: args.consumerRoot, env: { ...process.env, [CASE_ENV]: definition.id }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.on('data', bytes => { stdout += bytes.toString(); });
  child.stderr.on('data', bytes => { stderr += bytes.toString(); });
  const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  await writeFile(join(args.outputDir, `${definition.id}.stdout.log`), stdout, { encoding: 'utf8', flag: 'wx' });
  await writeFile(join(args.outputDir, `${definition.id}.stderr.log`), stderr, { encoding: 'utf8', flag: 'wx' });
  const report = JSON.parse(await readFile(join(args.outputDir, `${definition.id}.json`), 'utf8'));
  if (exitCode !== 0 && report.status === 'PASS') { report.status = 'FAIL'; report.error = { message: 'Child exited nonzero despite a PASS report' }; }
  return { ...report, processExitCode: exitCode };
}

async function main() {
  const args = readArguments();
  await mkdir(args.outputDir, { recursive: true });
  const caseId = process.env[CASE_ENV];
  if (caseId) {
    const definition = CASES.find(candidate => candidate.id === caseId);
    assert(definition, 'Unknown internal verification case');
    let report;
    try { report = await runCase(definition, args.consumerRoot); }
    catch (error) { report = { id: caseId, status: 'FAIL', error: describeError(error), runtime: runtimeDetails(), boundary: 'A verification failure does not establish a product failure or success.' }; }
    await writeReport(args.outputDir, `${caseId}.json`, report);
    process.stdout.write(`${JSON.stringify({ id: caseId, status: report.status })}\n`);
    if (report.status !== 'PASS') process.exitCode = 1;
    return;
  }
  const results = [];
  for (const name of ['summary.json', ...CASES.flatMap(item => [`${item.id}.json`, `${item.id}.stdout.log`, `${item.id}.stderr.log`])]) {
    assert(!existsSync(join(args.outputDir, name)), `Use a new output directory; evidence already exists: ${name}`);
  }
  for (const definition of CASES) {
    if (results.some(result => result.runtimeCompatible === false)) { results.push({ id: definition.id, status: 'NOT_RUN', reason: 'Installed public Node import failed; do not retry using a DOM/polyfill' }); continue; }
    const report = await runChild(definition, args);
    results.push(report);
    process.stdout.write(`${JSON.stringify({ id: report.id, status: report.status, generationMs: report.generation?.elapsedMs, readbackMs: report.readback?.elapsedMs })}\n`);
  }
  const summary = { schemaVersion: 1, consumerRoot: args.consumerRoot, runtime: runtimeDetails(), results,
    counts: { passed: results.filter(result => result.status === 'PASS').length, failed: results.filter(result => result.status === 'FAIL').length, notRun: results.filter(result => result.status === 'NOT_RUN').length },
    boundary: 'Synthetic public API capacity/integrity evidence only. No business adoption, real API, browser or 8GB device claim; no XLSX files saved.' };
  await writeReport(args.outputDir, 'summary.json', summary);
  if (summary.counts.failed || summary.counts.notRun) process.exitCode = 1;
}

export { CASES, readBack };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { process.stderr.write(`${JSON.stringify(describeError(error))}\n`); process.exitCode = 1; });
}
