// @vitest-environment node
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Document as WordDocument, ImageRun, Packer, Paragraph, Table, TableCell, TableRow } from 'docx';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chromium } from 'playwright';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

declare global { var docxBrowserFixture: typeof import('./browser-fixture'); }

let browser: Browser;
let server: Server;
let base: string;
let artifactDirectory: string;
const responses: string[] = [];
const SOURCE_FIXTURE_ROOT = resolve('node_modules/.docx-preview-source-');
beforeAll(async () => {
  artifactDirectory = await mkdtemp(SOURCE_FIXTURE_ROOT);
  await build({
    configFile: false, define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      outDir: artifactDirectory, emptyOutDir: false, target: 'es2015', minify: false,
      lib: { entry: resolve('packages/effects/plugins/src/document-preview/docx/__tests__/browser-fixture.ts'), formats: ['es'], fileName: () => 'fixture.mjs' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const source = await readFile(resolve(artifactDirectory, 'fixture.mjs'));
  server = createServer((request, response) => {
    responses.push(request.url ?? '');
    if (request.url !== '/fixture.mjs') { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' }).end(source);
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');
  base = `http://127.0.0.1:${address.port}/fixture.mjs`;
  browser = await chromium.launch({ headless: true });
}, 60000);
afterAll(async () => {
  await browser?.close();
  if (server) await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  if (artifactDirectory?.startsWith(SOURCE_FIXTURE_ROOT)) await rm(artifactDirectory, { recursive: true });
});
async function createPage() {
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.request().url() === base ? route.continue() : route.abort());
  await page.addScriptTag({ type: 'module', content: `import * as preview from '${base}'; globalThis.docxBrowserFixture = preview;` });
  await page.waitForFunction(() => !!globalThis.docxBrowserFixture);
  return page;
}
async function createPictureDocument(page: Page) {
  const pictures = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3; canvas.height = 2;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ef4444'; context.fillRect(0, 0, 3, 2);
    return [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg')];
  });
  const wordDocument = new WordDocument({ sections: [{ children: [
    new Paragraph({ text: '实际图片与文字', numbering: { reference: 'used', level: 0 } }),
    new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('可辨识表格')] })] })] }),
    ...pictures.map((picture, index) => new Paragraph({ children: [new ImageRun({
      type: index ? 'jpg' : 'png', data: Buffer.from(picture.split(',')[1]!, 'base64'),
      transformation: { width: 3, height: 2 },
    })] })),
  ] }], numbering: { config: [
    { reference: 'used', levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] },
    { reference: 'unused', levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] },
  ] } });
  return Array.from(await Packer.toBuffer(wordDocument));
}
describe('actual Chromium DOCX source (not final tar evidence)', () => {
  it('decodes actual PNG/JPEG, preserves their dimensions and releases without URLs or network', async () => {
    const page = await createPage();
    try {
      const bytes = await createPictureDocument(page);
      const parts = unzipSync(Uint8Array.from(bytes));
      const usedNumbering = strFromU8(parts['word/document.xml']!).match(/<w:numId w:val="(\d+)"/)! [1]!;
      const numberingIds = [...strFromU8(parts['word/numbering.xml']!).matchAll(/<w:num w:numId="(\d+)"/g)].map((match) => match[1]!);
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      const result = await page.evaluate(async ({ bytes }) => {
        const { readDocxPreview, installDecodeProbe, installStyleReadProbe } = globalThis.docxBrowserFixture;
        const inspectedStyles: string[] = [];
        const restoreStyles = installStyleReadProbe((css) => inspectedStyles.push(css));
        let created = 0; let closed = 0; let urls = 0;
        const createUrl = URL.createObjectURL;
        const restoreDecoder = installDecodeProbe((bitmap) => {
          created++;
          const close = bitmap.close.bind(bitmap);
          bitmap.close = () => { closed++; close(); };
        });
        URL.createObjectURL = () => { urls++; throw new Error('Unexpected object URL'); };
        try {
          const operation = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal,
            limits: { maxImagePixels: 6, maxTotalImagePixels: 12 } });
          const handle = await operation.result;
          const output = document.createElement('div'); output.innerHTML = handle.html;
          const dimensions = await Promise.all([...output.querySelectorAll('img')].map(async (image) => {
            await image.decode(); return [image.naturalWidth, image.naturalHeight, image.src.slice(0, 23)];
          }));
          const html = handle.html;
          await operation.dispose(); await operation.dispose();
          output.replaceChildren();
          return { created, closed, urls, dimensions, html, inspectedStyles, cleared: handle.html === '' && handle.css === '', connected: document.querySelectorAll('section,style,img').length };
        } finally { restoreDecoder(); restoreStyles(); URL.createObjectURL = createUrl; }
      }, { bytes });
      expect(result.html).toContain('实际图片与文字');
      expect(result.html).toContain('可辨识表格'); expect(result.html).toContain('<table');
      expect(result.inspectedStyles.join('\n')).toContain(`.docx-num-${usedNumbering}-0:before`);
      const unusedNumbering = numberingIds.filter((id) => id !== usedNumbering);
      expect(unusedNumbering.length).toBeGreaterThan(0);
      expect(unusedNumbering.some((id) => result.inspectedStyles.join('\n').includes(`.docx-num-${id}-0:before`))).toBe(true);
      expect(result.dimensions.map((row) => row.slice(0, 2))).toEqual([[3, 2], [3, 2]]);
      expect(result.created).toBe(2); expect(result.closed).toBe(2);
      expect(result.urls).toBe(0); expect(result.cleared).toBe(true); expect(result.connected).toBe(0);
      expect(requests).toEqual([]);
    } finally { await page.close(); }
  });
  it('rejects per-image and cumulative pixel limits before any decoder call', async () => {
    const page = await createPage();
    try {
      const bytes = await createPictureDocument(page);
      const result = await page.evaluate(async ({ bytes }) => {
        const { readDocxPreview } = globalThis.docxBrowserFixture;
        const decode = globalThis.createImageBitmap;
        let calls = 0;
        globalThis.createImageBitmap = () => { calls++; throw new Error('Decoder must not start'); };
        const errors: string[] = [];
        try {
          for (const limits of [{ maxImages: 1 }, { maxImagePixels: 5 }, { maxTotalImagePixels: 11 }]) {
            const operation = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal, limits });
            try { await operation.result; errors.push('UNEXPECTED_SUCCESS'); }
            catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
            finally { await operation.dispose(); }
          }
          return { calls, errors };
        } finally { globalThis.createImageBitmap = decode; }
      }, { bytes });
      expect(result.calls).toBe(0); expect(result.errors).toHaveLength(3);
      expect(result.errors.every((error) => /budget/.test(error))).toBe(true);
    } finally { await page.close(); }
  });
  it('rejects corrupt internal PNG before rendering and cleans the failed operation', async () => {
    const page = await createPage();
    try {
      const parts = unzipSync(Uint8Array.from(await createPictureDocument(page)));
      const image = Object.entries(parts).find(([name]) => name.endsWith('.png'))![1];
      image[image.length - 5]! ^= 1;
      const bytes = Array.from(zipSync(parts));
      const result = await page.evaluate(async ({ bytes }) => {
        const { readDocxPreview } = globalThis.docxBrowserFixture;
        const operation = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal });
        let error = '';
        try { await operation.result; } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
        await operation.dispose(); await operation.dispose();
        return { error, nodes: document.querySelectorAll('section,style,img').length };
      }, { bytes });
      expect(result.error).toMatch(/checksum|PNG/); expect(result.nodes).toBe(0);
    } finally { await page.close(); }
  });
  it('purifies real browser HTML and inspects CSS even on nodes removed by purification', async () => {
    const page = await createPage();
    try {
      const result = await page.evaluate(async () => {
        const { sanitizeDocxHosts, resolveDocxLimits } = globalThis.docxBrowserFixture;
        const body = document.createElement('div'); const styles = document.createElement('div');
        body.innerHTML = '<div class="docx"><script>throw 1</script><svg><text>bad</text></svg><form>form</form><a href="https://blocked.invalid">保留文字</a><table><colgroup><col></colgroup><tbody><tr><td onclick="bad()">表格</td></tr></tbody></table></div>';
        const safe = sanitizeDocxHosts(body, styles, resolveDocxLimits(), new Set());
        body.innerHTML = '<svg></svg>';
        body.firstElementChild!.setAttribute('style', 'unknown:u\\72l("https://blocked.invalid")');
        let failure = '';
        try { sanitizeDocxHosts(body, styles, resolveDocxLimits(), new Set()); }
        catch (error) { failure = error instanceof Error ? error.message : String(error); }
        return { html: safe.html, failure };
      });
      expect(result.html).toContain('保留文字'); expect(result.html).toContain('表格');
      expect(result.html).not.toMatch(/script|svg|<form|<a |colgroup|<col|onclick|href/);
      expect(result.failure).toMatch(/Unsafe|resource/);
    } finally { await page.close(); }
  });
  it('rejects DOCTYPE and external images before render can start document network', async () => {
    const page = await createPage();
    try {
      const bytes = await createPictureDocument(page);
      const original = unzipSync(Uint8Array.from(bytes));
      const variants: number[][] = [];
      const entity = { ...original, 'word/document.xml': strToU8('<!DOCTYPE document [<!ENTITY x "bad">]>' + strFromU8(original['word/document.xml']!)) };
      variants.push(Array.from(zipSync(entity)));
      const relationships = { ...original, 'word/_rels/document.xml.rels': strToU8(strFromU8(original['word/_rels/document.xml.rels']!).replace('</Relationships>', '<Relationship Id="external" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://blocked.invalid/image.png" TargetMode="External"/></Relationships>')) };
      variants.push(Array.from(zipSync(relationships)));
      const requests: string[] = []; page.on('request', (request) => requests.push(request.url()));
      const errors = await page.evaluate(async ({ variants }) => {
        const { readDocxPreview } = globalThis.docxBrowserFixture;
        const errors: string[] = [];
        for (const bytes of variants) {
          const operation = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal });
          try { await operation.result; errors.push('UNEXPECTED_SUCCESS'); }
          catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
          finally { await operation.dispose(); }
        }
        return errors;
      }, { variants });
      expect(errors[0]).toMatch(/entities/); expect(errors[1]).toMatch(/External/);
      expect(requests).toEqual([]);
    } finally { await page.close(); }
  });
  it('discards A late decoded image without clearing the independent B handle', async () => {
    const page = await createPage();
    try {
      const bytes = await createPictureDocument(page);
      const result = await page.evaluate(async ({ bytes }) => {
        const { readDocxPreview, installDecodeProbe } = globalThis.docxBrowserFixture;
        let releaseLate!: () => void; let announceDecoded!: () => void;
        const late = new Promise<void>((resolve) => { releaseLate = resolve; });
        const decoded = new Promise<void>((resolve) => { announceDecoded = resolve; });
        let hold = true; let created = 0; let closed = 0;
        const restoreDecoder = installDecodeProbe(async (bitmap) => {
          created++;
          const close = bitmap.close.bind(bitmap); bitmap.close = () => { closed++; close(); };
          if (hold) { announceDecoded(); await late; }
        });
        try {
          const first = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal });
          const oldResult = first.result.then(() => 'UNEXPECTED_SUCCESS', (error: Error) => error.name);
          await Promise.race([decoded, oldResult.then((failure) => { throw new Error('First decoder did not start: ' + failure); })]);
          const disposal = first.dispose(); hold = false;
          const second = readDocxPreview({ bytes: Uint8Array.from(bytes).buffer, signal: new AbortController().signal });
          const handle = await second.result; const current = handle.html;
          releaseLate(); await disposal; const failure = await oldResult;
          await first.dispose();
          const unchanged = handle.html === current && handle.html.includes('实际图片与文字');
          await second.dispose();
          return { failure, unchanged, created, closed, cleared: handle.html === '', nodes: document.querySelectorAll('img,style,section').length };
        } finally { releaseLate(); restoreDecoder(); }
      }, { bytes });
      expect(result.failure).toBe('AbortError'); expect(result.unchanged).toBe(true);
      expect(result.created).toBe(3); expect(result.closed).toBe(3);
      expect(result.cleared).toBe(true); expect(result.nodes).toBe(0);
    } finally { await page.close(); }
  });
});
