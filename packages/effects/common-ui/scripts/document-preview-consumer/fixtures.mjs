import { deflateRawSync } from 'node:zlib';

// These are test documents, not a replacement parser or application engine.
function zip(entries) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [path, text] of entries) {
    const name = Buffer.from(path), bytes = Buffer.from(text), compressed = deflateRawSync(bytes);
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30), central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(bytes.length, 22); local.writeUInt16LE(name.length, 26);
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(bytes.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    parts.push(local, name, compressed); directory.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}
export function createJointPdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>'];
  for (const page of [1, 2]) {
    const stream = `BT /F1 24 Tf 20 650 Td (Preview page ${page}) Tj ET 0.2 0.4 0.8 rg 20 20 80 80 re f`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 700] /Resources << /Font << /F1 7 0 R >> >> /Contents ${page === 1 ? 4 : 6} 0 R >>`, `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf = '%PDF-1.7\n';
  const offsets = [];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; }
  const start = Buffer.byteLength(pdf);
  pdf += `xref\n0 8\n0000000000 65535 f \n${offsets.map((value) => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}
export function createJointXlsx() {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const documentRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheets = [{ name: 'First', id: 1 }, { name: 'Second', id: 2 }];
  const rows = Array.from({ length: 61 }, (_, row) => `<row r="${row + 1}">${Array.from({ length: 55 }, (_, column) => {
    let index = column + 1, letter = '';
    while (index) { index--; letter = String.fromCharCode(65 + index % 26) + letter; index = Math.floor(index / 26); }
    const value = row === 0 && column === 0 ? '001' : row === 0 && column === 1 ? '&lt;img src=&quot;https://invalid.test/leak&quot;&gt;' : `R${row + 1}C${column + 1}`;
    return `<c r="${letter}${row + 1}" t="inlineStr"><is><t>${value}</t></is></c>`;
  }).join('')}</row>`).join('');
  return zip([
    ['[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map(({ id }) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<Relationships xmlns="${rel}"><Relationship Id="root" Type="${documentRel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<workbook xmlns="${ns}" xmlns:r="${documentRel}"><sheets>${sheets.map(({ id, name }) => `<sheet name="${name}" sheetId="${id}" r:id="r${id}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${rel}"><Relationship Id="styles" Type="${documentRel}/styles" Target="styles.xml"/>${sheets.map(({ id }) => `<Relationship Id="r${id}" Type="${documentRel}/worksheet" Target="worksheets/sheet${id}.xml"/>`).join('')}</Relationships>`],
    ['xl/styles.xml', `<styleSheet xmlns="${ns}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `<worksheet xmlns="${ns}"><sheetData>${rows}</sheetData></worksheet>`],
    ['xl/worksheets/sheet2.xml', `<worksheet xmlns="${ns}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>second-sheet</t></is></c><c r="B1" s="1"><v>25569.5</v></c><c r="C1" t="b"><v>1</v></c><c r="D1"><f>2+2</f><v>4</v></c></row></sheetData></worksheet>`],
  ]);
}
export const JOINT_VIEWPORTS = Object.freeze([
  { name: 'wide', width: 1440, height: 900 }, { name: 'medium', width: 1024, height: 768 },
  { name: 'low', width: 768, height: 500 }, { name: 'phone', width: 390, height: 844 },
  { name: 'small-phone', width: 360, height: 740 }, { name: 'maximize-restore', width: 1440, height: 900, maximize: true },
]);
