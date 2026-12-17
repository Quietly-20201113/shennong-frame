// @vitest-environment node
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createCellArchive, createEntryArchive, createExpandedArchive, createPageArchive,
  createParagraphArchive, createPressureParts, createSingleEntryArchive, countMetadataParagraphs,
} from './pressure-docx-fixture';

const MEBIBYTE = 1024 * 1024;
const CASE_TIMEOUT_MS = 60000;
const FROZEN_SOURCE_ROOT = resolve('packages/effects/plugins/src/document-preview/docx');
const PRODUCTION_FILES = ['css-preflight.ts', 'css-safe-projection.ts', 'css-values.ts', 'docx-html.ts', 'docx-images.ts', 'docx-limits.ts', 'docx-preflight.ts', 'index.ts', 'read-docx-preview.ts'];
let productionBefore: Record<string, string>;
let artifactDirectory: string;
let browser: Browser;
let server: Server;
let moduleUrl: string;
let parts: Record<string, Uint8Array>;
const measurements: { name: string; layer: string; result: object }[] = [];
async function hashProduction() {
  const hashes: Record<string, string> = {};
  for (const name of PRODUCTION_FILES) hashes[name] = createHash('sha256').update(await readFile(resolve(FROZEN_SOURCE_ROOT, name))).digest('hex');
  return hashes;
}
beforeAll(async () => {
  productionBefore = await hashProduction();
  artifactDirectory = await mkdtemp(resolve('node_modules/.docx-preview-pressure-'));
  parts = await createPressureParts();
  await build({ configFile: false, define: { 'process.env.NODE_ENV': '"production"' }, build: {
    outDir: artifactDirectory, emptyOutDir: false, target: 'es2015', minify: false,
    lib: { entry: resolve(FROZEN_SOURCE_ROOT, '__tests__/browser-fixture.ts'), formats: ['es'], fileName: () => 'fixture.mjs' },
    rolldownOptions: { output: { codeSplitting: false } },
  } });
  const bundle = await readFile(resolve(artifactDirectory, 'fixture.mjs'));
  server = createServer((request, response) => {
    if (request.url !== '/fixture.mjs') { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' }).end(bundle);
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing pressure-test server');
  moduleUrl = `http://127.0.0.1:${address.port}/fixture.mjs`;
  browser = await chromium.launch({ headless: true });
}, CASE_TIMEOUT_MS);
afterAll(async () => {
  const productionAfter = await hashProduction();
  await writeFile(resolve(artifactDirectory, 'measurements.json'), JSON.stringify({
    recordedAt: new Date().toISOString(), browser: browser?.version(),
    evidence: 'Source-only per-layer stress measurements, not same-tar or fixed peak-memory/CPU guarantees',
    productionBefore, productionAfter, measurements,
  }, null, 2));
  console.log('DOCX pressure evidence:', resolve(artifactDirectory, 'measurements.json'));
  await browser?.close();
  if (server) await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  expect(productionAfter).toEqual(productionBefore);
});
async function createPage(): Promise<Page> {
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.request().url() === moduleUrl ? route.continue() : route.abort());
  await page.addScriptTag({ type: 'module', content: `import * as preview from '${moduleUrl}'; globalThis.docxBrowserFixture = preview;` });
  await page.waitForFunction(() => !!globalThis.docxBrowserFixture);
  return page;
}
async function inspectArchive(name: string, bytes: Uint8Array, expected: 'accepted' | 'rejected', errorPattern = /budget/i) {
  const page = await createPage();
  try {
    const result = await page.evaluate(async (encoded) => {
      const { inspectDocxArchive, resolveDocxLimits, resolveXlsxLimits, unpackXlsx } = globalThis.docxBrowserFixture;
      const limits = resolveDocxLimits(); const snapshot = Uint8Array.from(encoded);
      const inflate = { largestOutputChunk: 0, expandedBytes: 0, feedCount: 0 };
      const zipLimits = resolveXlsxLimits({ maxInputBytes: limits.maxInputBytes, maxZipEntries: limits.maxZipEntries,
        maxEntryBytes: limits.maxEntryBytes, maxUncompressedBytes: limits.maxUncompressedBytes });
      const started = performance.now();
      let entryCount = 0; let largestEntry = 0; let error = '';
      try {
        const files = await unpackXlsx(snapshot, zipLimits, new AbortController().signal, inflate);
        entryCount = files.size;
        for (const part of files.values()) largestEntry = Math.max(largestEntry, part.length);
        files.clear();
        const images = await inspectDocxArchive(snapshot.buffer, limits, new AbortController().signal);
        images.clear();
      } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
      return { outcome: error ? 'rejected' : 'accepted', inputBytes: snapshot.length, entryCount, largestEntry,
        ...inflate, elapsedMs: performance.now() - started, error };
    }, Array.from(bytes));
    measurements.push({ name, layer: 'bounded ZIP + OOXML preflight; two explicit decodes for callback measurement and real preflight', result });
    expect(result.outcome).toBe(expected);
    if (expected === 'rejected') expect(result.error).toMatch(errorPattern);
    return result;
  } finally { await page.close(); }
}
describe('DOCX default ceilings in actual Chromium (source only)', () => {
  it('accepts 512 ZIP entries and rejects 513', async () => {
    expect((await inspectArchive('entries=512', createEntryArchive(parts, 512), 'accepted')).entryCount).toBe(512);
    await inspectArchive('entries=513', createEntryArchive(parts, 513), 'rejected');
  }, CASE_TIMEOUT_MS);
  it('accepts an 8 MiB entry and rejects one additional expanded byte', async () => {
    expect((await inspectArchive('entry=8MiB', createSingleEntryArchive(parts, 8 * MEBIBYTE), 'accepted')).largestEntry).toBe(8 * MEBIBYTE);
    await inspectArchive('entry=8MiB+1', createSingleEntryArchive(parts, 8 * MEBIBYTE + 1), 'rejected');
  }, CASE_TIMEOUT_MS);
  it('accepts 32 MiB total expansion and rejects one additional byte', async () => {
    expect((await inspectArchive('expanded=32MiB', createExpandedArchive(parts, 32 * MEBIBYTE), 'accepted')).expandedBytes).toBe(32 * MEBIBYTE);
    await inspectArchive('expanded=32MiB+1', createExpandedArchive(parts, 32 * MEBIBYTE + 1), 'rejected');
  }, CASE_TIMEOUT_MS);
  it('accepts 5000 OOXML paragraphs and rejects 5001', async () => {
    await inspectArchive('paragraphs=5000', createParagraphArchive(parts, 5000), 'accepted');
    await inspectArchive('paragraphs=5001', createParagraphArchive(parts, 5001), 'rejected');
  }, CASE_TIMEOUT_MS);
  it('isolates 20000 empty-cell counter entries and rejects 20001, not an Office fidelity positive', async () => {
    await inspectArchive('synthetic-empty-cells=20000', createCellArchive(parts, 20000), 'accepted');
    await inspectArchive('synthetic-empty-cells=20001', createCellArchive(parts, 20001), 'rejected');
  }, CASE_TIMEOUT_MS);
  it('publicly renders the 5000 total-paragraph ceiling and disposes the retained HTML/CSS', async () => {
    const page = await createPage();
    try {
      const result = await page.evaluate(async (encoded) => {
        const { readDocxPreview } = globalThis.docxBrowserFixture; const started = performance.now();
        const operation = readDocxPreview({ bytes: Uint8Array.from(encoded).buffer, signal: new AbortController().signal });
        const handle = await operation.result; const retained = document.createElement('div'); retained.innerHTML = handle.html;
        const paragraphs = retained.querySelectorAll('p').length; const nodes = retained.querySelectorAll('*').length;
        const htmlBytes = new TextEncoder().encode(handle.html).length;
        retained.replaceChildren(); await operation.dispose();
        return { paragraphs, nodes, htmlBytes, elapsedMs: performance.now() - started, cleared: handle.html === '' && handle.css === '' };
      }, Array.from(createParagraphArchive(parts, 5000)));
      measurements.push({ name: 'public paragraphs=5000 total', layer: 'actual renderAsync + CSS/HTML purification + disposal', result: { ...result, metadataParagraphs: countMetadataParagraphs(parts) } });
      expect(result.paragraphs).toBe(5000 - countMetadataParagraphs(parts)); expect(result.cleared).toBe(true);
    } finally { await page.close(); }
  }, CASE_TIMEOUT_MS);
  it('renders exactly 100 explicit pages but refuses 101', async () => {
    const page = await createPage();
    try {
      for (const pages of [100, 101]) {
        const result = await page.evaluate(async (encoded) => {
          const { readDocxPreview } = globalThis.docxBrowserFixture; const started = performance.now();
          const operation = readDocxPreview({ bytes: Uint8Array.from(encoded).buffer, signal: new AbortController().signal });
          let count = 0; let error = '';
          try { const handle = await operation.result; const body = document.createElement('div'); body.innerHTML = handle.html; count = body.querySelectorAll('section').length; body.replaceChildren(); }
          catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
          finally { await operation.dispose(); }
          return { pages: count, error, elapsedMs: performance.now() - started };
        }, Array.from(createPageArchive(parts, pages)));
        measurements.push({ name: `pages=${pages}`, layer: 'public actual renderAsync + post-render budget', result });
        if (pages === 100) { expect(result.error).toBe(''); expect(result.pages).toBe(100); }
        else expect(result.error).toMatch(/pages.*budget/i);
      }
    } finally { await page.close(); }
  }, CASE_TIMEOUT_MS);
  it('accepts 30000 temporary DOM nodes and rejects 30001 without truncation', async () => {
    const page = await createPage();
    try {
      for (const nodeCount of [30000, 30001]) {
        const result = await page.evaluate((nodeCount) => {
          const { sanitizeDocxHosts, resolveDocxLimits } = globalThis.docxBrowserFixture;
          const body = document.createElement('div'); const styles = document.createElement('div');
          body.innerHTML = '<span></span>'.repeat(nodeCount);
          const started = performance.now(); let outputNodes = 0; let error = '';
          try { const safe = sanitizeDocxHosts(body, styles, resolveDocxLimits(), new Set()); const output = document.createElement('div'); output.innerHTML = safe.html; outputNodes = output.querySelectorAll('span').length; output.replaceChildren(); }
          catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
          body.replaceChildren(); styles.replaceChildren();
          return { inputNodes: nodeCount, outputNodes, error, elapsedMs: performance.now() - started };
        }, nodeCount);
        measurements.push({ name: `DOM=${nodeCount}`, layer: 'synthetic detached hosts + actual DOMPurify, not renderAsync worst case', result });
        if (nodeCount === 30000) { expect(result.error).toBe(''); expect(result.outputNodes).toBe(30000); }
        else expect(result.error).toMatch(/DOM nodes.*budget/i);
      }
    } finally { await page.close(); }
  }, CASE_TIMEOUT_MS);
  it('checks the exact 10 MiB byte-snapshot ceiling without treating arbitrary bytes as a document', async () => {
    const page = await createPage();
    try {
      const result = await page.evaluate(() => {
        const { snapshotPreviewBytes, resolveDocxLimits } = globalThis.docxBrowserFixture;
        const maximum = resolveDocxLimits().maxInputBytes; const started = performance.now();
        const snapshot = snapshotPreviewBytes(new ArrayBuffer(maximum), maximum);
        let error = '';
        try { snapshotPreviewBytes(new ArrayBuffer(maximum + 1), maximum); }
        catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
        return { bytes: snapshot.byteLength, error, elapsedMs: performance.now() - started };
      });
      measurements.push({ name: 'input=10MiB and +1', layer: 'snapshot boundary only, not an OOXML acceptance claim', result });
      expect(result.bytes).toBe(10 * MEBIBYTE); expect(result.error).toMatch(/input.*budget/i);
    } finally { await page.close(); }
  }, CASE_TIMEOUT_MS);
  it('actually decodes 300 small PNGs and 12 million PNG/JPEG pixels with closed bitmaps', async () => {
    const page = await createPage();
    try {
      const results = await page.evaluate(async () => {
        const { validateDocxImages, resolveDocxLimits, installDecodeProbe } = globalThis.docxBrowserFixture;
        function picture(width: number, height: number, mime = 'image/png') {
          const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
          canvas.getContext('2d')!.fillRect(0, 0, width, height);
          const encoded = atob(canvas.toDataURL(mime).split(',')[1]!);
          canvas.width = 0; canvas.height = 0;
          return Uint8Array.from(encoded, (character) => character.charCodeAt(0));
        }
        const small = picture(1, 1); const large = picture(2000, 2000); const largeJpeg = picture(2000, 2000, 'image/jpeg');
        const limits = resolveDocxLimits(); let created = 0; let closed = 0;
        const restore = installDecodeProbe((bitmap) => { created++; const close = bitmap.close.bind(bitmap); bitmap.close = () => { closed++; close(); }; });
        const results: { name: string; images: number; sourcePixels: number; decoderCalls: number; closed: number; elapsedMs: number; error: string }[] = [];
        try {
          for (const [name, pictures, sourcePixels] of [
            ['images=300', Array<Uint8Array>(300).fill(small), 300],
            ['images=301', Array<Uint8Array>(301).fill(small), 301],
            ['pixels=12M PNG/JPEG', [large, largeJpeg, large], 12000000],
            ['pixels=12M+1 PNG/JPEG', [large, largeJpeg, large, small], 12000001],
          ] as const) {
            const started = performance.now(); const beforeCreated = created; const beforeClosed = closed; let error = '';
            try { const urls = await validateDocxImages(pictures, limits, new AbortController().signal); urls.clear(); }
            catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
            results.push({ name, images: pictures.length, sourcePixels, decoderCalls: created - beforeCreated,
              closed: closed - beforeClosed, elapsedMs: performance.now() - started, error });
          }
          const overHeader = Uint8Array.from(large); const view = new DataView(overHeader.buffer);
          view.setUint32(16, 4000001); view.setUint32(20, 1);
          const beforeCreated = created; let error = ''; const started = performance.now();
          try { await validateDocxImages([overHeader], limits, new AbortController().signal); }
          catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
          results.push({ name: 'header-pixels=4M+1', images: 1, sourcePixels: 4000001, decoderCalls: created - beforeCreated, closed: 0, elapsedMs: performance.now() - started, error });
          return results;
        } finally { restore(); }
      });
      for (const result of results) measurements.push({ name: result.name, layer: 'real image decoder; modified over-limit header is a rejection-only fixture', result });
      expect(results[0]!.decoderCalls).toBe(300); expect(results[0]!.closed).toBe(300); expect(results[0]!.error).toBe('');
      expect(results[2]!.decoderCalls).toBe(3); expect(results[2]!.closed).toBe(3); expect(results[2]!.error).toBe('');
      for (const index of [1, 3, 4]) { expect(results[index]!.error).toMatch(/budget/i); expect(results[index]!.decoderCalls).toBe(0); }
    } finally { await page.close(); }
  }, CASE_TIMEOUT_MS);
});
