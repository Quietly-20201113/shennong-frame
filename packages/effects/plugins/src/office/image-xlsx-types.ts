import type { XlsxCellValue } from './xlsx-types';
import type { XlsxWriteLimits } from './xlsx-write-types';

export type ImageXlsxImage = {
  bytes: Uint8Array;
  format: 'png' | 'jpeg';
  anchor: { row: number; column: number };
  widthPx: number;
  heightPx: number;
  alt?: string;
};

export type ImageXlsxSheet = {
  name: string;
  rows?: readonly (readonly XlsxCellValue[])[];
  images: readonly ImageXlsxImage[];
  rowHeightsPt?: readonly (number | null)[];
  columnWidths?: readonly number[];
  cellFill?: string;
};

export type ImageXlsxWorkbook = { sheets: readonly ImageXlsxSheet[] };

export type ImageXlsxWriteLimits = XlsxWriteLimits & {
  maxImages: number;
  maxImageBytes: number;
  maxTotalImageBytes: number;
  maxImagePixels: number;
  maxTotalImagePixels: number;
};

export type ImageXlsxWriteOptions = {
  signal?: AbortSignal;
  limits?: Partial<ImageXlsxWriteLimits>;
};
