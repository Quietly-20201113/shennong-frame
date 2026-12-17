import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { readXlsxWorkbook } from '../index';
import {
  createFixtureZip,
  createXlsxEntries,
  createXlsxFixture,
} from './xlsx-fixture';

describe('audit actual-engine readbacks', () => {
  it.each(['A40 X', "O'Brien", 'A40^X', 'A40,X'])(
    'accepts safely quoted name %s at the exact metadata boundary',
    async (name) => {
      const range = `'${name.replace(/'/g, "''")}'!$A$1:$B$1`;
      const buffer = createFixtureZip(
        createXlsxEntries(
          [
            {
              name,
              id: 1,
              xml: '<sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData>',
            },
          ],
          `<definedNames><definedName name="named">${range}</definedName></definedNames>`,
        ),
      );
      expect(
        await readXlsxWorkbook(buffer, {
          limits: { maxRows: 10, maxMetadataCells: 2 },
        }),
      ).toEqual({ sheets: [{ name, rows: [[7]] }] });
      const engine = new ExcelJS.Workbook();
      await engine.xlsx.load(buffer);
      const addresses: unknown[][] = [];
      engine.definedNames.forEach((_name, address) =>
        addresses.push([address.row, address.col]),
      );
      expect(addresses).toEqual([
        [1, 1],
        [1, 2],
      ]);
    },
  );
  it.each([
    ['2026-10-09T00:00:00Z', '2026-10-09T00:00:00.000Z'],
    ['2024-02-29T23:59:59.123Z', '2024-02-29T23:59:59.123Z'],
    ['2000-02-29T00:00:00.1Z', '2000-02-29T00:00:00.100Z'],
    ['0001-01-01T00:00:00.01Z', '0001-01-01T00:00:00.010Z'],
    ['0099-12-31T23:59:59Z', '0099-12-31T23:59:59.000Z'],
    ['9999-12-31T23:59:59.999Z', '9999-12-31T23:59:59.999Z'],
  ])(
    'preserves explicit UTC date %s in value and formula cache',
    async (value, expected) => {
      const buffer = createXlsxFixture(
        `<sheetData><row r="1"><c r="A1" t="d"><v>${value}</v></c><c r="B1" t="d"><f>NOW()</f><v>${value}</v></c></row></sheetData>`,
      );
      const row = (await readXlsxWorkbook(buffer)).sheets[0]!.rows[0]!;
      for (const date of row) {
        expect(date).toBeInstanceOf(Date);
        expect((date as Date).toISOString()).toBe(expected);
      }
    },
  );
  it.each([
    ['0', 0],
    ['-0', -0],
    ['+0', 0],
    ['-16', -16],
    ['+16', 16],
    ['.5', 0.5],
    ['1.', 1],
    ['1.25', 1.25],
    ['1e2', 100],
    ['1E+2', 100],
    ['-2.5e-2', -0.025],
    ['1.7976931348623157e308', Number.MAX_VALUE],
    ['5e-324', Number.MIN_VALUE],
    ['1e-324', 0],
  ])(
    'keeps decimal/scientific %s identical in value and cached formula',
    async (text, expected) => {
      const buffer = createXlsxFixture(
        `<sheetData><row r="1"><c r="A1"><v>${text}</v></c><c r="B1"><f>1+1</f><v>${text}</v></c></row></sheetData>`,
      );
      expect((await readXlsxWorkbook(buffer)).sheets[0]!.rows[0]).toEqual([
        expected,
        expected,
      ]);
    },
  );
});
