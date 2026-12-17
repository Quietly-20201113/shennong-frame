import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import {
  createFixtureZip,
  createPrinterSettingsEntries,
  createXlsxEntries,
  createXlsxFixture,
} from '../src/office/__tests__/xlsx-fixture.ts';
import { readWordZip } from '../src/office/__tests__/zip-fixture.ts';
import { verifyXlsxArtifactIdentity } from './xlsx-artifact-identity.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const receiptPath = process.argv[2] && resolve(process.argv[2]);
const archivePath = process.argv[3] && resolve(process.argv[3]);
assert.ok(
  receiptPath && archivePath,
  'Pass the controlled artifact receipt and identical tarball',
);
const { packedRoot, sha256 } = verifyXlsxArtifactIdentity(
  receiptPath,
  archivePath,
);
const result = await build({
  configFile: false,
  root: packageRoot,
  logLevel: 'warn',
  build: {
    // Match the consumer application's compatibility target, not Vite's newer default.
    target: 'es2015',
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

  const fixture = createFixtureZip(
    createXlsxEntries([
      {
        name: 'OrderedFirst',
        id: 7,
        xml: '<sheetData><row r="1"><c r="A1" s="1"><v>1</v></c><c r="B1" s="1"><v>59</v></c><c r="C1" s="1"><v>61</v></c><c r="D1"><f>REMOTE()</f><v>0</v></c><c r="E1" t="str"><f>""</f><v/></c><c r="F1" t="b"><f>FALSE()</f><v>0</v></c></row><row r="3"><c r="B3" t="inlineStr"><is><r><t>rich </t></r><r><t>&amp; 0</t></r></is></c></row></sheetData><mergeCells><mergeCell ref="B3:C3"/></mergeCells>',
      },
      { name: 'OrderedSecond', id: 1, xml: '<sheetData/>' },
    ]),
  );
  const date1904 = createXlsxFixture(
    '<sheetData><row r="1"><c r="A1" s="1"><v>0.25</v></c></row></sheetData>',
    { date1904: true },
  );
  const printerFixtures = ['default', 'override'].map((declaration) =>
    createFixtureZip(createPrinterSettingsEntries(declaration)),
  );
  const styleFixture = createXlsxFixture(
    '<sheetData><row r="1"><c r="A1"><v>7</v></c><c r="B1" s="1"/><c r="C1" s="1"/></row></sheetData>',
  );
  const auditCases = [];
  const auditSheet =
    '<sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData>';
  for (const name of ['A40 X', "O'Brien", 'A40^X', 'A40,X']) {
    const range = `'${name.replace(/'/g, "''")}'!$A$1:$B$1`;
    const bytes = createFixtureZip(
      createXlsxEntries(
        [{ name, id: 1, xml: auditSheet }],
        `<definedNames><definedName name="named">${range}</definedName></definedNames>`,
      ),
    );
    auditCases.push({
      bytes,
      limits: { maxRows: 10, maxMetadataCells: 2 },
      expected: [[7]],
    });
    auditCases.push({
      bytes,
      limits: { maxRows: 10, maxMetadataCells: 1 },
      error: 'metadata cells budget',
    });
  }
  auditCases.push({
    bytes: createFixtureZip(
      createXlsxEntries(
        [{ name: 'A40 X', id: 1, xml: auditSheet }],
        '<definedNames><definedName name="named">A40 X!$A$1:$B$1</definedName></definedNames>',
      ),
    ),
    limits: { maxRows: 10, maxMetadataCells: 2 },
    error: 'named XLSX range',
  });
  for (const formula of ['', '<f>1+1</f>'])
    auditCases.push({
      bytes: createXlsxFixture(
        `<sheetData><row r="1"><c r="A1">${formula}<v>0x10</v></c></row></sheetData>`,
      ),
      error: 'Invalid numeric cell',
    });
  const auditValues = [
    ['d', '2026-10-09T00:00:00Z', '2026-10-09T00:00:00.000Z'],
    ['d', '2024-02-29T23:59:59.123Z', '2024-02-29T23:59:59.123Z'],
    ['d', '0001-01-01T00:00:00Z', '0001-01-01T00:00:00.000Z'],
    ['d', '9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
    ['n', '-0', -0],
    ['n', '.5', 0.5],
    ['n', '1.', 1],
    ['n', '1E+2', 100],
    ['n', '-2.5e-2', -0.025],
    ['n', '1.7976931348623157e308', Number.MAX_VALUE],
    ['n', '5e-324', Number.MIN_VALUE],
  ];
  for (const range of [
    ' A40!$A$1:$B$1',
    '\tA40!$A$1:$B$1',
    'A40!$A$1:$B$1 ',
    " 'A40 X'!$A$1:$B$1",
    "'A40 X'!$A$1:$B$1\n",
    "'A40 X'!$A$1:$B$1, 'A40 X'!$A$1:$B$1",
  ])
    auditCases.push({
      bytes: createFixtureZip(
        createXlsxEntries(
          [
            { name: 'A40 X', id: 1, xml: auditSheet },
            { name: 'A40', id: 2, xml: '<sheetData/>' },
          ],
          `<definedNames><definedName name="named">${range}</definedName></definedNames>`,
        ),
      ),
      limits: { maxRows: 10, maxMetadataCells: 4 },
      error: 'named XLSX range',
    });
  for (const [type, text, expected] of auditValues)
    auditCases.push({
      bytes: createXlsxFixture(
        `<sheetData><row r="1"><c r="A1" t="${type}"><v>${text}</v></c><c r="B1" t="${type}"><f>1+1</f><v>${text}</v></c></row></sheetData>`,
      ),
      expected: [[expected, expected]],
    });
  for (const text of [
    '2026-02-29T00:00:00Z',
    '2026-10-09T00:00:00+00:00',
    '2026-10-09T24:00:00Z',
  ])
    auditCases.push({
      bytes: createXlsxFixture(
        `<sheetData><row r="1"><c r="A1" t="d"><v>${text}</v></c></row></sheetData>`,
      ),
      error: 'XLSX date',
    });
  const rejected = [
    createXlsxFixture(
      '<sheetData><row r="1"><c r="A1" s="1"><v>60.75</v></c></row></sheetData>',
    ),
    createXlsxFixture(
      '<sheetData><row r="1"><c r="A1"><f>1+1</f></c></row></sheetData>',
    ),
    createXlsxFixture(
      '<sheetData/><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>',
    ),
    createXlsxFixture('<sheetData/>', {
      workbookExtra:
        '<definedNames><definedName name="Huge">First!A1:XFD1048576</definedName></definedNames>',
    }),
    createXlsxFixture(
      '<sheetData/><dataValidations><dataValidation sqref="A1:XFD1048576"/></dataValidations>',
    ),
    createXlsxFixture(
      '<sheetData><row r="1"><c r="IW1"><v>1</v></c></row></sheetData>',
    ),
  ];
  const timezoneResults = [];
  for (const timezoneId of ['UTC', 'Asia/Shanghai', 'America/Los_Angeles']) {
    const readerPage = await browser.newPage({ timezoneId });
    readerPage.on('pageerror', (error) => errors.push(error.message));
    readerPage.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    readerPage.on('request', (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    try {
      const actual = await readerPage.evaluate(
        async ({
          bundle,
          fixture,
          date1904,
          rejected,
          printerFixtures,
          styleFixture,
          auditCases,
        }) => {
          const { readXlsxWorkbook } = await import(
            'data:text/javascript;base64,' + bundle
          );
          const auditResults = [];
          for (const { bytes, limits } of auditCases) {
            try {
              const workbook = await readXlsxWorkbook(
                Uint8Array.from(bytes).buffer,
                { limits },
              );
              auditResults.push({
                rows: workbook.sheets[0].rows.map((row) =>
                  row.map((value) =>
                    value instanceof Date ? value.toISOString() : value,
                  ),
                ),
              });
            } catch (error) {
              auditResults.push({ error: error.message });
            }
          }
          const input = Uint8Array.from(fixture).buffer;
          const pending = readXlsxWorkbook(input);
          new Uint8Array(input).fill(0);
          const result = await pending;
          const epoch = await readXlsxWorkbook(
            Uint8Array.from(date1904).buffer,
          );
          const printerRows = [];
          for (const bytes of printerFixtures)
            printerRows.push(
              (await readXlsxWorkbook(Uint8Array.from(bytes).buffer)).sheets[0]
                .rows,
            );
          const styleRows = (
            await readXlsxWorkbook(Uint8Array.from(styleFixture).buffer, {
              limits: { maxCells: 3 },
            })
          ).sheets[0].rows;
          let styleRejection = '';
          try {
            await readXlsxWorkbook(Uint8Array.from(styleFixture).buffer, {
              limits: { maxCells: 2 },
            });
          } catch (error) {
            styleRejection = error.message;
          }
          let failures = 0;
          for (const bytes of rejected) {
            try {
              await readXlsxWorkbook(Uint8Array.from(bytes).buffer);
            } catch {
              failures++;
            }
          }
          const controller = new AbortController();
          const cancelled = readXlsxWorkbook(Uint8Array.from(fixture).buffer, {
            signal: controller.signal,
          });
          controller.abort();
          let cancelledName = '';
          try {
            await cancelled;
          } catch (error) {
            cancelledName = error.name;
          }
          return {
            names: result.sheets.map((sheet) => sheet.name),
            rows: result.sheets.map((sheet) =>
              sheet.rows.map((row) =>
                row.map((value) =>
                  value instanceof Date ? value.toISOString() : value,
                ),
              ),
            ),
            epoch: epoch.sheets[0].rows[0][0].toISOString(),
            failures,
            cancelledName,
            printerRows,
            styleRows,
            styleRejection,
            auditResults,
          };
        },
        {
          bundle: Buffer.from(code).toString('base64'),
          fixture: Array.from(new Uint8Array(fixture)),
          date1904: Array.from(new Uint8Array(date1904)),
          printerFixtures: printerFixtures.map((buffer) =>
            Array.from(new Uint8Array(buffer)),
          ),
          styleFixture: Array.from(new Uint8Array(styleFixture)),
          auditCases: auditCases.map(({ bytes, limits }) => ({
            bytes: Array.from(new Uint8Array(bytes)),
            limits,
          })),
          rejected: rejected.map((buffer) =>
            Array.from(new Uint8Array(buffer)),
          ),
        },
      );
      assert.deepEqual(actual.names, ['OrderedFirst', 'OrderedSecond']);
      assert.deepEqual(actual.rows, [
        [
          [
            '1900-01-01T00:00:00.000Z',
            '1900-02-28T00:00:00.000Z',
            '1900-03-01T00:00:00.000Z',
            0,
            '',
            false,
          ],
          [null, null, null, null, null, null],
          [null, 'rich & 0', null, null, null, null],
        ],
        [],
      ]);
      assert.equal(actual.epoch, '1904-01-01T06:00:00.000Z');
      assert.equal(actual.failures, rejected.length);
      assert.equal(actual.cancelledName, 'AbortError');
      assert.deepEqual(actual.printerRows, [[[7]], [[7]]]);
      assert.deepEqual(actual.styleRows, [[7]]);
      assert.match(actual.styleRejection, /source cells budget/);
      for (const [index, test] of auditCases.entries()) {
        const actualCase = actual.auditResults[index];
        if (test.error)
          assert.ok(
            actualCase.error?.includes(test.error),
            JSON.stringify(actualCase),
          );
        else assert.deepEqual(actualCase.rows, test.expected);
      }
      timezoneResults.push({
        timezoneId,
        unsafeRejections: actual.failures,
        cancelledName: actual.cancelledName,
        printerReadbacks: actual.printerRows.length,
        styleBoundaryRejected: true,
        auditCases: auditCases.length,
      });
    } finally {
      await readerPage.close();
    }
  }

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  verifyXlsxArtifactIdentity(receiptPath, archivePath);
  console.log(
    JSON.stringify(
      {
        status: 'passed',
        archivePath,
        sha256,
        packedRoot,
        timezoneResults,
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
