import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { freemem, totalmem } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CASES, readBack } from './verify-incremental-export.mjs';

const CASE_TIMEOUT_MS = 90_000;
const ACTION_TIMEOUT_MS = 10_000;
const HEAP_SAMPLE_INTERVAL_MS = 50;
const here = dirname(fileURLToPath(import.meta.url));
const frameworkRoot = resolve(here, '../../../..');
const fixtureSource = resolve(here, 'incremental-export-browser/main.ts');
const normalizePath = value => value.replaceAll('\\', '/');
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex');
const describeError = error => ({ name: error?.name ?? 'Error', message: error?.message ?? String(error), stack: error?.stack });

function readArguments() {
  const values = new Map();
  for (let index = 2; index < process.argv.length; index += 2) {
    const key = process.argv[index], value = process.argv[index + 1];
    assert(['--consumer-root', '--output-dir'].includes(key) && value && !values.has(key), 'Use --consumer-root <installed application> --output-dir <new reports>');
    values.set(key, resolve(value));
  }
  assert.equal(values.size, 2);
  return { consumerRoot: values.get('--consumer-root'), outputDir: values.get('--output-dir') };
}

function isWithin(root, path) {
  const normalizedRoot = `${normalizePath(root).toLowerCase()}/`;
  return normalizePath(path).toLowerCase().startsWith(normalizedRoot);
}

async function identifyPublicEntry(require, name) {
  const entry = require.resolve(name);
  assert(/\.(?:mjs|cjs|js)$/u.test(entry) && normalizePath(entry).includes('/node_modules/'), `${name} must resolve to a compiled installed public entry`);
  assert(!isWithin(frameworkRoot, entry), 'Framework checkout cannot stand in for the installed consumer');
  return { name, entry, sha256: hashBytes(await readFile(entry)) };
}

function contentType(path) {
  if (path.endsWith('.js')) return 'text/javascript;charset=utf-8';
  if (path.endsWith('.css')) return 'text/css;charset=utf-8';
  return 'text/html;charset=utf-8';
}

async function buildFixture(consumerRequire, outputDir, identities) {
  const fixtureRoot = resolve(outputDir, 'consumer-fixture');
  await mkdir(fixtureRoot);
  await copyFile(fixtureSource, resolve(fixtureRoot, 'main.ts'));
  const definitions = JSON.stringify(CASES).replaceAll('<', '\\u003c');
  await writeFile(resolve(fixtureRoot, 'index.html'), `<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>公共增量导出容量验证</title><body><h1>公共增量导出容量验证</h1><button id="start" type="button">开始合成导出</button><button id="probe" type="button">响应探针</button><output id="counter">0</output><output id="status">就绪</output><script id="definitions" type="application/json">${definitions}</script><script type="module" src="/main.ts"></script></body></html>`, { flag: 'wx' });
  const { build } = await import(pathToFileURL(consumerRequire.resolve('vite')).href);
  const bundles = await build({ configFile: false, root: fixtureRoot, base: '/', logLevel: 'warn',
    resolve: { alias: identities.filter(identity => identity.name !== 'fflate').map(identity => ({ find: new RegExp(`^${identity.name.replaceAll('/', '\\/')}$`, 'u'), replacement: identity.entry })) },
    build: { write: false, minify: false, target: 'es2022', sourcemap: false } });
  const outputs = (Array.isArray(bundles) ? bundles : [bundles]).flatMap(bundle => bundle.output);
  const modules = [...new Set(outputs.filter(item => item.type === 'chunk').flatMap(item => Object.keys(item.modules)))];
  for (const identity of identities.filter(identity => identity.name !== 'fflate')) assert(modules.some(module => normalizePath(module).split('?')[0] === normalizePath(identity.entry)), `Installed public entry was absent from the browser bundle: ${identity.name}`);
  assert(!modules.some(module => isWithin(frameworkRoot, module)), 'Framework source leaked into installed-package validation');
  await writeFile(resolve(outputDir, 'module-provenance.json'), `${JSON.stringify({ identities, modules }, null, 2)}\n`, { flag: 'wx' });
  const files = new Map(outputs.map(item => [`/${item.fileName}`, { bytes: Buffer.from(item.type === 'chunk' ? item.code : item.source), type: contentType(item.fileName) }]));
  assert(files.has('/index.html'));
  return { files, buildFiles: [...files].map(([path, file]) => ({ path, bytes: file.bytes.length, sha256: hashBytes(file.bytes) })) };
}

async function openServer(files) {
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    if (path === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    const file = files.get(path === '/' ? '/index.html' : path);
    response.writeHead(file ? 200 : 404, { 'Content-Type': file?.type ?? 'text/plain', 'Cache-Control': 'no-store' });
    response.end(file?.bytes ?? 'Not found');
  });
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolveListen); });
  const address = server.address();
  assert(address && typeof address === 'object');
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function sampleHeap(session) {
  await session.send('Performance.enable');
  const samples = [];
  let timer, pending, isStopped = false;
  async function sample() {
    const response = await session.send('Performance.getMetrics');
    const metrics = Object.fromEntries(response.metrics.map(metric => [metric.name, metric.value]));
    assert(Number.isFinite(metrics.JSHeapUsedSize) && Number.isFinite(metrics.JSHeapTotalSize), 'Chromium did not expose the requested JS heap metrics');
    samples.push({ nodeObservedAt: new Date().toISOString(), timestamp: metrics.Timestamp, used: metrics.JSHeapUsedSize, total: metrics.JSHeapTotalSize });
  }
  await sample();
  function schedule() {
    timer = setTimeout(() => {
      pending = sample().catch(error => { samples.push({ error: describeError(error) }); }).finally(() => { if (!isStopped) schedule(); });
    }, HEAP_SAMPLE_INTERVAL_MS);
  }
  schedule();
  return async () => {
    isStopped = true;
    clearTimeout(timer);
    await pending;
    await sample();
    const valid = samples.filter(sample => Number.isFinite(sample.used));
    return { samples, sampledPeakBytes: valid.length ? Math.max(...valid.map(sample => sample.used)) : null, sampleIntervalMs: HEAP_SAMPLE_INTERVAL_MS, exactTransientPeak: false, window: 'Immediately before the real start click through generation completion observed by Playwright; excludes Node readback' };
  };
}

function withCaseBudget(task) {
  let timer;
  const deadline = performance.now() + CASE_TIMEOUT_MS;
  const remaining = () => {
    const budget = deadline - performance.now();
    assert(budget > 0, `Case exceeded its predeclared ${CASE_TIMEOUT_MS}ms budget`);
    return Math.max(1, Math.floor(budget));
  };
  return Promise.race([task(remaining), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Case exceeded its predeclared ${CASE_TIMEOUT_MS}ms budget`)), CASE_TIMEOUT_MS); })]).finally(() => clearTimeout(timer));
}

async function runCase(definition, browser, origin, outputDir, fflate) {
  const result = { id: definition.id, definition, status: 'FAIL', startedAt: new Date().toISOString(), caseTimeoutMs: CASE_TIMEOUT_MS, errors: [], writes: [], foreignRequests: [], downloads: [] };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  let stopHeap, session, generationStopped = false;
  let markDownloaded;
  const firstDownload = new Promise(resolveDownload => { markDownloaded = resolveDownload; });
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);
  page.on('pageerror', error => result.errors.push(describeError(error)));
  page.on('request', request => {
    if (!['GET', 'HEAD'].includes(request.method())) result.writes.push({ method: request.method(), url: request.url() });
    if (!request.url().startsWith(`${origin}/`) && !request.url().startsWith('blob:')) result.foreignRequests.push(request.url());
  });
  page.on('download', download => { result.downloads.push(download); markDownloaded(download); });
  try {
    await withCaseBudget(async remaining => {
      await page.goto(`${origin}/?case=${encodeURIComponent(definition.id)}`, { timeout: remaining() });
      await page.waitForFunction(() => window.incrementalExportFixture?.ready, null, { timeout: remaining() });
      session = await context.newCDPSession(page);
      stopHeap = await sampleHeap(session);
      await page.getByRole('button', { name: '开始合成导出', exact: true }).click({ timeout: Math.min(ACTION_TIMEOUT_MS, remaining()) });
      await page.waitForFunction(() => window.incrementalExportFixture.done || (window.incrementalExportFixture.lastProgress?.generatedRows ?? 0) > 0, null, { timeout: remaining() });
      await page.getByRole('button', { name: '响应探针', exact: true }).click({ timeout: Math.min(ACTION_TIMEOUT_MS, remaining()) });
      await page.waitForFunction(() => window.incrementalExportFixture.done, null, { timeout: remaining() });
      result.browserHeap = await stopHeap();
      generationStopped = true;
      assert(!result.browserHeap.samples.some(sample => sample.error), 'A browser heap sample failed');
      const fixture = await page.evaluate(() => ({ report: window.incrementalExportFixture.report, probeClicks: window.incrementalExportFixture.probeClicks, probeDuringGeneration: window.incrementalExportFixture.probeDuringGeneration }));
      assert(fixture.report, 'Browser fixture produced no report');
      Object.assign(result, fixture.report, { startInteraction: 'Playwright real button click', responsiveness: { probeClicks: fixture.probeClicks, probeDuringGeneration: fixture.probeDuringGeneration, observedDuringGeneration: fixture.probeDuringGeneration > 0, boundary: 'A short generation may finish before the real probe click; no artificial slowdown was inserted.' } });
      assert(fixture.probeClicks >= 1, 'The same-page probe button did not respond');
      assert.equal(fixture.report.status, 'PASS', JSON.stringify(fixture.report.error));
      assert.deepEqual(result.errors, []);
      assert.deepEqual(result.writes, []);
      assert.deepEqual(result.foreignRequests, []);
      const expectedDownloads = definition.outcome === 'complete' ? 1 : 0;
      if (expectedDownloads) await firstDownload;
      assert.equal(result.downloads.length, expectedDownloads, 'A failed or incomplete generation must not create a successful file');
      if (expectedDownloads) {
        const download = result.downloads[0];
        assert.equal(download.suggestedFilename(), `${definition.id}.xlsx`);
        const downloadedPath = resolve(outputDir, download.suggestedFilename());
        assert(!existsSync(downloadedPath));
        await download.saveAs(downloadedPath);
        assert.equal(await download.failure(), null);
        const bytes = await readFile(downloadedPath);
        assert.equal(bytes.byteLength, result.generation.outputBytes);
        const readbackStarted = performance.now(), memoryBefore = process.memoryUsage();
        const verification = await readBack(new Blob([bytes]), definition, fflate);
        remaining();
        result.readback = { ...verification, elapsedMs: performance.now() - readbackStarted, memoryBefore, memoryAfter: process.memoryUsage(), measuredSeparatelyFromBrowserGeneration: true, file: downloadedPath };
      }
      result.status = 'PASS';
    });
  } catch (error) { result.status = 'FAIL'; result.error = describeError(error); }
  finally {
    if (stopHeap && !generationStopped) {
      try { result.browserHeap = await stopHeap(); } catch (error) { result.heapCleanupError = describeError(error); }
    }
    try { await page.evaluate(() => window.incrementalExportFixture?.release()); } catch (error) { result.fixtureCleanupError = describeError(error); }
    result.downloads = result.downloads.map(download => download.suggestedFilename());
    if (session) await session.detach().catch(error => { result.cdpCleanupError = describeError(error); });
    await context.close();
    result.finishedAt = new Date().toISOString();
  }
  await writeFile(resolve(outputDir, `${definition.id}.json`), `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' });
  return result;
}

async function main() {
  const args = readArguments();
  const relativeOutput = normalizePath(relative(args.consumerRoot, args.outputDir));
  assert(relativeOutput.startsWith('.cache/') || relativeOutput.startsWith('node_modules/.e2e/'), 'Use a dedicated consumer cache output directory');
  assert(!existsSync(args.outputDir), 'Use a new directory; prior evidence must remain unchanged');
  const consumerRequire = createRequire(resolve(args.consumerRoot, 'package.json'));
  const identities = await Promise.all(['@shennong/hooks', '@shennong/plugins/office', 'fflate'].map(name => identifyPublicEntry(consumerRequire, name)));
  const importedFflate = await import(pathToFileURL(identities.find(identity => identity.name === 'fflate').entry).href);
  const fflate = { ...importedFflate.default, ...importedFflate };
  const { chromium } = consumerRequire('@playwright/test');
  await mkdir(dirname(args.outputDir), { recursive: true });
  await mkdir(args.outputDir);
  const report = { schemaVersion: 1, startedAt: new Date().toISOString(), consumerRoot: args.consumerRoot, identities,
    runtime: { node: process.version, platform: process.platform, arch: process.arch, systemTotalMemoryBytes: totalmem(), systemFreeMemoryBytes: freemem() },
    budgets: { caseTimeoutMs: CASE_TIMEOUT_MS, actionTimeoutMs: ACTION_TIMEOUT_MS, automaticRetries: 0, pageSize: 500, maxCells: 4_000_000, policy: 'Fixed before the first browser run; no performance acceptance threshold was specified' },
    sourceIdentities: await Promise.all([fileURLToPath(import.meta.url), fixtureSource, resolve(here, 'verify-incremental-export.mjs')].map(async path => ({ path, sha256: hashBytes(await readFile(path)) }))),
    results: [], boundary: 'Six unchanged synthetic samples using installed public packages in Chromium. Original Node import failure retained independently. No 57-business-runner adoption, real API, physical-device, 8GB or constant-memory acceptance.' };
  let server, browser, failure;
  try {
    const fixture = await buildFixture(consumerRequire, args.outputDir, identities);
    report.buildFiles = fixture.buildFiles;
    const serving = await openServer(fixture.files);
    server = serving.server;
    browser = await chromium.launch({ headless: true });
    report.runtime.browser = await browser.version();
    for (const definition of CASES) {
      const result = await runCase(definition, browser, serving.origin, args.outputDir, fflate);
      report.results.push(result);
      process.stdout.write(`${JSON.stringify({ id: result.id, status: result.status, generationMs: result.generation?.elapsedMs, readbackMs: result.readback?.elapsedMs })}\n`);
    }
  } catch (error) { failure = error; report.fatal = describeError(error); }
  finally {
    for (const definition of CASES) if (!report.results.some(result => result.id === definition.id)) report.results.push({ id: definition.id, status: 'NOT_RUN', reason: 'Isolated browser verification setup or execution failed; no workaround/polyfill was applied' });
    const cleanup = [];
    if (browser) cleanup.push(browser.close());
    if (server?.listening) { server.closeAllConnections(); cleanup.push(new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()))); }
    const settled = await Promise.allSettled(cleanup);
    report.cleanupErrors = settled.filter(result => result.status === 'rejected').map(result => describeError(result.reason));
    report.counts = Object.fromEntries(['PASS', 'FAIL', 'NOT_RUN'].map(status => [status, report.results.filter(result => result.status === status).length]));
    report.status = failure || report.cleanupErrors.length || report.counts.FAIL || report.counts.NOT_RUN ? 'FAIL' : 'PASS';
    report.finishedAt = new Date().toISOString();
    await writeFile(resolve(args.outputDir, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  }
  process.stdout.write(`${JSON.stringify({ status: report.status, counts: report.counts, outputDir: args.outputDir })}\n`);
  if (report.status !== 'PASS') process.exitCode = 1;
}

main().catch(error => { process.stderr.write(`${JSON.stringify(describeError(error))}\n`); process.exitCode = 1; });
