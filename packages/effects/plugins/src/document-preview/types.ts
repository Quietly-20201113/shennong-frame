export interface PreviewDisposable { dispose(): Promise<void>; }
export interface PreviewRequest<TLimits> {
  readonly bytes: ArrayBuffer;
  readonly signal: AbortSignal;
  readonly limits?: Readonly<Partial<TLimits>>;
}
export interface PreviewReadOperation<THandle extends PreviewDisposable> extends PreviewDisposable {
  readonly result: Promise<THandle>;
}
export type PreviewReader<TLimits, THandle extends PreviewDisposable> = (request: PreviewRequest<TLimits>) => PreviewReadOperation<THandle>;
export interface PdfPreviewLimits {
  maxInputBytes: number;
  maxPages: number;
  maxImagePixels: number;
  maxCanvasPixels: number;
  maxRetainedPages: number;
}
export interface PdfPageFrame extends PreviewDisposable {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly rgba: Uint8ClampedArray;
}
export interface PdfPreviewHandle extends PreviewDisposable {
  readonly format: 'pdf';
  readonly pageCount: number;
  renderPage(request: { readonly pageNumber: number; readonly widthPx: number; readonly signal: AbortSignal }): Promise<PdfPageFrame>;
}
export interface DocxPreviewLimits {
  maxInputBytes: number;
  maxZipEntries: number;
  maxUncompressedBytes: number;
  maxEntryBytes: number;
  maxParagraphs: number;
  maxTableCells: number;
  maxImages: number;
  maxImagePixels: number;
  maxTotalImagePixels: number;
  maxPages: number;
  maxDomNodes: number;
  maxCssBytes: number;
  maxCssRules: number;
  maxCssDeclarations: number;
  maxCssSelectors: number;
  maxCssDepth: number;
  maxSelectorItems: number;
}
export interface DocxPreviewHandle extends PreviewDisposable {
  readonly format: 'docx';
  readonly html: string;
  readonly css: string;
  readonly scopeClass: string;
}
export interface XlsxPreviewLimits {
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
  maxCellCodePoints: number;
  maxTotalCodePoints: number;
}
export interface XlsxPreviewHandle extends PreviewDisposable {
  readonly format: 'xlsx';
  readonly sheets: readonly { readonly name: string; readonly rows: readonly (readonly string[])[] }[];
}
