import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';
import { verifyPreviewArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { createPreviewBrowserFixtures } from './document-preview-browser-fixtures.mjs';
import { previewBrowserConsumer } from './document-preview-browser-consumer.mjs';

const [receiptPath, archivePath, requestedReportPath] = process.argv.slice(2).map((path) => resolve(path));
const browserReportPath = requestedReportPath ?? resolve(dirname(receiptPath), 'browser.json');
assert.equal(dirname(browserReportPath), dirname(receiptPath), 'Browser report must belong to this artifact run');
const { packedRoot, sha256 } = verifyPreviewArtifactIdentity(receiptPath, archivePath);
const manifest = JSON.parse(readFileSync(resolve(packedRoot, 'package.json'), 'utf8'));
const aliases = ['docx', 'xlsx'].map((format) => ({ find: `@shennong/plugins/document-preview/${format}`, replacement: resolve(packedRoot, manifest.exports[`./document-preview/${format}`].default) }));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const zeroResources = { urls: 0, bitmaps: 0, canvases: 0, hosts: 0, workers: 0 };
const report = [];
const browser = await chromium.launch({ headless: true });
try {
  const fixtures = await createPreviewBrowserFixtures(browser);
  for (const base of ['/', '/design/']) {
    const root = mkdtempSync(resolve(dirname(receiptPath), base === '/' ? 'consumer-root-' : 'consumer-design-'));
    writeFileSync(resolve(root, 'probe.mjs'), previewBrowserConsumer);
    writeFileSync(resolve(root, 'index.html'), '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><script type="module" src="./probe.mjs"></script></body></html>');
    const output = await build({ root, base, configFile: false, logLevel: 'warn', resolve: { alias: aliases }, build: { target: 'es2015', write: false, minify: true } });
    const bundle = Array.isArray(output) ? output[0] : output;
    const emitted = new Map(bundle.output.map((entry) => [entry.fileName, Buffer.from(entry.type === 'chunk' ? entry.code : entry.source)]));
    for (const entry of bundle.output) {
      if (entry.type === 'chunk') {
        assert.ok(!entry.imports.concat(entry.dynamicImports).some((name) => name.startsWith('node:')), `Node import ${entry.fileName}`);
        assert.ok(!/pdfjs|pdfium|embedpdf|(?:from\s*|import\s*\(|require\s*\()\s*['"]node:|virtual:shennong-document-preview-assets/.test(entry.code), `Deferred or Node import ${entry.fileName}`);
      }
    }
    const server = createServer((request, response) => {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
      const path = (request.url ?? '').split('?')[0];
      if (!path.startsWith(base) || /%|\.\.|\\/.test(path)) { response.writeHead(404).end(); return; }
      const local = path.slice(base.length) || 'index.html', bytes = emitted.get(local);
      if (!bytes) { response.writeHead(404).end(); return; }
      response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src data:; font-src data:");
      response.setHeader('Content-Type', /\.m?js$/.test(local) ? 'text/javascript' : local.endsWith('.html') ? 'text/html' : 'application/octet-stream');
      response.setHeader('Content-Length', bytes.length);
      response.end(request.method === 'HEAD' ? undefined : bytes);
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const origin = `http://127.0.0.1:${address.port}`;
    const errors = [], requests = [], workers = [];
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', (request) => requests.push({ url: request.url(), method: request.method() }));
    page.on('worker', (worker) => workers.push(worker.url()));
    try {
      const staticHashes = {};
      for (const [path, bytes] of emitted) {
        const response = await fetch(`${origin}${base}${path}`);
        assert.equal(response.status, 200); assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(bytes));
        const head = await fetch(`${origin}${base}${path}`, { method: 'HEAD' });
        assert.equal(head.status, 200); assert.equal(Number(head.headers.get('content-length')), bytes.length); assert.equal((await head.arrayBuffer()).byteLength, 0);
        staticHashes[path] = digest(bytes);
      }
      assert.equal((await fetch(`${origin}${base}absent.mjs`)).status, 404);
      assert.equal((await fetch(`${origin}${base}%2e%2e/secret`)).status, 404);
      assert.equal((await fetch(`${origin}${base}`, { method: 'POST' })).status, 405);
      await page.goto(`${origin}${base}`); await page.waitForFunction(() => !!window.previewGate);
      const initialRequests = requests.length;
      const docx = await page.evaluate((bytes) => window.previewGate.read('docx', bytes), fixtures.docx);
      if (docx.resources.hosts) console.log(JSON.stringify({ diagnosticHosts: await page.evaluate(() => window.previewGate.hostDetails()) }));
      assert.equal(docx.body, true); assert.equal(docx.table, true); assert.deepEqual(docx.dimensions, [[3, 2], [3, 2]]);
      assert.equal(docx.capturedHosts, 2, 'Real operation body/style hosts must be observed');
      assert.ok(docx.css > 0); assert.equal(docx.unsafe, false); assert.equal(docx.released, 0); assert.deepEqual(docx.resources, zeroResources);
      assert.deepEqual(await page.evaluate(() => window.previewGate.totals()), { urlCreations: 0, bitmapCreations: 2, bitmapCloses: 2 }, 'Actual two image decodes closed and no object URL was ever created');
      const xlsx = await page.evaluate((bytes) => window.previewGate.read('xlsx', bytes), fixtures.xlsx);
      assert.deepEqual(xlsx.sheets, [
        { name: 'First', rows: [['001', '', '0', 'FALSE', '2023-03-15 12:00:00.000']] },
        { name: 'Second', rows: [['<script>not executed</script>', '7']] },
      ]);
      assert.equal(xlsx.released, 0); assert.deepEqual(xlsx.resources, zeroResources);
      const replace = await page.evaluate((bytes) => window.previewGate.replace(bytes), fixtures.docx);
      assert.equal(replace.failure, 'AbortError'); assert.equal(replace.unchanged, true); assert.equal(replace.released, 0); assert.deepEqual(replace.resources, zeroResources);
      const cases = [
        ['docx', fixtures.external, undefined, false, /External/],
        ['docx', fixtures.dangerous, undefined, false, /Unsafe|resource/],
        ['docx', fixtures.docx, { maxImagePixels: 5 }, false, /budget/],
        ['docx', fixtures.docx, undefined, true, /cancel|abort/i],
        ['xlsx', [...Buffer.from('<html>not a workbook</html>')], undefined, false, /ZIP|workbook|xlsx|input/i],
        ['xlsx', fixtures.xlsx, { maxCellCodePoints: 2 }, false, /budget/],
        ['xlsx', fixtures.xlsx, undefined, true, /cancel|abort/i],
      ];
      for (const [format, bytes, limits, aborted, expected] of cases) {
        const result = await page.evaluate(({ format, bytes, limits, aborted }) => window.previewGate.reject(format, bytes, limits, aborted), { format, bytes, limits, aborted });
        assert.ok(result.failure, `Unexpected ${format} partial success`); assert.match(result.failure.message, expected); assert.deepEqual(result.resources, zeroResources);
      }
      assert.deepEqual(errors, [], 'Positive/public safety browser console');
      const totals = await page.evaluate(() => window.previewGate.totals());
      assert.equal(totals.urlCreations, 0); assert.equal(totals.bitmapCreations, totals.bitmapCloses);
      assert.equal(workers.length, 0); assert.ok(requests.every(({ url, method }) => url.startsWith(origin) && method === 'GET'));
      assert.ok(requests.length > initialRequests, 'Engines loaded on demand');
      const engineRequests = [...new Set(requests.slice(initialRequests).map(({ url }) => new URL(url).pathname))];
      let assetFailures = 0;
      for (const status of [404, 200]) {
        const failedPage = await browser.newPage();
        try {
          await failedPage.route('**/*', (route) => engineRequests.includes(new URL(route.request().url()).pathname)
            ? route.fulfill({ status, contentType: 'text/html', body: '<html>not JavaScript</html>' }) : route.continue());
          await failedPage.goto(`${origin}${base}`); await failedPage.waitForFunction(() => !!window.previewGate);
          for (const format of ['docx', 'xlsx']) {
            const result = await failedPage.evaluate(({ format, bytes }) => window.previewGate.reject(format, bytes), { format, bytes: fixtures[format] });
            assert.ok(result.failure, 'Missing/HTML engine chunk must not succeed'); assert.deepEqual(result.resources, zeroResources); assetFailures++;
          }
        } finally { await failedPage.close(); }
      }
      report.push({ base, target: 'es2015', docx, xlsx, replacement: replace, negatives: cases.length, assetFailures, resources: zeroResources, totals, positiveConsoleErrors: errors.length, externalRequests: 0, workers: workers.length, staticHashes });
    } finally {
      await page.close(); server.closeAllConnections();
      await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
    }
  }
} finally { await browser.close(); }
verifyPreviewArtifactIdentity(receiptPath, archivePath);
writeFileSync(browserReportPath, JSON.stringify({ status: 'passed', sha256, formats: ['docx', 'xlsx'], report }, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ status: 'passed', sha256, formats: ['docx', 'xlsx'], report }, null, 2));
