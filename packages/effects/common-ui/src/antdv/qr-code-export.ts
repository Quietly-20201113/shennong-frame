import type { QRCodeSegment } from 'qrcode';

export interface QrCodePngOptions {
  allowEmpty?: boolean;
  errorLevel?: 'H' | 'L' | 'M' | 'Q';
  signal?: AbortSignal;
  size?: number;
}

const DEFAULT_QR_SIZE = 160;
const MAX_QR_SIZE = 4096;
const PNG_DATA_PREFIX = 'data:image/png;base64,';
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const QR_ERROR_LEVELS = new Set(['H', 'L', 'M', 'Q']);

function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('QR image generation cancelled', 'AbortError');
}

export async function renderQrCodePng(
  value: string,
  options: QrCodePngOptions = {},
): Promise<Uint8Array> {
  const { allowEmpty = false, errorLevel = 'M', signal, size = DEFAULT_QR_SIZE } = options;
  assertNotAborted(signal);
  if (typeof allowEmpty !== 'boolean') throw new TypeError('Invalid empty QR option');
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new TypeError('QR value must be a non-empty string');
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_QR_SIZE) {
    throw new RangeError(`QR size must be an integer between 1 and ${MAX_QR_SIZE}`);
  }
  if (!QR_ERROR_LEVELS.has(errorLevel)) throw new TypeError('Invalid QR error level');

  const { default: QRCode } = await import('qrcode');
  assertNotAborted(signal);
  const content: QRCodeSegment[] | string = value === '' ? [{ data: new Uint8Array(0), mode: 'byte' }] : value;
  const imageUrl = await QRCode.toDataURL(content, {
    color: { dark: '#000000ff', light: '#ffffffff' },
    errorCorrectionLevel: errorLevel,
    margin: 0,
    type: 'image/png',
    width: size,
  });
  assertNotAborted(signal);
  if (!imageUrl.startsWith(PNG_DATA_PREFIX)) throw new Error('QR encoder did not return a PNG image');
  const bytes = Uint8Array.from(atob(imageUrl.slice(PNG_DATA_PREFIX.length)), character => character.charCodeAt(0));
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throw new Error('QR encoder returned invalid PNG bytes');
  }
  return bytes;
}
