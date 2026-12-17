import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { readWordZip } from '../src/office/__tests__/zip-fixture.ts';
import { verifyOfficeArtifactIdentity } from './office-artifact-identity.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const receiptPath = process.argv[2] && resolve(process.argv[2]);
const archivePath = process.argv[3] && resolve(process.argv[3]);
assert.ok(
  receiptPath && archivePath,
  'Pass the controlled artifact receipt and identical tarball',
);
const { packedRoot, sha256 } = verifyOfficeArtifactIdentity(
  receiptPath,
  archivePath,
);
const result = await build({
  configFile: false,
  root: packageRoot,
  logLevel: 'warn',
  build: {
    write: false,
    lib: {
      entry: resolve(packedRoot, 'dist/office/index.mjs'),
      formats: ['es'],
    },
    rolldownOptions: {
      output: { codeSplitting: false },
    },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
const chunks = bundle.output.filter((output) => output.type === 'chunk');
assert.equal(chunks.length, 1);
assert.ok(!bundle.output.some((output) => output.type === 'asset'));
const code = chunks[0].code;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  const generated = await page.evaluate(async (bundle) => {
    const { generateWordDocument, parseWordImage } = await import(
      'data:text/javascript;base64,' + bundle
    );
    const canvas = document.createElement('canvas');
    canvas.width = 3;
    canvas.height = 2;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ef4444';
    context.fillRect(0, 0, 3, 2);
    const documents = [];
    for (const format of ['png', 'jpeg']) {
      const bytes = new Uint8Array(
        await (await fetch(canvas.toDataURL('image/' + format))).arrayBuffer(),
      );
      const document = {
        title: '浏览器输出',
        pages: [
          {
            size: 'A4',
            orientation: 'landscape',
            marginsMm: { top: 25.4, right: 31.75, bottom: 25.4, left: 31.75 },
            blocks: [
              {
                type: 'paragraph',
                children: [
                  { type: 'text', text: '浏览器中文 0\n第二行' },
                  { type: 'image', bytes, format, widthPx: 120, heightPx: 55 },
                ],
              },
            ],
          },
        ],
      };
      const dimensions = await parseWordImage({ bytes, format });
      const output = await generateWordDocument(document);
      documents.push({
        format,
        dimensions,
        original: Array.from(bytes),
        output: Array.from(new Uint8Array(await output.arrayBuffer())),
        mime: output.type,
      });
    }
    return documents;
  }, Buffer.from(code).toString('base64'));
  for (const { format, dimensions, original, output, mime } of generated) {
    assert.deepEqual(dimensions, { widthPx: 3, heightPx: 2, format });
    assert.equal(
      mime,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    const files = await readWordZip(new Blob([Uint8Array.from(output)]));
    const xml = files.get('word/document.xml').toString();
    assert.ok(
      xml.includes('浏览器中文 0') &&
        xml.includes('第二行') &&
        xml.includes('<w:br/>'),
    );
    assert.ok(xml.includes('w:w="16837" w:h="11905"'));
    const media = [...files.entries()].filter(
      ([path]) => path.startsWith('word/media/') && !path.endsWith('/'),
    );
    assert.equal(media.length, 1);
    assert.deepEqual(media[0][1], Buffer.from(original));
    assert.ok(media[0][0].endsWith(format === 'png' ? '.png' : '.jpg'));
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  verifyOfficeArtifactIdentity(receiptPath, archivePath);
  console.log(
    JSON.stringify(
      {
        status: 'passed',
        archivePath,
        sha256,
        packedRoot,
        generated: generated.map(({ format, output }) => ({
          format,
          bytes: output.length,
        })),
        consoleErrors: errors.length,
        httpRequests: requests.length,
        browserBundleBytes: Buffer.byteLength(code),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
