import type { XlsxCellValue } from './xlsx-types';

export type XlsxWriteWorkbook = {
  sheets: { name: string; rows: readonly (readonly XlsxCellValue[])[]; widths?: readonly number[] }[];
};
export type XlsxWriteLimits = {
  maxSheets: number;
  maxRows: number;
  maxColumns: number;
  maxCells: number;
  maxTextLength: number;
  maxUncompressedBytes: number;
  maxOutputBytes: number;
};
export type XlsxWriteOptions = { signal?: AbortSignal; limits?: Partial<XlsxWriteLimits> };

export type XlsxRowSource = Iterable<readonly XlsxCellValue[]> | AsyncIterable<readonly XlsxCellValue[]>;
export type XlsxIncrementalWorkbook = {
  sheets: { name: string; rows: XlsxRowSource; widths?: readonly number[] }[];
};
export interface XlsxIncrementalWriteProgress {
  generatedRows: number;
  generatedCells: number;
  sheetIndex: number;
  sheetGeneratedRows: number;
}
export type XlsxIncrementalWriteOptions = XlsxWriteOptions & {
  onProgress?: (progress: XlsxIncrementalWriteProgress) => void;
};
