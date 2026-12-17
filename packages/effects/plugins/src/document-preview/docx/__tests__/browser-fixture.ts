export { readDocxPreview } from '../index';
export { sanitizeDocxHosts } from '../docx-html';
export { resolveDocxLimits } from '../docx-limits';
export { inspectDocxArchive } from '../docx-preflight';
export { validateDocxImages } from '../docx-images';
export { createCssBudget, inspectPreviewCss } from '../css-preflight';
export { snapshotPreviewBytes } from '../../budget';
export { resolveXlsxLimits } from '../../../office/xlsx-budget';
export { unpackXlsx } from '../../../office/xlsx-unzip';

export function installDecodeProbe(onDecoded: (bitmap: ImageBitmap) => void | Promise<void>) {
  const decode = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async (
    image: ImageBitmapSource, optionsOrX?: ImageBitmapOptions | number,
    sy?: number, sw?: number, sh?: number, options?: ImageBitmapOptions,
  ) => {
    let bitmap: ImageBitmap;
    if (typeof optionsOrX === 'number') {
      if (sy === undefined || sw === undefined || sh === undefined) throw new TypeError('Incomplete image crop');
      bitmap = await decode(image, optionsOrX, sy, sw, sh, options);
    } else bitmap = await decode(image, optionsOrX);
    await onDecoded(bitmap);
    return bitmap;
  };
  return () => { globalThis.createImageBitmap = decode; };
}

export function installStyleReadProbe(onRead: (css: string) => void) {
  const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  if (!descriptor?.get) throw new Error('Missing native textContent getter');
  const read = descriptor.get;
  Object.defineProperty(Node.prototype, 'textContent', {
    ...descriptor,
    get(this: Node) {
      const text: string | null = read.call(this);
      if (this instanceof HTMLStyleElement && text !== null) onRead(text);
      return text;
    },
  });
  return () => Object.defineProperty(Node.prototype, 'textContent', descriptor);
}
