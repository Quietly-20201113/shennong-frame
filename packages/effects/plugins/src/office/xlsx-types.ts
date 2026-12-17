export type XlsxCellValue = string | number | boolean | Date | null;
export type XlsxWorkbook = {
  sheets: { name: string; rows: XlsxCellValue[][] }[];
};
export type XlsxReadLimits = {
  maxInputBytes: number;
  maxUncompressedBytes: number;
  maxEntryBytes: number;
  maxZipEntries: number;
  maxSheets: number;
  maxRows: number;
  maxColumns: number;
  maxCells: number;
  maxMergesPerSheet: number;
  maxMerges: number;
  maxDefinedNames: number;
  maxDefinedNameRanges: number;
  maxValidationRangesPerSheet: number;
  maxValidationRanges: number;
  maxMetadataCells: number;
};
export type XlsxReadOptions = {
  signal?: AbortSignal;
  limits?: Partial<XlsxReadLimits>;
};
