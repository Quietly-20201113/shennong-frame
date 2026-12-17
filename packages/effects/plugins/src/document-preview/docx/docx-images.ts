import type { DocxPreviewLimits } from '../types';
import { parseWordImage } from '../../office/parse-word-image';
import { assertDocxMaximum } from './docx-limits';

const JPEG_SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
export function inspectRasterHeader(bytes: Uint8Array) {
  if (bytes.length >= 33 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(8) !== 13 || String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR')
      throw new TypeError('Invalid DOCX PNG header');
    return { widthPx: view.getUint32(16), heightPx: view.getUint32(20), format: 'png' as const };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new TypeError('DOCX image must be PNG or JPEG');
  let cursor = 2;
  while (cursor < bytes.length) {
    if (bytes[cursor++] !== 0xff) throw new TypeError('Invalid DOCX JPEG marker');
    while (bytes[cursor] === 0xff) cursor++;
    const marker = bytes[cursor++];
    if (marker === undefined || marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (cursor + 2 > bytes.length) break;
    const length = bytes[cursor]! * 256 + bytes[cursor + 1]!;
    if (length < 2 || cursor + length > bytes.length) break;
    if (JPEG_SOF_MARKERS.has(marker) && length >= 8)
      return { heightPx: bytes[cursor + 3]! * 256 + bytes[cursor + 4]!,
        widthPx: bytes[cursor + 5]! * 256 + bytes[cursor + 6]!, format: 'jpeg' as const };
    cursor += length;
  }
  throw new TypeError('Missing DOCX JPEG dimensions');
}
function encodeImage(bytes: Uint8Array, format: 'png' | 'jpeg') {
  const CHUNK_BYTES = 4096;
  const parts: string[] = [];
  for (let cursor = 0; cursor < bytes.length; cursor += CHUNK_BYTES)
    parts.push(String.fromCharCode(...bytes.subarray(cursor, cursor + CHUNK_BYTES)));
  return 'data:image/' + format + ';base64,' + btoa(parts.join(''));
}
export async function validateDocxImages(
  pictures: readonly Uint8Array[], limits: DocxPreviewLimits, signal: AbortSignal,
) {
  assertDocxMaximum(pictures.length, limits.maxImages, 'images');
  const headers = pictures.map(inspectRasterHeader);
  let pixels = 0;
  for (const header of headers) {
    if (header.widthPx <= 0 || header.heightPx <= 0) throw new TypeError('Invalid DOCX image dimensions');
    const count = header.widthPx * header.heightPx;
    assertDocxMaximum(count, limits.maxImagePixels, 'image pixels');
    pixels += count;
    assertDocxMaximum(pixels, limits.maxTotalImagePixels, 'total image pixels');
  }
  const urls = new Set<string>();
  for (let index = 0; index < pictures.length; index++) {
    const bytes = pictures[index]!;
    const header = headers[index]!;
    const dimensions = await parseWordImage({ bytes, format: header.format }, { signal });
    if (dimensions.widthPx !== header.widthPx || dimensions.heightPx !== header.heightPx)
      throw new TypeError('DOCX image decoder disagrees with header');
    urls.add(encodeImage(bytes, header.format));
  }
  return urls;
}
