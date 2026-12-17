import type { XlsxReadLimits } from './xlsx-types';

const MEBIBYTE = 1024 * 1024;
export const DEFAULT_XLSX_LIMITS: Readonly<XlsxReadLimits> = Object.freeze({
  maxInputBytes: 10 * MEBIBYTE,
  maxUncompressedBytes: 64 * MEBIBYTE,
  maxEntryBytes: 16 * MEBIBYTE,
  maxZipEntries: 512,
  maxSheets: 20,
  maxRows: 10001,
  maxColumns: 256,
  maxCells: 500000,
  maxMergesPerSheet: 256,
  maxMerges: 1024,
  maxDefinedNames: 256,
  maxDefinedNameRanges: 512,
  maxValidationRangesPerSheet: 256,
  maxValidationRanges: 1024,
  maxMetadataCells: 500000,
});

export function resolveXlsxLimits(
  overrides: Partial<XlsxReadLimits> = {},
): XlsxReadLimits {
  const limits = { ...DEFAULT_XLSX_LIMITS };
  for (const [key, value] of Object.entries(overrides)) {
    if (
      !(key in limits) ||
      !Number.isSafeInteger(value) ||
      value <= 0 ||
      value > limits[key as keyof XlsxReadLimits]
    )
      throw new RangeError(`Invalid XLSX limit: ${key}`);
    limits[key as keyof XlsxReadLimits] = value;
  }
  return limits;
}

export function assertXlsxNotAborted(signal?: AbortSignal) {
  if (signal?.aborted)
    throw new DOMException('Workbook reading cancelled', 'AbortError');
}

export async function yieldXlsxReading(signal?: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  assertXlsxNotAborted(signal);
}

export function assertXlsxBudget(
  value: number,
  maximum: number,
  label: string,
) {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum)
    throw new RangeError(`XLSX ${label} budget exceeded`);
}
