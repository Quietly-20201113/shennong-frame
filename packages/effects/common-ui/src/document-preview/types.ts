export type ShennongDocumentFormat = 'pdf' | 'docx' | 'xlsx';
export type ShennongDocumentPreviewState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export interface ShennongDocumentPreviewLimits {
  maxBytes: number;
  maxPages: number;
  maxCanvasPixels: number;
  maxCellCharacters: number;
  maxWorkbookCharacters: number;
  maxMountedCells: number;
}

export interface ShennongDocumentPreviewDisposable {
  dispose: () => Promise<void>;
}

export interface ShennongDocumentPreviewPdfPage extends ShennongDocumentPreviewDisposable {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly rgba: Uint8ClampedArray;
}

export interface ShennongDocumentPreviewPdfRenderOptions {
  readonly pageNumber: number;
  readonly widthPx: number;
  readonly signal: AbortSignal;
}

export interface ShennongDocumentPreviewPdf extends ShennongDocumentPreviewDisposable {
  readonly format: 'pdf';
  readonly pageCount: number;
  renderPage: (options: ShennongDocumentPreviewPdfRenderOptions) => Promise<ShennongDocumentPreviewPdfPage>;
}

/** HTML/CSS must already pass the parsing adapter's full safety and resource checks. */
export interface ShennongDocumentPreviewDocx extends ShennongDocumentPreviewDisposable {
  readonly format: 'docx';
  readonly html: string;
  readonly css: string;
  readonly scopeClass: string;
}

export interface ShennongDocumentPreviewSheet {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

export interface ShennongDocumentPreviewXlsx extends ShennongDocumentPreviewDisposable {
  readonly format: 'xlsx';
  readonly sheets: readonly ShennongDocumentPreviewSheet[];
}

export type ShennongDocumentPreviewResult = ShennongDocumentPreviewPdf | ShennongDocumentPreviewDocx | ShennongDocumentPreviewXlsx;
export interface ShennongDocumentPreviewRequest<TLimits> {
  readonly bytes: ArrayBuffer;
  readonly signal: AbortSignal;
  readonly limits?: Readonly<Partial<TLimits>>;
}
export interface ShennongDocumentPreviewReadOperation<T extends ShennongDocumentPreviewDisposable> extends ShennongDocumentPreviewDisposable {
  readonly result: Promise<T>;
}
export interface ShennongDocumentPreviewPdfLimits {
  maxInputBytes: number;
  maxPages: number;
  maxImagePixels: number;
  maxCanvasPixels: number;
  maxRetainedPages: number;
}
export interface ShennongDocumentPreviewDocxLimits {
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
export interface ShennongDocumentPreviewXlsxLimits {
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
export type ShennongDocumentPreviewLoader<TLimits, T extends ShennongDocumentPreviewResult> =
  (request: ShennongDocumentPreviewRequest<TLimits>) => ShennongDocumentPreviewReadOperation<T>;

export interface ShennongDocumentPreviewLoaders {
  pdf?: ShennongDocumentPreviewLoader<ShennongDocumentPreviewPdfLimits, ShennongDocumentPreviewPdf>;
  docx?: ShennongDocumentPreviewLoader<ShennongDocumentPreviewDocxLimits, ShennongDocumentPreviewDocx>;
  xlsx?: ShennongDocumentPreviewLoader<ShennongDocumentPreviewXlsxLimits, ShennongDocumentPreviewXlsx>;
}

export interface ShennongDocumentPreviewProps {
  active: boolean;
  sourceKey: string | number;
  format: ShennongDocumentFormat;
  read: (signal: AbortSignal) => Promise<Uint8Array>;
  loaders: ShennongDocumentPreviewLoaders;
  limits?: Partial<ShennongDocumentPreviewLimits>;
  title?: string;
  canDownload?: boolean;
}
