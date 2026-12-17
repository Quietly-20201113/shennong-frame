import type { ImageXlsxImage, ImageXlsxSheet, ImageXlsxWriteLimits, ImageXlsxWorkbook } from './image-xlsx-types';
import type { XlsxCellValue } from './xlsx-types';
import { assertXlsxBudget } from './xlsx-budget';

const MEBIBYTE = 1024 * 1024;
const MAX_COLUMN_WIDTH = 255;
const MAX_ROW_HEIGHT_PT = 409.5;
const MAX_DISPLAY_SIZE_PX = 32767;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;
const PNG_DIMENSIONS_LENGTH = 24;
const JPEG_START = 0xd8;
const JPEG_SCAN = 0xda;
const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
export const DEFAULT_IMAGE_XLSX_LIMITS: Readonly<ImageXlsxWriteLimits> = Object.freeze({
  maxSheets: 20, maxRows: 100001, maxColumns: 256, maxCells: 4000000, maxTextLength: 32767,
  maxUncompressedBytes: 64 * MEBIBYTE, maxOutputBytes: 64 * MEBIBYTE,
  maxImages: 512, maxImageBytes: 8 * MEBIBYTE, maxTotalImageBytes: 32 * MEBIBYTE,
  maxImagePixels: 16777216, maxTotalImagePixels: 67108864,
});

export function resolveImageXlsxLimits(overrides: Partial<ImageXlsxWriteLimits> = {}) {
  const limits = { ...DEFAULT_IMAGE_XLSX_LIMITS };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in limits) || !Number.isSafeInteger(value) || value <= 0 || value > limits[key as keyof ImageXlsxWriteLimits]) throw new RangeError(`Invalid image XLSX limit: ${key}`);
    limits[key as keyof ImageXlsxWriteLimits] = value;
  }
  return limits;
}

export function escapeImageXlsxXml(text: string) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text) || [...text].some(character => character.length === 1 && /[\ud800-\udfff]/u.test(character))) throw new TypeError('Invalid XML text');
  return text.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]!);
}

function readImagePixels(bytes: Uint8Array, format: 'png' | 'jpeg') {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (format === 'png') {
    if (bytes.length < PNG_DIMENSIONS_LENGTH) throw new TypeError('Truncated PNG image');
    return view.getUint32(PNG_WIDTH_OFFSET) * view.getUint32(PNG_HEIGHT_OFFSET);
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== JPEG_START) throw new TypeError('Invalid JPEG image');
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset++] !== 0xff) throw new TypeError('Invalid JPEG image marker');
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === JPEG_SCAN || offset + 2 > bytes.length) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) throw new TypeError('Truncated JPEG image');
    if (JPEG_FRAME_MARKERS.has(marker!)) {
      if (length < 8) throw new TypeError('Invalid JPEG frame');
      return view.getUint16(offset + 3) * view.getUint16(offset + 5);
    }
    offset += length;
  }
  throw new TypeError('Missing JPEG image dimensions');
}

export function snapshotImageXlsxWorkbook(workbook: ImageXlsxWorkbook, limits: ImageXlsxWriteLimits) {
  if (!Array.isArray(workbook?.sheets) || !workbook.sheets.length) throw new TypeError('Workbook needs sheets');
  assertXlsxBudget(workbook.sheets.length, limits.maxSheets, 'sheets');
  let images = 0, imageBytes = 0, imagePixels = 0, cells = 0, fillCells = 0;
  return workbook.sheets.map((sheet: ImageXlsxSheet) => {
    if (!sheet || !Array.isArray(sheet.images) || !Array.isArray(sheet.rows ?? []) || !Array.isArray(sheet.rowHeightsPt ?? []) || !Array.isArray(sheet.columnWidths ?? [])) throw new TypeError('Invalid image XLSX sheet');
    if (sheet.cellFill !== undefined && (typeof sheet.cellFill !== 'string' || !/^[\da-f]{6}$/iu.test(sheet.cellFill))) throw new TypeError('Invalid XLSX cell fill RGB');
    const rowHeightsPt = [...(sheet.rowHeightsPt ?? [])];
    assertXlsxBudget(rowHeightsPt.length, limits.maxRows, 'row heights');
    for (const height of rowHeightsPt) if (height !== null && (!Number.isFinite(height) || height <= 0 || height > MAX_ROW_HEIGHT_PT)) throw new RangeError('Invalid XLSX row height');
    const columnWidths = [...(sheet.columnWidths ?? [])];
    assertXlsxBudget(columnWidths.length, limits.maxColumns, 'column widths');
    for (const width of columnWidths) if (!Number.isFinite(width) || width <= 0 || width > MAX_COLUMN_WIDTH) throw new RangeError('Invalid XLSX column width');
    assertXlsxBudget((sheet.rows ?? []).length, limits.maxRows, 'rows');
    const rows = (sheet.rows ?? []).map((row: readonly XlsxCellValue[]) => {
      if (!Array.isArray(row)) throw new TypeError('Invalid XLSX row');
      assertXlsxBudget(row.length, limits.maxColumns, 'columns');
      cells += row.length;
      assertXlsxBudget(cells, limits.maxCells, 'cells');
      return row.map((value: XlsxCellValue) => value instanceof Date ? new Date(value.getTime()) : value);
    });
    let rowCount = Math.max(rows.length, rowHeightsPt.length);
    const pictures = sheet.images.map((image: ImageXlsxImage) => {
      if (!image || !(image.bytes instanceof Uint8Array) || !['png', 'jpeg'].includes(image.format)) throw new TypeError('Invalid image bytes or format');
      assertXlsxBudget(++images, limits.maxImages, 'images');
      assertXlsxBudget(image.bytes.length, limits.maxImageBytes, 'image bytes');
      if (!image.bytes.length) throw new TypeError('Empty image');
      imageBytes += image.bytes.length;
      assertXlsxBudget(imageBytes, limits.maxTotalImageBytes, 'total image bytes');
      const bytes = Uint8Array.from(image.bytes);
      const pixels = readImagePixels(bytes, image.format);
      assertXlsxBudget(pixels, limits.maxImagePixels, 'image pixels');
      if (!pixels) throw new TypeError('Invalid image dimensions');
      imagePixels += pixels;
      assertXlsxBudget(imagePixels, limits.maxTotalImagePixels, 'total image pixels');
      if (!image.anchor || !Number.isSafeInteger(image.anchor.row) || image.anchor.row < 0 || image.anchor.row >= limits.maxRows || !Number.isSafeInteger(image.anchor.column) || image.anchor.column < 0 || image.anchor.column >= limits.maxColumns) throw new RangeError('Invalid XLSX image anchor');
      for (const size of [image.widthPx, image.heightPx]) if (!Number.isFinite(size) || size <= 0 || size > MAX_DISPLAY_SIZE_PX) throw new RangeError('Invalid XLSX image display size');
      if (image.alt !== undefined && typeof image.alt !== 'string') throw new TypeError('Invalid image alternative text');
      assertXlsxBudget((image.alt ?? '').length, limits.maxTextLength, 'alternative text length');
      escapeImageXlsxXml(image.alt ?? '');
      rowCount = Math.max(rowCount, image.anchor.row + 1);
      return { ...image, bytes, anchor: { ...image.anchor } };
    });
    const declaredColumns = rows.map(row => row.length);
    if (sheet.cellFill !== undefined) {
      const additionalAnchors = new Set(pictures.filter(image => image.anchor.column >= (declaredColumns[image.anchor.row] ?? 0)).map(image => `${image.anchor.row}:${image.anchor.column}`));
      fillCells += declaredColumns.reduce((sum, count) => sum + count, 0) + additionalAnchors.size;
      assertXlsxBudget(fillCells, limits.maxCells, 'cell fill metadata');
    }
    // Image-only rows still need worksheet row elements for explicit point heights.
    return { name: sheet.name, rows: Array.from({ length: rowCount }, (_, index) => rows[index] ?? []), rowHeightsPt, columnWidths, images: pictures, declaredColumns, cellFill: sheet.cellFill?.toUpperCase() };
  });
}
