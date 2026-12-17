import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_XLSX_LIMITS, resolveXlsxLimits } from '../xlsx-budget';
import { readXlsxWorkbook } from '../read-xlsx-workbook';
import { unpackXlsx } from '../xlsx-unzip';
import {
  createFixtureZip,
  createPrinterSettingsEntries,
  createXlsxEntries,
  createXlsxFixture,
} from './xlsx-fixture';

const { loadEngine } = vi.hoisted(() => ({ loadEngine: vi.fn() }));
vi.mock('exceljs/dist/exceljs.js', () => ({
  default: {
    Workbook: class {
      constructor() {
        loadEngine();
        throw new Error('Unsafe file reached document-mode engine');
      }
    },
  },
}));
beforeEach(() => loadEngine.mockClear());

describe('XLSX rejection before engine allocation', () => {
  const rejectedXml = [
    [
      'uncached formula',
      '<sheetData><row r="1"><c r="A1"><f>1+1</f></c></row></sheetData>',
    ],
    [
      'error cell',
      '<sheetData><row r="1"><c r="A1" t="e"><v>#N/A</v></c></row></sheetData>',
    ],
    [
      'style-only remote cell',
      '<sheetData><row r="1"><c r="IW1" s="1"/></row></sheetData>',
    ],
    ['remote row', '<sheetData><row r="10002"/></sheetData>'],
    [
      'huge merge',
      '<sheetData/><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>',
    ],
    [
      'dense allocation product',
      '<sheetData><row r="2000"><c r="IV2000"><v>1</v></c></row></sheetData>',
    ],
    [
      'huge validation',
      '<sheetData/><dataValidations><dataValidation sqref="A1:XFD1048576"/></dataValidations>',
    ],
    [
      'entire column validation',
      '<sheetData/><dataValidations><dataValidation sqref="A:A"/></dataValidations>',
    ],
    [
      'huge column metadata',
      '<cols><col min="1" max="16384"/></cols><sheetData/>',
    ],
    [
      'overlapping merge',
      '<sheetData/><mergeCells><mergeCell ref="A1:B2"/><mergeCell ref="B2:C3"/></mergeCells>',
    ],
    [
      'duplicate coordinate',
      '<sheetData><row r="1"><c r="A1"><v>1</v></c><c r="A1"><v>2</v></c></row></sheetData>',
    ],
    [
      'nonfinite cache',
      '<sheetData><row r="1"><c r="A1"><f>1/0</f><v>NaN</v></c></row></sheetData>',
    ],
    [
      'invalid boolean cache',
      '<sheetData><row r="1"><c r="A1" t="b"><f>TRUE()</f><v>9</v></c></row></sheetData>',
    ],
    [
      'merge counter',
      `<sheetData/><mergeCells>${Array.from({ length: 257 }, (_, index) => `<mergeCell ref="A${index + 1}:B${index + 1}"/>`).join('')}</mergeCells>`,
    ],
    [
      'validation range counter',
      `<sheetData/><dataValidations><dataValidation sqref="${Array.from({ length: 257 }, () => 'A1').join(' ')}"/></dataValidations>`,
    ],
    [
      'repeated metadata expansion',
      '<sheetData/><dataValidations><dataValidation sqref="A1:IV1000 A1:IV1000"/></dataValidations>',
    ],
  ];
  it.each(rejectedXml)(
    'rejects %s before document-mode load',
    async (_name, xml) => {
      await expect(readXlsxWorkbook(createXlsxFixture(xml!))).rejects.toThrow(
        /XLSX|Workbook|Formula|numeric|boolean|coordinate|column|merge/i,
      );
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
  it.each([
    '<definedNames><definedName name="Huge">First!A1:XFD1048576</definedName></definedNames>',
    '<definedNames><definedName name="Whole">First!A:A</definedName></definedNames>',
    '<definedNames><definedName name="Formula">OFFSET(First!A1,0,0,100,100)</definedName></definedNames>',
    '<definedNames><definedName name="Repeated">First!A1:IV1000,First!A1:IV1000</definedName></definedNames>',
    `<definedNames>${Array.from({ length: 257 }, (_, index) => `<definedName name="n${index}">First!A1</definedName>`).join('')}</definedNames>`,
  ])('checks defined names before engine load', async (workbookExtra) => {
    await expect(
      readXlsxWorkbook(createXlsxFixture('<sheetData/>', { workbookExtra })),
    ).rejects.toThrow();
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('rejects errors on later sheets, not just first', async () => {
    const entries = createXlsxEntries([
      { name: 'Valid', id: 1, xml: '<sheetData/>' },
      {
        name: 'Invalid',
        id: 2,
        xml: '<sheetData><row r="1"><c r="A1"><f>2+2</f></c></row></sheetData>',
      },
    ]);
    await expect(readXlsxWorkbook(createFixtureZip(entries))).rejects.toThrow(
      /cached/,
    );
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('bounds a large style-only cell batch before allocating the engine', async () => {
    const xml = `<sheetData>${Array.from({ length: 4097 }, (_, index) => `<row r="${index + 1}"><c r="A${index + 1}" s="1"/></row>`).join('')}</sheetData>`;
    const started = performance.now();
    await expect(
      readXlsxWorkbook(createXlsxFixture(xml), { limits: { maxCells: 4096 } }),
    ).rejects.toThrow(/source cells budget/);
    expect(loadEngine).not.toHaveBeenCalled();
    process.stdout.write(
      JSON.stringify({
        case: 'style-only-preflight',
        cells: 4097,
        limit: 4096,
        elapsedMs: performance.now() - started,
      }) + '\n',
    );
  });
  it('accumulates physical style-only cells across the whole workbook', async () => {
    const xml =
      '<sheetData><row r="1"><c r="A1" s="1"/><c r="B1" s="1"/><c r="C1" s="1"/></row></sheetData>';
    await expect(
      readXlsxWorkbook(
        createFixtureZip(
          createXlsxEntries([
            { name: 'First', id: 1, xml },
            { name: 'Second', id: 2, xml },
          ]),
        ),
        { limits: { maxCells: 5 } },
      ),
    ).rejects.toThrow(/source cells budget/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('accumulates named and validation areas without counting merges as metadata', async () => {
    await expect(
      readXlsxWorkbook(
        createXlsxFixture(
          '<sheetData/><dataValidations><dataValidation sqref="A1:B1 A1:B1"/></dataValidations>',
          {
            workbookExtra:
              '<definedNames><definedName name="named">First!A1:B1</definedName></definedNames>',
          },
        ),
        { limits: { maxMetadataCells: 5 } },
      ),
    ).rejects.toThrow(/metadata cells budget/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('bounds many small merges across sheets before engine load', async () => {
    const xml = `<sheetData/><mergeCells>${Array.from({ length: 205 }, (_, index) => `<mergeCell ref="A${index + 1}:B${index + 1}"/>`).join('')}</mergeCells>`;
    const sheets = Array.from({ length: 5 }, (_, index) => ({
      name: `Sheet${index + 1}`,
      id: index + 1,
      xml,
    }));
    await expect(
      readXlsxWorkbook(createFixtureZip(createXlsxEntries(sheets))),
    ).rejects.toThrow(/workbook merges budget/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('bounds merge area by output matrix even with no cell values', async () => {
    await expect(
      readXlsxWorkbook(
        createXlsxFixture(
          '<sheetData/><mergeCells><mergeCell ref="A1:B3"/></mergeCells>',
        ),
        { limits: { maxCells: 5 } },
      ),
    ).rejects.toThrow(/matrix cells budget/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it.each([
    'xl/vbaProject.bin',
    '../outside.xml',
    'xl/../outside.xml',
    '/absolute.xml',
    'xl\\bad.xml',
  ])('rejects macro or unsafe path %s', async (path) => {
    const entries = createXlsxEntries([
      { name: 'First', id: 1, xml: '<sheetData/>' },
    ]);
    entries.push([path, '<root/>']);
    await expect(readXlsxWorkbook(createFixtureZip(entries))).rejects.toThrow();
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('rejects a macro-enabled content type despite xlsx-like names', async () => {
    const entries = createXlsxEntries([
      { name: 'First', id: 1, xml: '<sheetData/>' },
    ]);
    entries[0]![1] = String(entries[0]![1]).replace(
      'spreadsheetml.sheet.main+xml',
      'ms-excel.sheet.macroEnabled.main+xml',
    );
    await expect(readXlsxWorkbook(createFixtureZip(entries))).rejects.toThrow(
      /Macro/,
    );
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('rejects custom entities even in an otherwise unused XML part', async () => {
    const entries = createXlsxEntries([
      { name: 'First', id: 1, xml: '<sheetData/>' },
    ]);
    entries.push([
      'extra.xml',
      '<!DOCTYPE a [<!ENTITY value "boom">]><a>&value;</a>',
    ]);
    await expect(readXlsxWorkbook(createFixtureZip(entries))).rejects.toThrow(
      /entities/,
    );
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.5, NaN, Infinity, DEFAULT_XLSX_LIMITS.maxRows + 1])(
    'does not allow unsafe limit %s',
    async (maxRows) => {
      await expect(
        readXlsxWorkbook(createXlsxFixture('<sheetData/>'), {
          limits: { maxRows },
        }),
      ).rejects.toThrow(/limit/);
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
  it('checks input before copying or importing the engine', async () => {
    await expect(
      readXlsxWorkbook(createXlsxFixture('<sheetData/>'), {
        limits: { maxInputBytes: 1 },
      }),
    ).rejects.toThrow(/input/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('aborts during bounded feed without loading or returning partial results', async () => {
    const controller = new AbortController();
    const buffer = createFixtureZip([['payload', new Uint8Array(100000)]], 0);
    const pending = readXlsxWorkbook(buffer, { signal: controller.signal });
    setTimeout(() => controller.abort(), 0);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('measures actual expansion and stops before retaining a compression bomb', async () => {
    const buffer = createFixtureZip([
      ['payload', new Uint8Array(4 * 1024 * 1024)],
    ]);
    const measurements = {
      largestOutputChunk: 0,
      expandedBytes: 0,
      feedCount: 0,
    };
    const started = performance.now();
    await expect(
      unpackXlsx(
        new Uint8Array(buffer),
        resolveXlsxLimits({ maxEntryBytes: 2048 }),
        undefined,
        measurements,
      ),
    ).rejects.toThrow(/entry expansion/);
    expect(measurements.expandedBytes).toBeGreaterThan(2048);
    expect(measurements.feedCount).toBeLessThan(
      Math.ceil(buffer.byteLength / 1024),
    );
    process.stdout.write(
      JSON.stringify({
        case: 'actual-expansion-bomb',
        compressedBytes: buffer.byteLength,
        ...measurements,
        elapsedMs: performance.now() - started,
      }) + '\n',
    );
    expect(loadEngine).not.toHaveBeenCalled();
  });
  it('counts actual total across entries', async () => {
    const buffer = createFixtureZip([
      ['one', new Uint8Array(800)],
      ['two', new Uint8Array(800)],
    ]);
    await expect(
      readXlsxWorkbook(buffer, { limits: { maxUncompressedBytes: 1000 } }),
    ).rejects.toThrow(/total expansion/);
    expect(loadEngine).not.toHaveBeenCalled();
  });
});

describe('ZIP integrity and double-parser agreement', () => {
  it.each([
    'unknown binary',
    'wrong declaration',
    'missing relationship',
    'external relationship',
    'large printer payload',
  ])(
    'rejects unsafe printer binary: %s before engine loading',
    async (kind) => {
      let entries = createPrinterSettingsEntries();
      if (kind === 'unknown binary')
        entries.push(['xl/embeddings/object.bin', new Uint8Array(8)]);
      if (kind === 'wrong declaration')
        entries[0]![1] = String(entries[0]![1]).replace(
          'spreadsheetml.printerSettings',
          'application/octet-stream',
        );
      if (kind === 'missing relationship')
        entries = entries.filter(
          ([path]) => path !== 'xl/worksheets/_rels/sheet1.xml.rels',
        );
      if (kind === 'external relationship') {
        const link = entries.find(
          ([path]) => path === 'xl/worksheets/_rels/sheet1.xml.rels',
        )!;
        link[1] = String(link[1]).replace(
          'Target="',
          'TargetMode="External" Target="',
        );
      }
      if (kind === 'large printer payload')
        entries.find(([path]) => path.endsWith('.bin'))![1] = new Uint8Array(
          4096,
        );
      await expect(
        readXlsxWorkbook(
          createFixtureZip(entries),
          kind === 'large printer payload'
            ? { limits: { maxEntryBytes: 2048 } }
            : {},
        ),
      ).rejects.toThrow(
        kind === 'large printer payload'
          ? /entry expansion budget/
          : /binary|printer/,
      );
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
  it.each([
    'crc',
    'declared size',
    'local name',
    'encryption',
    'method',
    'overlap',
    'division',
    'ZIP64',
    'truncation',
    'duplicate',
  ])('rejects %s before engine loading', async (kind) => {
    let buffer = createXlsxFixture('<sheetData/>');
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const central = view.getUint32(bytes.length - 6, true);
    if (kind === 'crc') {
      view.setUint32(14, 123, true);
      view.setUint32(central + 16, 123, true);
    }
    if (kind === 'declared size') {
      view.setUint32(22, 1, true);
      view.setUint32(central + 24, 1, true);
    }
    if (kind === 'local name') bytes[30] = 120;
    if (kind === 'encryption') {
      view.setUint16(6, 1, true);
      view.setUint16(central + 8, 1, true);
    }
    if (kind === 'method') {
      view.setUint16(8, 99, true);
      view.setUint16(central + 10, 99, true);
    }
    if (kind === 'overlap') view.setUint32(central + 42, 1, true);
    if (kind === 'division') view.setUint16(bytes.length - 18, 1, true);
    if (kind === 'ZIP64') view.setUint32(central + 24, 0xffffffff, true);
    if (kind === 'truncation') buffer = buffer.slice(0, buffer.byteLength - 5);
    if (kind === 'duplicate')
      buffer = createFixtureZip([
        ['same', '1'],
        ['same', '2'],
      ]);
    await expect(readXlsxWorkbook(buffer)).rejects.toThrow();
    expect(loadEngine).not.toHaveBeenCalled();
  });
});
