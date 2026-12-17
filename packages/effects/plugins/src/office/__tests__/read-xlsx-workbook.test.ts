import { describe, expect, it } from 'vitest';
import { readXlsxWorkbook } from '../index';
import {
  createFixtureZip,
  createPrinterSettingsEntries,
  createXlsxEntries,
  createXlsxFixture,
} from './xlsx-fixture';

describe('real neutral XLSX reader', () => {
  it('uses workbook order rather than sheet id and preserves holes, zeros and booleans', async () => {
    const buffer = createFixtureZip(
      createXlsxEntries([
        {
          name: 'SecondId',
          id: 7,
          xml: '<sheetData><row r="1"><c r="B1"><v>0</v></c><c r="D1" t="b"><v>0</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>last</t></is></c></row></sheetData>',
        },
        { name: 'FirstId', id: 1, xml: '<sheetData/>' },
      ]),
    );
    expect(await readXlsxWorkbook(buffer)).toEqual({
      sheets: [
        {
          name: 'SecondId',
          rows: [
            [null, 0, null, false],
            [null, null, null, null],
            ['last', null, null, null],
          ],
        },
        { name: 'FirstId', rows: [] },
      ],
    });
  });
  it('keeps formula cached zero, false and empty text without evaluating', async () => {
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1"><f>EXTERNAL()</f><v>0</v></c><c r="B1" t="b"><f>TRUE()</f><v>0</v></c><c r="C1" t="str"><f>""</f><v/></c></row></sheetData>',
    );
    expect((await readXlsxWorkbook(buffer)).sheets[0]?.rows).toEqual([
      [0, false, ''],
    ]);
  });
  it('keeps text including entity escapes, rich text and leading zeros', async () => {
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><r><t>hello </t></r><r><t>&amp; 001</t></r></is></c><c r="B1" t="str"><v>001</v></c></row></sheetData>',
    );
    expect((await readXlsxWorkbook(buffer)).sheets[0]?.rows).toEqual([
      ['hello & 001', '001'],
    ]);
  });
  it('keeps shared strings, shared formula caches, merge slaves null and trailing style cells out', async () => {
    const entries = createXlsxEntries([
      {
        name: 'First',
        id: 1,
        xml: '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><f t="shared" si="0" ref="C1:C2">1+1</f><v>2</v></c></row><row r="2"><c r="C2"><f t="shared" si="0"/><v>0</v></c></row><row r="10"><c r="F10" s="1"/></row></sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells>',
      },
    ]);
    entries.push([
      'xl/sharedStrings.xml',
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>shared</t></si></sst>',
    ]);
    expect(
      (await readXlsxWorkbook(createFixtureZip(entries))).sheets[0]?.rows,
    ).toEqual([
      ['shared', null, 2],
      [null, null, 0],
    ]);
  });
  it('returns hyperlink display text without fetching its URL', async () => {
    const entries = createXlsxEntries([
      {
        name: 'First',
        id: 1,
        xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>visible</t></is></c></row></sheetData><hyperlinks><hyperlink ref="A1" r:id="h1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></hyperlinks>',
      },
    ]);
    entries.push([
      'xl/worksheets/_rels/sheet1.xml.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="h1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://never-fetch.invalid/" TargetMode="External"/></Relationships>',
    ]);
    expect(
      (await readXlsxWorkbook(createFixtureZip(entries))).sheets[0]?.rows,
    ).toEqual([['visible']]);
  });
  it('supports stored archives and bounded names and validation', async () => {
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1"><v>3</v></c></row></sheetData><dataValidations><dataValidation type="whole" sqref="A1:A2"><formula1>0</formula1></dataValidation></dataValidations>',
      {
        method: 0,
        workbookExtra:
          '<definedNames><definedName name="small">First!$A$1:$A$2</definedName></definedNames>',
      },
    );
    expect((await readXlsxWorkbook(buffer)).sheets[0]?.rows).toEqual([[3]]);
  });
  it.each(['default', 'override'] as const)(
    'reads ordinary bounded printer settings with %s declaration, not as a macro',
    async (declaration) => {
      expect(
        (
          await readXlsxWorkbook(
            createFixtureZip(createPrinterSettingsEntries(declaration)),
          )
        ).sheets[0]?.rows,
      ).toEqual([[7]]);
    },
  );
  it('accepts exact physical-cell boundary without trailing styles growing output', async () => {
    const xml =
      '<sheetData><row r="1"><c r="A1"><v>3</v></c></row><row r="2"><c r="B2" s="1"/></row><row r="3"><c r="C3" s="1"/></row><row r="10"><c r="F10" s="1"/></row></sheetData>';
    expect(
      (
        await readXlsxWorkbook(createXlsxFixture(xml), {
          limits: { maxCells: 4 },
        })
      ).sheets[0]?.rows,
    ).toEqual([[3]]);
    await expect(
      readXlsxWorkbook(createXlsxFixture(xml), { limits: { maxCells: 3 } }),
    ).rejects.toThrow(/source cells budget/);
  });
  it('does not charge merge area to named and validation metadata', async () => {
    const xml =
      '<sheetData><row r="1"><c r="A1"><v>3</v></c></row></sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells><dataValidations><dataValidation type="whole" sqref="A1"><formula1>0</formula1></dataValidation></dataValidations>';
    expect(
      (
        await readXlsxWorkbook(createXlsxFixture(xml), {
          limits: { maxCells: 2, maxMetadataCells: 1 },
        })
      ).sheets[0]?.rows,
    ).toEqual([[3, null]]);
  });
  it.each([
    [1, '1900-01-01'],
    [59, '1900-02-28'],
    [61, '1900-03-01'],
    [45000.5, '2023-03-15'],
  ])(
    'decodes serial %s to an independent UTC calendar expectation',
    async (serial, date) => {
      const buffer = createXlsxFixture(
        `<sheetData><row r="1"><c r="A1" s="1"><v>${serial}</v></c></row></sheetData>`,
      );
      const value = (await readXlsxWorkbook(buffer)).sheets[0]?.rows[0]?.[0];
      expect(value).toBeInstanceOf(Date);
      expect((value as Date).toISOString()).toBe(
        `${date}T${serial === 45000.5 ? '12' : '00'}:00:00.000Z`,
      );
    },
  );
  it('decodes the 1904 epoch and time fraction', async () => {
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1" s="1"><v>0.25</v></c></row></sheetData>',
      { date1904: true },
    );
    expect((await readXlsxWorkbook(buffer)).sheets[0]?.rows[0]?.[0]).toEqual(
      new Date('1904-01-01T06:00:00.000Z'),
    );
  });
  it.each([60, 60.75])('rejects fictional date %s', async (serial) => {
    await expect(
      readXlsxWorkbook(
        createXlsxFixture(
          `<sheetData><row r="1"><c r="A1" s="1"><v>${serial}</v></c></row></sheetData>`,
        ),
      ),
    ).rejects.toThrow(/date/i);
  });
  it.each([
    '<sheetData><row r="1"><c r="A1"><f>1+1</f></c></row></sheetData>',
    '<sheetData><row r="1"><c r="A1" t="e"><v>#N/A</v></c></row></sheetData>',
    '<sheetData><row r="10002"><c r="A10002"><v>1</v></c></row></sheetData>',
    '<sheetData><row r="1"><c r="IW1"><v>1</v></c></row></sheetData>',
    '<sheetData/><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>',
    '<sheetData/><dataValidations><dataValidation sqref="A1:XFD1048576"/></dataValidations>',
  ])('rejects unsafe cells or ranges before loading', async (xml) => {
    await expect(readXlsxWorkbook(createXlsxFixture(xml))).rejects.toThrow();
  });
  it('snapshots caller bytes before awaiting engine imports', async () => {
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1"><v>2</v></c></row></sheetData>',
    );
    const pending = readXlsxWorkbook(buffer);
    new Uint8Array(buffer).fill(0);
    expect((await pending).sheets[0]?.rows).toEqual([[2]]);
  });
  it('rejects cancellation instead of returning an empty or partial book', async () => {
    const controller = new AbortController();
    const pending = readXlsxWorkbook(createXlsxFixture('<sheetData/>'), {
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
