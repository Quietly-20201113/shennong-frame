import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMMON_UI_PREVIEW_VERSION, verifyArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { buildConsumer, verifyWordExcelPlugins } from './document-preview-consumer/build.mjs';
import { JOINT_VIEWPORTS } from './document-preview-consumer/fixtures.mjs';
import { installNativeCounters } from './document-preview-consumer/resources.mjs';
import { verifyViewport } from './document-preview-consumer/checks.mjs';
import { verifyLifecycle } from './document-preview-consumer/lifecycle.mjs';
import { compileJointPublicTypes, reuseJointPublicTypes } from './document-preview-consumer/public-types.mjs';

export const JOINT_TRACE_OPTIONS = Object.freeze({ screenshots: true, snapshots: false, sources: true });
export function assertConsoleClean(messages) {
  assert.deepEqual(messages.filter((entry) => ['error', 'warn', 'warning'].includes(entry.type) || entry.text.includes('[Vue warn]')), [], 'Actual consumer console errors/warnings');
}

export function missingJointInputs(inputs) {
  return inputs.length < 5 || inputs.some((input) => !input) ? {
    status: 'BLOCKED', browserStarted: false, published: false,
    blockers: ['ACTUAL_SAME_TAR: require both actual tar/receipts and installed consumer; Word/Excel does not wait for PDF.'],
  } : undefined;
}
export async function runJointBrowser(receiptPath, archive, pluginsReceipt, pluginsArchive, toolchainRoot, priorTypesReport, outputRoot) {
  const ui = verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION);
  const plugins = verifyArtifactIdentity(pluginsReceipt, pluginsArchive, '@shennong/plugins', '5.7.4-document-preview.20261009.1');
  verifyWordExcelPlugins(plugins);
  const receiptRoot = outputRoot ? resolve(outputRoot) : dirname(receiptPath);
  if (outputRoot) mkdirSync(receiptRoot);
  const runRoot = resolve(receiptRoot, `joint-word-excel-${randomUUID()}`);
  mkdirSync(runRoot);
  const report = { status: 'running', scope: ['docx', 'xlsx'], deferred: ['pdf'], commonUiSha256: ui.sha256, pluginsSha256: plugins.sha256, runRoot, traceOptions: JOINT_TRACE_OPTIONS, cases: [], published: false, browserStarted: false };
  let browser, server;
  const save = () => writeFileSync(resolve(runRoot, 'report.json'), JSON.stringify(report, null, 2));
  save(); console.log(JSON.stringify({ status: 'started', runRoot, commonUiSha256: ui.sha256, pluginsSha256: plugins.sha256 }));
  try {
    report.publicTypes = priorTypesReport ? reuseJointPublicTypes(priorTypesReport, ui, plugins, toolchainRoot) : compileJointPublicTypes(runRoot, ui, plugins, toolchainRoot);
    const builds = new Map();
    for (const base of ['/', '/design/']) builds.set(base, await buildConsumer(runRoot, ui, plugins, toolchainRoot, base));
    const files = new Map([...builds.values()].flatMap(({ files }) => [...files]));
    const misses = [];
    server = createServer((request, response) => {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path.endsWith('/favicon.ico')) { response.writeHead(204); response.end(); return; }
      const file = files.get(path);
      if (!file) { misses.push(path); response.writeHead(404, { 'Content-Type': 'text/plain' }); response.end('Missing actual built asset'); return; }
      response.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); response.end(file.bytes);
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const base of builds.keys()) {
      const response = await fetch(origin + base + 'index.html');
      assert(response.ok && response.headers.get('content-type') === 'text/html', 'Typed static health precondition');
    }
    const require = createRequire(resolve(toolchainRoot, 'package.json'));
    const { chromium, expect: baseExpect } = require('@playwright/test');
    const expect = baseExpect.configure({ timeout: 15000 });
    browser = await chromium.launch({ headless: true }); report.browserStarted = true; save();
    for (const base of builds.keys()) for (const viewport of JOINT_VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, timezoneId: base === '/' ? 'America/Los_Angeles' : 'Asia/Shanghai' });
      await context.tracing.start(JOINT_TRACE_OPTIONS);
      await context.addInitScript(installNativeCounters);
      const external = [], errors = [], failedRequests = [], consoleMessages = [];
      const page = await context.newPage();
      const name = `${base === '/' ? 'root' : 'design'}-${viewport.name}`;
      const result = { name, base, viewport, status: 'running', external, errors, failedRequests, console: consoleMessages };
      report.cases.push(result); save();
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => consoleMessages.push({ type: message.type(), text: message.text(), location: message.location(), time: Date.now() }));
      page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), failure: request.failure()?.errorText }));
      await page.route('**/*', (route) => {
        if (route.request().url().startsWith(origin + '/')) return route.continue();
        external.push(route.request().url()); return route.abort();
      });
      try {
        await page.goto(origin + base + 'index.html', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.jointPreview || !!window.jointPreviewInitializationError);
        assert.equal(await page.evaluate(() => window.jointPreviewInitializationError), undefined);
        result.documents = await page.evaluate(() => window.jointPreview.prepare());
        result.formats = await verifyViewport(page, expect, viewport);
        if (viewport.name === 'wide') result.lifecycle = await verifyLifecycle(page, expect);
        assert.deepEqual(errors, [], 'Actual consumer runtime errors');
        assertConsoleClean(consoleMessages);
        assert.deepEqual(failedRequests, [], 'Actual built resources must load without failure');
        assert.deepEqual(external, [], 'Preview must not use external network');
        assert.deepEqual(misses, [], 'No missing module/HTML fallback');
        result.status = 'passed';
        console.log(JSON.stringify({ status: 'case-passed', name, formats: ['docx', 'xlsx'] }));
      } catch (cause) {
        result.status = 'failed'; result.error = String(cause);
        await page.screenshot({ path: resolve(runRoot, `${name}-failed.png`), fullPage: true });
        throw cause;
      } finally {
        await context.tracing.stop({ path: resolve(runRoot, `${name}.zip`) }); await context.close();
        try { assertConsoleClean(consoleMessages); }
        catch (cause) { result.status = 'failed'; result.error = String(cause); throw cause; }
        finally { save(); }
      }
    }
    verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION);
    verifyArtifactIdentity(pluginsReceipt, pluginsArchive, '@shennong/plugins', '5.7.4-document-preview.20261009.1');
    report.status = 'passed';
    writeFileSync(resolve(receiptRoot, 'joint-browser.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
    return report;
  } catch (cause) { report.status = 'failed'; report.error = String(cause); throw cause; }
  finally { await browser?.close(); if (server) await new Promise((resolve) => server.close(resolve)); save(); }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const inputs = process.argv.slice(2), blocked = missingJointInputs(inputs);
  if (blocked) { console.error(JSON.stringify(blocked)); process.exitCode = 2; }
  else {
    try { const report = await runJointBrowser(...inputs); console.log(JSON.stringify({ status: report.status, runRoot: report.runRoot, cases: report.cases.length, commonUiSha256: report.commonUiSha256, pluginsSha256: report.pluginsSha256, published: false })); }
    catch (cause) { console.error(JSON.stringify({ status: 'failed', error: String(cause), published: false })); process.exitCode = 1; }
  }
}
