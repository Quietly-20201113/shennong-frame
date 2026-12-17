import type { ShennongDocumentPreviewLimits, ShennongDocumentPreviewPdfPage, ShennongDocumentPreviewSheet } from './types';

export const DEFAULT_DOCUMENT_PREVIEW_LIMITS: Readonly<ShennongDocumentPreviewLimits> = Object.freeze({
  maxBytes: 10 * 1024 * 1024,
  maxPages: 100,
  maxCanvasPixels: 4_000_000,
  maxCellCharacters: 32_767,
  maxWorkbookCharacters: 4_000_000,
  maxMountedCells: 3000,
});
export const WORKBOOK_ROW_LIMIT = 1000;
export const WORKBOOK_COLUMN_LIMIT = 100;
export const GRID_PAGE_ROWS = 50;
export const GRID_PAGE_COLUMNS = 50;
export const DOCUMENT_PREVIEW_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'";

export function resolvePreviewLimits(overrides: Partial<ShennongDocumentPreviewLimits> = {}): Readonly<ShennongDocumentPreviewLimits> {
  const limits = { ...DEFAULT_DOCUMENT_PREVIEW_LIMITS };
  for (const key of Object.keys(overrides) as Array<keyof ShennongDocumentPreviewLimits>) {
    const value = overrides[key];
    if (!(key in limits) || !Number.isSafeInteger(value) || value === undefined || value <= 0 || value > limits[key]) {
      throw new Error('文件查看范围无效');
    }
    limits[key] = value;
  }
  return Object.freeze(limits);
}

export function validatePreviewWorkbook(sheets: readonly ShennongDocumentPreviewSheet[], limits: Readonly<ShennongDocumentPreviewLimits>) {
  if (limits.maxMountedCells < 4) throw new Error('表格内容超出可查看范围');
  let characters = 0;
  for (const sheet of sheets) {
    if (typeof sheet.name !== 'string' || !Array.isArray(sheet.rows) || sheet.rows.length > WORKBOOK_ROW_LIMIT) throw new Error('表格内容超出可查看范围');
    for (const row of sheet.rows) {
      if (!Array.isArray(row) || row.length > WORKBOOK_COLUMN_LIMIT) throw new Error('表格内容超出可查看范围');
      for (const cell of row) {
        if (typeof cell !== 'string') throw new Error('表格内容不完整');
        let length = 0;
        for (const _character of cell) {
          length += 1;
          characters += 1;
          if (length > limits.maxCellCharacters || characters > limits.maxWorkbookCharacters) throw new Error('表格内容超出可查看范围');
        }
      }
    }
  }
}

export function validatePreviewPage(page: ShennongDocumentPreviewPdfPage, limits: Readonly<ShennongDocumentPreviewLimits>) {
  if (!Number.isSafeInteger(page.widthPx) || !Number.isSafeInteger(page.heightPx) || page.widthPx <= 0 || page.heightPx <= 0
    || page.widthPx * page.heightPx > limits.maxCanvasPixels || !(page.rgba instanceof Uint8ClampedArray)
    || page.rgba.length !== page.widthPx * page.heightPx * 4) throw new Error('文件页面超出可查看范围');
}

export function buildDocumentPreviewSrcdoc(html: string, css: string, scopeClass = 'sn-document-preview-body') {
  if (!/^[a-z][a-z0-9_-]*$/i.test(scopeClass)) throw new Error('文件显示范围无效');
  // The adapter owns HTML/CSS validation. Escaping '<' additionally prevents a style raw-text breakout.
  const stylesheet = css.replaceAll('<', '\\3c ');
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${DOCUMENT_PREVIEW_CSP}"><meta charset="UTF-8"><style>html,body{margin:0;background:white;color:#222}body{overflow-wrap:anywhere}img{max-width:100%}${stylesheet}</style></head><body><article class="${scopeClass}">${html}</article></body></html>`;
}
