import type { XlsxReadOptions, XlsxWorkbook } from './xlsx-types';

export type SpreadsheetReadOptions = XlsxReadOptions;
export type SpreadsheetWorkbook = {
  date1904: boolean;
  sheets: (XlsxWorkbook['sheets'][number] & { formattedRows: (string | null)[][] })[];
};
