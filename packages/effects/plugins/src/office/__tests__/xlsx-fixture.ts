import { deflateRawSync } from 'node:zlib';

export function fixtureCrc(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createFixtureZip(
  entries: [string, string | Uint8Array][],
  method = 8,
) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const [path, content] of entries) {
    const name = Buffer.from(path);
    const bytes =
      typeof content === 'string' ? Buffer.from(content) : Buffer.from(content);
    const compressed = method === 8 ? deflateRawSync(bytes) : bytes;
    const crc = fixtureCrc(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    localParts.push(local, name, compressed);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const directory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Uint8Array.from(Buffer.concat([...localParts, directory, end])).buffer;
}

export const SHEET_NAMESPACE =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export function createXlsxEntries(
  sheets: { name: string; id: number; xml: string }[],
  workbookExtra = '',
  date1904 = false,
): [string, string | Uint8Array][] {
  return [
    [
      '[Content_Types].xml',
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map(({ id }) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ],
    [
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      'xl/workbook.xml',
      `<workbook xmlns="${SHEET_NAMESPACE}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="${date1904 ? '1' : '0'}"/><sheets>${sheets.map(({ name, id }) => `<sheet name="${name}" sheetId="${id}" r:id="rId${id}"/>`).join('')}</sheets>${workbookExtra}</workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map(({ id }) => `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${id}.xml"/>`).join('')}</Relationships>`,
    ],
    [
      'xl/styles.xml',
      `<styleSheet xmlns="${SHEET_NAMESPACE}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`,
    ],
    ...sheets.map(({ id, xml }): [string, string] => [
      `xl/worksheets/sheet${id}.xml`,
      `<worksheet xmlns="${SHEET_NAMESPACE}">${xml}</worksheet>`,
    ]),
  ];
}

export function createXlsxFixture(
  xml: string,
  options: { workbookExtra?: string; date1904?: boolean; method?: number } = {},
) {
  return createFixtureZip(
    createXlsxEntries(
      [{ name: 'First', id: 1, xml }],
      options.workbookExtra,
      options.date1904,
    ),
    options.method,
  );
}

export function createPrinterSettingsEntries(
  declaration: 'default' | 'override' = 'default',
) {
  const entries = createXlsxEntries([
    {
      name: 'First',
      id: 1,
      xml: '<sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData><pageSetup r:id="printer1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>',
    },
  ]);
  const contentType =
    'application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings';
  const declared =
    declaration === 'default'
      ? `<Default Extension="bin" ContentType="${contentType}"/>`
      : `<Override PartName="/xl/printerSettings/printerSettings1.bin" ContentType="${contentType}"/>`;
  entries[0]![1] = String(entries[0]![1]).replace(
    '</Types>',
    `${declared}</Types>`,
  );
  const devMode = new Uint8Array(220);
  const view = new DataView(devMode.buffer);
  view.setUint16(64, 0x0401, true);
  view.setUint16(68, 220, true);
  entries.push(['xl/printerSettings/printerSettings1.bin', devMode]);
  entries.push([
    'xl/worksheets/_rels/sheet1.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="printer1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/printerSettings" Target="../printerSettings/printerSettings1.bin"/></Relationships>',
  ]);
  return entries;
}
