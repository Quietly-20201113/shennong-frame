import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import QRCode from 'qrcode';
import ts from 'typescript';
import { build } from 'vite';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(packageRoot, 'src/antdv/qr-code-export.ts');
const outputDirectory = process.argv[2];
if (!outputDirectory) throw new Error('Provide a new evidence directory');
const evidenceRoot = resolve(outputDirectory);
await mkdir(evidenceRoot, { recursive: true });
const source = await readFile(sourcePath, 'utf8');
const sourceHash = createHash('sha256').update(source).digest('hex');
const virtualEntry = '\0qr-code-export-fixture.mjs';
const bundled = await build({
  configFile: false,
  root: packageRoot,
  logLevel: 'silent',
  oxc: false,
  plugins: [{
    name: 'qr-code-export-source-fixture',
    enforce: 'pre',
    resolveId(id, importer) {
      if (id.replaceAll('\\', '/') === sourcePath.replaceAll('\\', '/')) return virtualEntry;
      if (id === 'qrcode' && importer === virtualEntry) return this.resolve(id, sourcePath, { skipSelf: true });
    },
    load(id) {
      if (id === virtualEntry) return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
    },
  }],
  build: {
    emptyOutDir: false,
    minify: false,
    target: 'es2022',
    write: false,
    lib: { entry: sourcePath, formats: ['iife'], name: 'QrExportFixture' },
  },
});
const bundles = Array.isArray(bundled) ? bundled : [bundled];
const chunk = bundles.flatMap(result => result.output).find(item => item.type === 'chunk');
assert.ok(chunk && chunk.type === 'chunk', 'Expected an in-memory QR helper bundle');

const cases = ['SN-QR-0001', '0', ' ', ''].map(value => {
  const errorLevel = value === '' ? 'H' : 'L';
  const matrix = QRCode.create(value === '' ? [{ data: new Uint8Array(0), mode: 'byte' }] : value, { errorCorrectionLevel: errorLevel });
  return { value, size: 150, errorLevel, allowEmpty: value === '', modules: Array.from(matrix.modules.data), moduleSize: matrix.modules.size };
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  page.on('request', request => requests.push(request.url()));
  await page.addScriptTag({ content: chunk.code });
  const result = await page.evaluate(async samples => {
    const { renderQrCodePng } = globalThis.QrExportFixture;
    const bodyBefore = document.body.innerHTML;
    const outputs = await Promise.all(samples.map(async sample => {
      const bytes = await renderQrCodePng(sample.value, { size: sample.size, errorLevel: sample.errorLevel, allowEmpty: sample.allowEmpty });
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas context is unavailable');
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        let black = 0, white = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          const value = pixels[index];
          if (pixels[index + 1] !== value || pixels[index + 2] !== value || pixels[index + 3] !== 255 || ![0, 255].includes(value)) throw new Error('Unexpected QR image colors');
          if (value === 0) black++; else white++;
        }
        let matrixMatches = true;
        for (let row = 0; row < sample.moduleSize; row++) for (let column = 0; column < sample.moduleSize; column++) {
          const x = Math.floor((column + 0.5) * bitmap.width / sample.moduleSize);
          const y = Math.floor((row + 0.5) * bitmap.height / sample.moduleSize);
          const actual = pixels[(y * bitmap.width + x) * 4] === 0 ? 1 : 0;
          if (actual !== sample.modules[row * sample.moduleSize + column]) matrixMatches = false;
        }
        let decoded = null;
        if (typeof globalThis.BarcodeDetector === 'function' && (await globalThis.BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
          const found = await new globalThis.BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap);
          decoded = found.map(entry => entry.rawValue);
        }
        return { value: sample.value, width: bitmap.width, height: bitmap.height, black, white, matrixMatches, decoded, bytes: Array.from(bytes) };
      } finally {
        bitmap.close(); canvas.width = 0; canvas.height = 0;
      }
    }));
    const early = new AbortController(); early.abort();
    const preCancelled = await renderQrCodePng('cancelled', { signal: early.signal }).then(() => 'unexpected output', error => error.name);
    const interrupted = new AbortController();
    const stale = renderQrCodePng('stale', { signal: interrupted.signal }).then(() => 'unexpected output', error => error.name);
    const survivor = renderQrCodePng('survivor', { size: 200 });
    interrupted.abort();
    const staleResult = await stale;
    const survivorBitmap = await createImageBitmap(new Blob([await survivor], { type: 'image/png' }));
    const survivorSize = [survivorBitmap.width, survivorBitmap.height]; survivorBitmap.close();
    const emptyError = await renderQrCodePng('').then(() => 'unexpected output', error => error.name);
    const sizeError = await renderQrCodePng('A', { size: 0 }).then(() => 'unexpected output', error => error.name);
    const capacityError = await renderQrCodePng('A'.repeat(30000)).then(() => 'unexpected output', error => error.message);
    return { outputs, preCancelled, staleResult, survivorSize, emptyError, sizeError, capacityError, pageUnchanged: document.body.innerHTML === bodyBefore };
  }, cases);

  for (const [index, output] of result.outputs.entries()) {
    assert.deepEqual([output.width, output.height], [150, 150]);
    assert.ok(output.black > 0 && output.white > 0);
    assert.equal(output.matrixMatches, true, 'PNG module centers must match the public QR encoding matrix');
    if (output.decoded !== null) assert.deepEqual(output.decoded, [cases[index].value]);
    const bytes = Uint8Array.from(output.bytes);
    await writeFile(resolve(evidenceRoot, `qr-${index + 1}.png`), bytes, { flag: 'wx' });
    output.sha256 = createHash('sha256').update(bytes).digest('hex');
    output.bytes = bytes.length;
  }
  assert.equal(result.preCancelled, 'AbortError');
  assert.equal(result.staleResult, 'AbortError');
  assert.deepEqual(result.survivorSize, [200, 200]);
  assert.equal(result.emptyError, 'TypeError');
  assert.equal(result.sizeError, 'RangeError');
  assert.notEqual(result.capacityError, 'unexpected output');
  assert.equal(result.pageUnchanged, true);
  assert.deepEqual(errors, []); assert.deepEqual(requests, []);
  assert.equal(createHash('sha256').update(await readFile(sourcePath)).digest('hex'), sourceHash);
  const report = {
    scope: 'source-helper bundle; not an installed package or application entry',
    sourceHash,
    browser: await browser.version(),
    ...result,
    qrDecode: result.outputs.every(output => output.decoded !== null) ? 'PASS' : 'UNVERIFIED: BarcodeDetector qr_code is unavailable; matrix parity is not decoding',
    errors, requests,
  };
  await writeFile(resolve(evidenceRoot, 'result.json'), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  process.stdout.write(`${JSON.stringify({ pngCases: result.outputs.length, matrixParity: true, cancellation: 'PASS', pageUnchanged: result.pageUnchanged, qrDecode: report.qrDecode, errors: errors.length, requests: requests.length })}\n`);
} finally {
  await browser.close();
}
