import { describe, expect, it } from 'vitest';
import { createFixtureZip, createXlsxEntries, createXlsxFixture } from '../../../office/__tests__/xlsx-fixture';
import { createXlsxPreviewOperation } from '../index';

const signal = () => new AbortController().signal;
describe('real XLSX preview value projection', () => {
  it('reads real ZIP once with ordered sheets, holes, cached zero, text, UTC date and merge slaves', async () => {
    const entries = createXlsxEntries([
      { name: 'SecondId', id: 7, xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>001</t></is></c><c r="C1"><f>EXTERNAL()</f><v>0</v></c><c r="D1" t="b"><v>0</v></c><c r="E1" s="1"><v>45000.5</v></c></row></sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells>' },
      { name: 'FirstId', id: 1, xml: '<sheetData/>' },
    ]);
    const operation = createXlsxPreviewOperation({ bytes: createFixtureZip(entries), signal: signal() });
    const handle = await operation.result;
    expect(handle.sheets).toEqual([
      { name: 'SecondId', rows: [['001', '', '0', 'FALSE', '2023-03-15 12:00:00.000']] },
      { name: 'FirstId', rows: [] },
    ]);
    expect(handle.dispose()).toBe(operation.dispose());
    await operation.dispose();
    expect(handle.sheets).toEqual([]);
  });
  it('accepts exact Unicode codepoint bounds and rejects cumulative excess without truncation', async () => {
    const bytes = createXlsxFixture('<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>😀😀</t></is></c><c r="B1" t="inlineStr"><is><t>x</t></is></c></row></sheetData>');
    const exact = createXlsxPreviewOperation({ bytes, signal: signal(), limits: { maxCellCodePoints: 2, maxTotalCodePoints: 3 } });
    expect((await exact.result).sheets[0]?.rows).toEqual([['😀😀', 'x']]);
    await exact.dispose();
    await expect(createXlsxPreviewOperation({ bytes, signal: signal(), limits: { maxTotalCodePoints: 2 } }).result).rejects.toThrow(/budget/);
    await expect(createXlsxPreviewOperation({ bytes, signal: signal(), limits: { maxCellCodePoints: 1 } }).result).rejects.toThrow(/budget/);
  });
  it('leaves external hyperlinks as neutral text and does not reparse relationships', async () => {
    const entries = createXlsxEntries([{ name: 'First', id: 1, xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>visible</t></is></c></row></sheetData><hyperlinks><hyperlink ref="A1" r:id="h1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></hyperlinks>' }]);
    entries.push(['xl/worksheets/_rels/sheet1.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="h1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://never-fetch.invalid/" TargetMode="External"/></Relationships>']);
    const operation = createXlsxPreviewOperation({ bytes: createFixtureZip(entries), signal: signal() });
    expect((await operation.result).sheets[0]?.rows).toEqual([['visible']]);
    await operation.dispose();
  });
  it('rejects disguised HTML and aborted reading rather than returning an empty preview', async () => {
    await expect(createXlsxPreviewOperation({ bytes: new TextEncoder().encode('<html>error</html>').buffer, signal: signal() }).result).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(createXlsxPreviewOperation({ bytes: createXlsxFixture('<sheetData/>'), signal: controller.signal }).result).rejects.toMatchObject({ name: 'AbortError' });
  });
});
