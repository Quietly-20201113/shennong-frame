import type { DocxPreviewLimits } from '../types';
import { MEBIBYTE, resolvePreviewLimits } from '../budget';
import { DEFAULT_CSS_LIMITS } from './css-preflight';

export const DEFAULT_DOCX_LIMITS: Readonly<DocxPreviewLimits> = Object.freeze({
  maxInputBytes: 10 * MEBIBYTE, maxZipEntries: 512,
  maxUncompressedBytes: 32 * MEBIBYTE, maxEntryBytes: 8 * MEBIBYTE,
  maxParagraphs: 5000, maxTableCells: 20000, maxImages: 300,
  maxImagePixels: 4000000, maxTotalImagePixels: 12000000,
  maxPages: 100, maxDomNodes: 30000, ...DEFAULT_CSS_LIMITS,
});
export function resolveDocxLimits(overrides?: Readonly<Partial<DocxPreviewLimits>>) {
  return resolvePreviewLimits(DEFAULT_DOCX_LIMITS, overrides);
}
export function assertDocxMaximum(count: number, maximum: number, kind: string) {
  if (!Number.isSafeInteger(count) || count < 0 || count > maximum)
    throw new RangeError('DOCX ' + kind + ' budget exceeded');
}
