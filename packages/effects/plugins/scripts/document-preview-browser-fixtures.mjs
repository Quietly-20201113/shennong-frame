import { createRequire } from 'node:module';
import { createFixtureZip, createXlsxEntries } from '../src/office/__tests__/xlsx-fixture.ts';

const require = createRequire(new URL('../package.json', import.meta.url));
const { Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow } = require('docx');
const { unzipSync, zipSync, strFromU8, strToU8 } = require('fflate');

export async function createPreviewBrowserFixtures(browser) {
  const page = await browser.newPage();
  let pictures;
  try {
    pictures = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 3; canvas.height = 2;
      const context = canvas.getContext('2d'); context.fillStyle = '#ef4444'; context.fillRect(0, 0, 3, 2);
      const images = [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg')];
      canvas.width = 0; canvas.height = 0; return images;
    });
  } finally { await page.close(); }
  const document = new Document({ sections: [{ children: [
    new Paragraph({ text: 'same-tar-numbered-body-0 中文正文', numbering: { reference: 'used', level: 0 } }),
    new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('same-tar-table-0 中文表格')] })] })] }),
    ...pictures.map((picture, index) => new Paragraph({ children: [new ImageRun({ type: index ? 'jpg' : 'png', data: Buffer.from(picture.split(',')[1], 'base64'), transformation: { width: 3, height: 2 } })] })),
  ] }], numbering: { config: ['used', 'unused'].map((reference) => ({ reference, levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] })) } });
  const docx = Uint8Array.from(await Packer.toBuffer(document));
  const parts = unzipSync(docx);
  const rels = 'word/_rels/document.xml.rels';
  const external = zipSync({ ...parts, [rels]: strToU8(strFromU8(parts[rels]).replace('</Relationships>', '<Relationship Id="external" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://blocked.invalid/image.png" TargetMode="External"/></Relationships>')) });
  const dangerous = zipSync({ ...parts, 'word/styles.xml': strToU8(strFromU8(parts['word/styles.xml']).replace('</w:styles>', '<w:style w:type="paragraph" w:styleId="Unsafe"><w:name w:val="Unsafe"/><w:rPr><w:color w:val="ff0000;unknown:u\\72l(&quot;https://blocked.invalid&quot;)"/></w:rPr></w:style></w:styles>')) });
  const entries = createXlsxEntries([
    { name: 'First', id: 1, xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>001</t></is></c><c r="C1"><f>REMOTE()</f><v>0</v></c><c r="D1" t="b"><v>0</v></c><c r="E1" s="1"><v>45000.5</v></c></row></sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells><hyperlinks><hyperlink ref="A1" r:id="h1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></hyperlinks>' },
    { name: 'Second', id: 2, xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&lt;script&gt;not executed&lt;/script&gt;</t></is></c><c r="B1"><v>7</v></c></row></sheetData>' },
  ]);
  entries.push(['xl/worksheets/_rels/sheet1.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="h1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://blocked.invalid/" TargetMode="External"/></Relationships>']);
  return Object.fromEntries(Object.entries({ docx, external, dangerous, xlsx: new Uint8Array(createFixtureZip(entries)) }).map(([key, bytes]) => [key, [...bytes]]));
}
