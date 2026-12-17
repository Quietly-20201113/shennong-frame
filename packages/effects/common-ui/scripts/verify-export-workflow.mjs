import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createExportCases } from './export-workflow-browser/checks.mjs';
import { createExportLayoutCases } from './export-workflow-browser/layout-checks.mjs';

const CASE_TIMEOUT_MS = 30000;
const ACTION_TIMEOUT_MS = 10000;
const ASSERTION_TIMEOUT_MS = 5000;
const PACKAGE_NAME = '@shennong/common-ui';
const normalizePath = value => value.replaceAll('\\', '/');
const hashBytes = bytes => createHash('sha256').update(bytes).digest('hex');
const here = dirname(fileURLToPath(import.meta.url));
const sourceRoot = resolve(here, 'export-workflow-browser');
const frameworkRoot = resolve(here, '../../../..');

function readArgument(name) {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value || value.startsWith('--')) throw new Error(`Required argument: ${name}`);
  return resolve(value);
}

async function readManifest(entry) {
  for (let directory = dirname(entry); directory !== dirname(directory); directory = dirname(directory)) {
    const path = resolve(directory, 'package.json');
    if (!existsSync(path)) continue;
    const manifest = JSON.parse(await readFile(path, 'utf8'));
    if (manifest.name === PACKAGE_NAME) return { manifest, path };
  }
  throw new Error('Installed common-ui manifest was not found.');
}

function contentType(path) {
  if (path.endsWith('.js')) return 'text/javascript;charset=utf-8';
  if (path.endsWith('.css')) return 'text/css;charset=utf-8';
  if (path.endsWith('.svg')) return 'image/svg+xml';
  return 'text/html;charset=utf-8';
}

function withCaseBudget(task) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Case exceeded the unchanged ${CASE_TIMEOUT_MS}ms budget`)), CASE_TIMEOUT_MS);
  });
  return Promise.race([task(), timeout]).finally(() => clearTimeout(timer));
}

const consumerRoot = readArgument('--consumer-root');
const outputRoot = readArgument('--output-dir');
const relativeOutput = normalizePath(relative(consumerRoot, outputRoot));
assert.ok(relativeOutput.startsWith('.cache/') || relativeOutput.startsWith('node_modules/.e2e/'), 'Evidence output must be a new directory inside the explicit consumer cache.');
assert.ok(!existsSync(outputRoot), 'Use a new output directory; prior results must not be overwritten.');
const consumerRequire = createRequire(resolve(consumerRoot, 'package.json'));
const publicEntry = consumerRequire.resolve('@shennong/common-ui/antdv');
const publicStyle = consumerRequire.resolve('@shennong/common-ui/style.css');
const designStyle = consumerRequire.resolve('@shennong-core/design/style.css');
assert.ok(normalizePath(publicEntry).includes('/node_modules/'), 'The public entry must come from an installed package.');
assert.ok(!normalizePath(publicEntry).startsWith(normalizePath(frameworkRoot)), 'A framework source entry cannot stand in for an installed consumer.');
const { manifest, path: manifestPath } = await readManifest(publicEntry);
const { build } = await import(pathToFileURL(consumerRequire.resolve('vite')).href);
const { chromium, expect: defaultExpect } = consumerRequire('@playwright/test');
const expect = defaultExpect.configure({ timeout: ASSERTION_TIMEOUT_MS });
const cases = [...createExportCases(expect), ...createExportLayoutCases(expect)];
await mkdir(dirname(outputRoot), { recursive: true });
await mkdir(outputRoot);
const fixtureRoot = resolve(outputRoot, 'consumer-fixture');
await mkdir(fixtureRoot);
for (const file of ['index.html', 'main.ts']) await copyFile(resolve(sourceRoot, file), resolve(fixtureRoot, file));
const sourcePaths = [fileURLToPath(import.meta.url), resolve(sourceRoot, 'checks.mjs'), resolve(sourceRoot, 'layout-checks.mjs'), resolve(sourceRoot, 'index.html'), resolve(sourceRoot, 'main.ts')];
const report = {
  scope: 'Public installed export component only; no business entry adoption or actual-API verification.',
  startedAt: new Date().toISOString(), consumerRoot,
  installedPackage: { name: manifest.name, version: manifest.version, entry: publicEntry, manifestHash: hashBytes(await readFile(manifestPath)), publicEntryHash: hashBytes(await readFile(publicEntry)), styleHash: hashBytes(await readFile(publicStyle)) },
  sourceIdentities: await Promise.all(sourcePaths.map(async path => ({ path, hash: hashBytes(await readFile(path)) }))),
  budgets: { case: CASE_TIMEOUT_MS, action: ACTION_TIMEOUT_MS, assertion: ASSERTION_TIMEOUT_MS, automaticRetries: 0 },
  cases: cases.map(testCase => ({ name: testCase.name, status: 'NOT_RUN' })),
  visuals: [], buttonStates: [], ordinaryButtonIsolation: [], layoutSnapshots: [], pinnedProgress: [], contrastFailures: [], errors: [], writes: [], foreignRequests: [],
  unverified: ['native browser zoom', 'physical devices and mobile downloads', '8GB/16GB hardware performance', 'real business APIs', '57 business runners using new paged/incremental mode', 'browser-native leave prompt behavior'],
};
let browser;
let server;
let failure;
try {
  const bundled = await build({
    configFile: false, root: fixtureRoot, base: '/', logLevel: 'warn',
    resolve: {
      alias: [
        { find: /^@shennong\/common-ui\/antdv$/u, replacement: publicEntry },
        { find: /^@shennong\/common-ui\/style\.css$/u, replacement: publicStyle },
        { find: /^@shennong-core\/design\/style\.css$/u, replacement: designStyle },
      ],
      dedupe: ['vue', 'vue-router', 'ant-design-vue'],
    },
    build: { write: false, minify: false, target: 'es2022', sourcemap: false },
  });
  const outputs = (Array.isArray(bundled) ? bundled : [bundled]).flatMap(bundle => bundle.output);
  const modules = [...new Set(outputs.filter(item => item.type === 'chunk').flatMap(item => Object.keys(item.modules)))];
  assert.ok(modules.some(module => normalizePath(module).split('?')[0] === normalizePath(publicEntry)), 'The installed public entry was not present in the actual bundle.');
  assert.ok(!modules.some(module => normalizePath(module).startsWith(normalizePath(frameworkRoot))), 'Framework source leaked into installed-component validation.');
  await writeFile(resolve(outputRoot, 'module-provenance.json'), JSON.stringify({ publicEntry, modules }, null, 2), { flag: 'wx' });
  const files = new Map(outputs.map(item => [`/${item.fileName}`, { bytes: Buffer.from(item.type === 'chunk' ? item.code : item.source), type: contentType(item.fileName) }]));
  assert.ok(files.has('/index.html'), 'The consumer build did not produce index.html.');
  report.buildFiles = [...files].map(([path, file]) => ({ path, bytes: file.bytes.length, hash: hashBytes(file.bytes) }));
  server = createServer((request, response) => {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    if (path === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) { response.writeHead(404); response.end('Not found'); return; }
    response.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-store' });
    response.end(file.bytes);
  });
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolveListen); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
  report.browser = await browser.version();
  for (const [index, testCase] of cases.entries()) {
    const result = report.cases[index];
    const context = await browser.newContext({ viewport: testCase.viewport ?? { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const downloads = [];
    const errorsAtStart = report.errors.length;
    const contrastsAtStart = report.contrastFailures.length;
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    page.on('download', download => downloads.push(download.suggestedFilename()));
    page.on('pageerror', error => report.errors.push({ case: testCase.name, type: 'pageerror', message: error.message }));
    page.on('console', entry => { if (['error', 'warning'].includes(entry.type())) report.errors.push({ case: testCase.name, type: entry.type(), message: entry.text() }); });
    page.on('request', request => {
      if (!['GET', 'HEAD'].includes(request.method())) report.writes.push({ case: testCase.name, method: request.method(), url: request.url() });
      if (!request.url().startsWith(origin)) report.foreignRequests.push({ case: testCase.name, url: request.url() });
    });
    result.startedAt = new Date().toISOString();
    try {
      await withCaseBudget(async () => {
        await page.goto(`${origin}/?theme=${testCase.theme}#/export`);
        await expect(page.getByRole('heading', { name: '公共导出安装态验证', exact: true })).toBeVisible();
        await testCase.run(page, report);
        assert.equal(downloads.length, testCase.expectedDownloads ?? 0, `${testCase.name}: unexpected browser download count`);
        assert.equal(report.errors.length, errorsAtStart, `${testCase.name}: browser errors or warnings`);
        assert.deepEqual(report.writes, [], 'An isolated public export fixture must not write business data.');
        assert.deepEqual(report.foreignRequests, [], 'Unexpected external network dependency.');
      });
      result.status = report.contrastFailures.length === contrastsAtStart ? 'PASS' : 'BLOCKED';
      if (result.status === 'BLOCKED') throw new Error(`${testCase.name}: text contrast is below the unchanged 4.5 requirement`);
    } catch (error) {
      result.status = result.status === 'BLOCKED' ? 'BLOCKED' : 'FAIL';
      result.error = error instanceof Error ? error.message : String(error);
      failure = error;
    } finally {
      result.finishedAt = new Date().toISOString();
      result.downloads = downloads;
      await page.screenshot({ path: resolve(outputRoot, `${testCase.name}.png`), fullPage: true }).catch(error => { result.screenshotError = String(error); });
      await context.tracing.stop({ path: resolve(outputRoot, `${testCase.name}.trace.zip`) });
      await context.close();
    }
    process.stdout.write(`${testCase.name}: ${result.status}\n`);
    if (failure) break;
  }
} catch (error) {
  failure ??= error;
  report.fatal = error instanceof Error ? error.stack : String(error);
} finally {
  const cleanup = [];
  if (browser) cleanup.push(browser.close());
  if (server?.listening) cleanup.push(new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose())));
  const settledCleanup = await Promise.allSettled(cleanup);
  const cleanupErrors = settledCleanup.filter(result => result.status === 'rejected').map(result => result.reason);
  if (cleanupErrors.length) {
    report.cleanupErrors = cleanupErrors.map(error => String(error));
    failure ??= cleanupErrors[0];
  }
  report.finishedAt = new Date().toISOString();
  report.counts = Object.fromEntries(['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'].map(status => [status, report.cases.filter(testCase => testCase.status === status).length]));
  report.status = failure ? 'BLOCKED' : 'PASS';
  await writeFile(resolve(outputRoot, 'result.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
}
process.stdout.write(`${JSON.stringify({ status: report.status, counts: report.counts, outputRoot, contrastFailures: report.contrastFailures.length, errors: report.errors.length, writes: report.writes.length })}\n`);
if (failure) throw failure;
