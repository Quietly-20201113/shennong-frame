import type { ImageXlsxImage, ImageXlsxWorkbook, ImageXlsxWriteOptions } from './image-xlsx-types';
import { generateXlsxWorkbook, XLSX_MIME_TYPE } from './generate-xlsx-workbook';
import { escapeImageXlsxXml, resolveImageXlsxLimits, snapshotImageXlsxWorkbook } from './image-xlsx-validation';
import { parseWordImage } from './parse-word-image';
import { assertXlsxBudget, assertXlsxNotAborted, yieldXlsxReading } from './xlsx-budget';

const EMU_PER_PIXEL = 9525;
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const DRAWING_MAIN_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const DRAWING_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.drawing+xml';
const BASE_FILL_COUNT = 2;
const BASE_STYLE_COUNT = 2;
const DATE_STYLE_INDEX = 1;
const DATE_FORMAT_ID = 164;
const STYLES_PER_FILL = 2;
const COLUMN_RADIX = 26;

function getCellAddress(column: number, row: number) {
  let name = '';
  for (let position = column + 1; position > 0; position = Math.floor((position - 1) / COLUMN_RADIX)) name = String.fromCharCode(65 + (position - 1) % COLUMN_RADIX) + name;
  return `${name}${row + 1}`;
}

function fillCells(rowXml: string, row: number, declaredColumns: number, images: ImageXlsxImage[], style: number) {
  const columns = new Set(Array.from({ length: declaredColumns }, (_, column) => column));
  for (const image of images) if (image.anchor.row === row) columns.add(image.anchor.column);
  const existing = new Map([...rowXml.matchAll(/<c r="([A-Z]+\d+)"[^>]*>[\s\S]*?<\/c>/gu)].map(match => [match[1]!, match[0]]));
  return [...columns].sort((left, right) => left - right).map(column => {
    const address = getCellAddress(column, row), cell = existing.get(address);
    if (!cell) return `<c r="${address}" s="${style}"/>`;
    return / s="\d+"/u.test(cell) ? cell.replace(/ s="(\d+)"/u, (_match, current: string) => ` s="${Number(current) === DATE_STYLE_INDEX ? style + 1 : style}"`) : cell.replace('<c ', `<c s="${style}" `);
  }).join('');
}

function createImageAnchor(image: ImageXlsxImage, id: number, relationship: number) {
  const width = Math.round(image.widthPx * EMU_PER_PIXEL), height = Math.round(image.heightPx * EMU_PER_PIXEL);
  if (!width || !height) throw new RangeError('Invalid XLSX image display size');
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${image.anchor.column}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${image.anchor.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${width}" cy="${height}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Image ${id}" descr="${escapeImageXlsxXml(image.alt ?? '')}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${relationship}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
}

export async function generateImageXlsxWorkbook(workbook: ImageXlsxWorkbook, options: ImageXlsxWriteOptions = {}): Promise<Blob> {
  const signal = options.signal;
  assertXlsxNotAborted(signal);
  const limits = resolveImageXlsxLimits(options.limits);
  // Freeze every sheet, coordinate, Date and byte buffer before the first await.
  const sheets = snapshotImageXlsxWorkbook(workbook, limits);
  let decodedPixels = 0;
  for (const sheet of sheets) for (const image of sheet.images) {
    const dimensions = await parseWordImage(image, { signal });
    const pixels = dimensions.widthPx * dimensions.heightPx;
    assertXlsxBudget(pixels, limits.maxImagePixels, 'decoded image pixels');
    decodedPixels += pixels;
    assertXlsxBudget(decodedPixels, limits.maxTotalImagePixels, 'total decoded image pixels');
  }
  const { maxImages: _images, maxImageBytes: _imageBytes, maxTotalImageBytes: _totalImageBytes, maxImagePixels: _imagePixels, maxTotalImagePixels: _totalImagePixels, ...valueLimits } = limits;
  const base = await generateXlsxWorkbook({ sheets: sheets.map(sheet => ({ name: sheet.name, rows: sheet.rows, widths: sheet.columnWidths })) }, { signal, limits: valueLimits });
  assertXlsxNotAborted(signal);
  const { strFromU8, strToU8, unzipSync, zipSync } = await import('fflate');
  const files = unzipSync(new Uint8Array(await base.arrayBuffer()));
  assertXlsxNotAborted(signal);
  let expandedBytes = Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0);
  assertXlsxBudget(expandedBytes, limits.maxUncompressedBytes, 'image write expansion');
  const addPart = (path: string, bytes: Uint8Array) => {
    expandedBytes += bytes.length - (files[path]?.length ?? 0);
    assertXlsxBudget(expandedBytes, limits.maxUncompressedBytes, 'image write expansion');
    files[path] = bytes;
  };
  const contentTypes: string[] = [], formats = new Set<string>();
  const colors = [...new Set(sheets.filter(sheet => sheet.cellFill && (sheet.declaredColumns.some(count => count > 0) || sheet.images.length)).map(sheet => sheet.cellFill!))];
  if (colors.length) {
    const path = 'xl/styles.xml';
    const fills = colors.map(color => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`).join('');
    const styles = colors.map((_color, index) => `<xf numFmtId="0" fillId="${BASE_FILL_COUNT + index}" xfId="0" applyFill="1"/><xf numFmtId="${DATE_FORMAT_ID}" fillId="${BASE_FILL_COUNT + index}" xfId="0" applyFill="1" applyNumberFormat="1"/>`).join('');
    addPart(path, strToU8(strFromU8(files[path]!).replace(`<fills count="${BASE_FILL_COUNT}">`, `<fills count="${BASE_FILL_COUNT + colors.length}">`).replace('</fills>', `${fills}</fills>`).replace(`<cellXfs count="${BASE_STYLE_COUNT}">`, `<cellXfs count="${BASE_STYLE_COUNT + colors.length * STYLES_PER_FILL}">`).replace('</cellXfs>', `${styles}</cellXfs>`)));
  }
  let imageId = 0;
  for (const [sheetIndex, sheet] of sheets.entries()) {
    await yieldXlsxReading(signal);
    const number = sheetIndex + 1, path = `xl/worksheets/sheet${number}.xml`;
    let xml = strFromU8(files[path]!);
    xml = xml.replace(/<row r="(\d+)">([\s\S]*?)<\/row>/gu, (_row, position: string, contents: string) => {
      const index = Number(position) - 1, height = sheet.rowHeightsPt[index];
      const cells = sheet.cellFill ? fillCells(contents, index, sheet.declaredColumns[index] ?? 0, sheet.images, BASE_STYLE_COUNT + colors.indexOf(sheet.cellFill) * STYLES_PER_FILL) : contents;
      return `<row r="${position}"${height == null ? '' : ` ht="${height}" customHeight="1"`}>${cells}</row>`;
    });
    if (sheet.images.length) {
      const anchors: string[] = [], relationships: string[] = [];
      for (const [index, image] of sheet.images.entries()) {
        await yieldXlsxReading(signal);
        const id = ++imageId;
        addPart(`xl/media/image${id}.${image.format}`, image.bytes);
        formats.add(image.format);
        anchors.push(createImageAnchor(image, id, index + 1));
        relationships.push(`<Relationship Id="rId${index + 1}" Type="${REL_NS}/image" Target="../media/image${id}.${image.format}"/>`);
      }
      addPart(`xl/drawings/drawing${number}.xml`, strToU8(`<xdr:wsDr xmlns:xdr="${DRAWING_NS}" xmlns:a="${DRAWING_MAIN_NS}" xmlns:r="${REL_NS}">${anchors.join('')}</xdr:wsDr>`));
      addPart(`xl/drawings/_rels/drawing${number}.xml.rels`, strToU8(`<Relationships xmlns="${PACKAGE_REL_NS}">${relationships.join('')}</Relationships>`));
      addPart(`xl/worksheets/_rels/sheet${number}.xml.rels`, strToU8(`<Relationships xmlns="${PACKAGE_REL_NS}"><Relationship Id="imageDrawing" Type="${REL_NS}/drawing" Target="../drawings/drawing${number}.xml"/></Relationships>`));
      contentTypes.push(`<Override PartName="/xl/drawings/drawing${number}.xml" ContentType="${DRAWING_CONTENT_TYPE}"/>`);
      xml = xml.replace('<worksheet ', `<worksheet xmlns:r="${REL_NS}" `).replace('</worksheet>', '<drawing r:id="imageDrawing"/></worksheet>');
    }
    addPart(path, strToU8(xml));
  }
  const defaults = [...formats].map(format => `<Default Extension="${format}" ContentType="image/${format}"/>`).join('');
  addPart('[Content_Types].xml', strToU8(strFromU8(files['[Content_Types].xml']!).replace('</Types>', `${defaults}${contentTypes.join('')}</Types>`)));
  await yieldXlsxReading(signal);
  const output = zipSync(files);
  assertXlsxNotAborted(signal);
  assertXlsxBudget(output.length, limits.maxOutputBytes, 'image output');
  return new Blob([Uint8Array.from(output).buffer], { type: XLSX_MIME_TYPE });
}
