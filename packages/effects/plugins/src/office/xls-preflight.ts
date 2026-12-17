import type { XlsxReadLimits } from './xlsx-types';
import { assertXlsxBudget } from './xlsx-budget';

const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const CFB_HEADER_SIZE = 512;
const BIFF8_VERSION = 0x0600;
const MAX_BIFF_RECORD_BYTES = 8224;
const BOF = 0x0809;
const FILEPASS = 0x002f;
const DIMENSIONS = 0x0200;
const SST = 0x00fc;
const BOUNDSHEET = 0x0085;

export function assertXlsContainer(bytes: Uint8Array) {
  if (bytes.length < CFB_HEADER_SIZE || CFB_SIGNATURE.some((byte, index) => bytes[index] !== byte)) throw new TypeError('Unsupported spreadsheet container');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = header.getUint16(30, true);
  const version = header.getUint16(26, true);
  if (header.getUint16(28, true) !== 0xfffe || !((version === 3 && sectorShift === 9) || (version === 4 && sectorShift === 12)) || header.getUint16(32, true) !== 6 || bytes.length % (2 ** sectorShift)) throw new TypeError('Invalid XLS compound header');
}

export function inspectXlsRecords(bytes: Uint8Array, limits: XlsxReadLimits) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let sheets = 0;
  let dimensions = 0;
  let hasBof = false;
  while (offset < bytes.length) {
    if (offset + 4 > bytes.length) throw new TypeError('Truncated XLS record');
    const type = view.getUint16(offset, true);
    const length = view.getUint16(offset + 2, true);
    const start = offset + 4;
    if (!type && !length && bytes.subarray(offset).every((byte) => byte === 0)) break;
    if (length > MAX_BIFF_RECORD_BYTES || start + length > bytes.length) throw new TypeError('Invalid XLS record extent');
    if (type === BOF) {
      if (length < 4 || view.getUint16(start, true) !== BIFF8_VERSION) throw new TypeError('Only BIFF8 XLS is supported');
      const kind = view.getUint16(start + 2, true);
      if (kind !== 0x0005 && kind !== 0x0010) throw new TypeError('Unsupported XLS substream');
      hasBof = true;
    }
    if (type === FILEPASS) throw new TypeError('Encrypted XLS is unsupported');
    if (type === BOUNDSHEET) {
      if (length < 8 || view.getUint8(start + 5) !== 0) throw new TypeError('XLS macro/chart sheet is unsupported');
      assertXlsxBudget(++sheets, limits.maxSheets, 'sheets');
    }
    if (type === DIMENSIONS) {
      if (length < 14) throw new TypeError('Invalid XLS dimensions');
      const rows = view.getUint32(start + 4, true);
      const columns = view.getUint16(start + 10, true);
      assertXlsxBudget(rows, limits.maxRows, 'rows');
      assertXlsxBudget(columns, limits.maxColumns, 'columns');
      dimensions += rows * columns;
      assertXlsxBudget(dimensions, limits.maxCells, 'cells');
    }
    if (type === SST) {
      if (length < 8) throw new TypeError('Invalid XLS strings');
      assertXlsxBudget(view.getUint32(start + 4, true), limits.maxCells, 'shared strings');
    }
    offset = start + length;
  }
  if (!hasBof || !sheets) throw new TypeError('XLS workbook is missing worksheets');
}
