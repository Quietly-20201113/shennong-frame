import type { WordImageDimensions, WordImageInput } from './types';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const PNG_CHUNK_OVERHEAD = 12;
const PNG_HEADER_LENGTH = 13;
const CRC_INITIAL = 0xffffffff;
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_BITS = 8;
const JPEG_START = 0xd8;
const JPEG_END = 0xd9;

export function assertWordNotAborted(signal?: AbortSignal) {
  if (signal?.aborted)
    throw new DOMException('Word generation cancelled', 'AbortError');
}

function validatePng(bytes: Uint8Array) {
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte))
    throw new TypeError('Invalid PNG image');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = PNG_SIGNATURE.length;
  let hasPixels = false;
  while (offset + PNG_CHUNK_OVERHEAD <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + length + PNG_CHUNK_OVERHEAD;
    if (end > bytes.length) throw new TypeError('Truncated PNG image');
    const kind = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (
      offset === PNG_SIGNATURE.length &&
      (kind !== 'IHDR' || length !== PNG_HEADER_LENGTH)
    )
      throw new TypeError('Invalid PNG image header');
    let crc = CRC_INITIAL;
    for (const byte of bytes.subarray(offset + 4, end - 4)) {
      crc ^= byte;
      for (let bit = 0; bit < BYTE_BITS; bit++)
        crc = (crc >>> 1) ^ (crc & 1 ? CRC_POLYNOMIAL : 0);
    }
    if ((crc ^ CRC_INITIAL) >>> 0 !== view.getUint32(end - 4))
      throw new TypeError('Corrupt PNG image checksum');
    hasPixels ||= kind === 'IDAT';
    if (kind === 'IEND') {
      if (!hasPixels || length !== 0 || end !== bytes.length)
        throw new TypeError('Invalid PNG image end');
      return;
    }
    offset = end;
  }
  throw new TypeError('Truncated PNG image');
}

function validateJpeg(bytes: Uint8Array) {
  if (
    bytes.length < 4 ||
    bytes[0] !== 0xff ||
    bytes[1] !== JPEG_START ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== JPEG_END
  )
    throw new TypeError('Invalid or truncated JPEG image');
}

export async function validateWordImage(
  inline: WordImageInput,
  signal?: AbortSignal,
): Promise<WordImageDimensions> {
  assertWordNotAborted(signal);
  if (inline.format === 'png') validatePng(inline.bytes);
  else validateJpeg(inline.bytes);
  if (typeof globalThis.createImageBitmap !== 'function')
    throw new Error('Image decoding is unavailable in this environment');
  // docx stores bytes without decoding. A valid header alone is not a usable picture.
  const bitmap = await createImageBitmap(
    new Blob([Uint8Array.from(inline.bytes).buffer], {
      type: `image/${inline.format}`,
    }),
  );
  try {
    assertWordNotAborted(signal);
    if (bitmap.width <= 0 || bitmap.height <= 0)
      throw new TypeError('Invalid image dimensions');
    return {
      widthPx: bitmap.width,
      heightPx: bitmap.height,
      format: inline.format,
    };
  } finally {
    bitmap.close();
  }
}
