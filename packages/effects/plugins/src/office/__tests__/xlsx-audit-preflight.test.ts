import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readXlsxWorkbook } from '../read-xlsx-workbook';
import {
  createFixtureZip,
  createXlsxEntries,
  createXlsxFixture,
} from './xlsx-fixture';

const { loadEngine } = vi.hoisted(() => ({ loadEngine: vi.fn() }));
vi.mock('exceljs/dist/exceljs.js', () => ({
  default: {
    Workbook: class {
      constructor() {
        loadEngine();
        throw new Error('Audit fixture reached document-mode engine');
      }
    },
  },
}));
beforeEach(() => loadEngine.mockClear());

describe('audit lexical rejection before engine allocation', () => {
  it.each([
    ' A40!$A$1:$B$1',
    '\tA40!$A$1:$B$1',
    ' A40X!$A$1:$B$1',
    'A40X!$A$1:$B$1 ',
    " 'A40 X'!$A$1:$B$1",
    "'A40 X'!$A$1:$B$1 ",
    "'A40 X'!$A$1:$B$1, 'A40 X'!$A$1:$B$1",
    "'A40 X'!$A$1:$B$1 , 'A40 X'!$A$1:$B$1",
    "\n'A40 X'!$A$1:$B$1",
    "'A40 X'!$A$1:$B$1\t",
  ])(
    'rejects raw named-range whitespace rather than trimming %s',
    async (range) => {
      const buffer = createFixtureZip(
        createXlsxEntries(
          [
            { name: 'A40 X', id: 1, xml: '<sheetData/>' },
            { name: 'A40X', id: 2, xml: '<sheetData/>' },
            { name: 'A40', id: 3, xml: '<sheetData/>' },
          ],
          `<definedNames><definedName name="named">${range}</definedName></definedNames>`,
        ),
      );
      await expect(
        readXlsxWorkbook(buffer, {
          limits: { maxRows: 10, maxMetadataCells: 4 },
        }),
      ).rejects.toThrow(/named XLSX range/);
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
  it.each(['A40 X', 'A40^X', 'A40\tX'])(
    'rejects ambiguous unquoted sheet name %s',
    async (name) => {
      const buffer = createFixtureZip(
        createXlsxEntries(
          [{ name: name.replace(/\t/g, '&#9;'), id: 1, xml: '<sheetData/>' }],
          `<definedNames><definedName name="named">${name}!$A$1:$B$1</definedName></definedNames>`,
        ),
      );
      await expect(
        readXlsxWorkbook(buffer, {
          limits: { maxRows: 10, maxMetadataCells: 2 },
        }),
      ).rejects.toThrow(/named XLSX range/);
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
  it.each([
    '0x10',
    '0X10',
    '0b10',
    '0o10',
    ' 16',
    '16 ',
    '1_000',
    '1e309',
    'NaN',
    'Infinity',
  ])(
    'rejects non-XLSX numeric syntax %s for value and cache',
    async (value) => {
      for (const formula of ['', '<f>1+1</f>']) {
        const buffer = createXlsxFixture(
          `<sheetData><row r="1"><c r="A1">${formula}<v>${value}</v></c></row></sheetData>`,
        );
        await expect(readXlsxWorkbook(buffer)).rejects.toThrow(
          /Invalid numeric cell/,
        );
        expect(loadEngine).not.toHaveBeenCalled();
      }
    },
  );
  it.each([
    '2026-02-29T00:00:00Z',
    '1900-02-29T00:00:00Z',
    '2026-10-09',
    '2026-10-09T00:00:00',
    '2026-10-09T00:00:00+00:00',
    '2026-13-09T00:00:00Z',
    '2026-10-00T00:00:00Z',
    '2026-10-09T24:00:00Z',
    '2026-10-09T00:60:00Z',
    '2026-10-09T00:00:60Z',
    '2026-10-09T00:00:00.1234Z',
    '0000-01-01T00:00:00Z',
    '2026',
    '',
  ])('rejects unsupported or invalid explicit date %s', async (value) => {
    for (const formula of ['', '<f>NOW()</f>']) {
      const buffer = createXlsxFixture(
        `<sheetData><row r="1"><c r="A1" t="d">${formula}<v>${value}</v></c></row></sheetData>`,
      );
      await expect(readXlsxWorkbook(buffer)).rejects.toThrow(/date|cached/);
      expect(loadEngine).not.toHaveBeenCalled();
    }
  });
  it.each([
    [
      "'A40 X'!$A$11:$B$11",
      { maxRows: 10, maxMetadataCells: 2 },
      /rows budget/,
    ],
    [
      "'A40 X'!$A$1:$B$1",
      { maxRows: 10, maxMetadataCells: 1 },
      /metadata cells budget/,
    ],
  ] as const)(
    'bounds legal quoted metadata %s',
    async (range, limits, error) => {
      const buffer = createFixtureZip(
        createXlsxEntries(
          [{ name: 'A40 X', id: 1, xml: '<sheetData/>' }],
          `<definedNames><definedName name="named">${range}</definedName></definedNames>`,
        ),
      );
      await expect(readXlsxWorkbook(buffer, { limits })).rejects.toThrow(error);
      expect(loadEngine).not.toHaveBeenCalled();
    },
  );
});
