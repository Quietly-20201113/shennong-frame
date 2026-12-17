declare module 'pdfjs-dist/build/pdf.mjs' {
  export { getDocument, PDFWorker, version } from 'pdfjs-dist';
  export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
}

declare module 'virtual:shennong-document-preview-assets' {
  export const assets: {
    version: string;
    manifestSha256: string;
    workerUrl: string;
    cMapUrl: string;
    standardFontDataUrl: string;
    wasmUrl: string;
    iccUrl: string;
    files: readonly { readonly path: string; readonly bytes: number; readonly sha256: string }[];
  };
}
