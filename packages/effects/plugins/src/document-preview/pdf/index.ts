import type { PdfPreviewHandle, PdfPreviewLimits, PreviewRequest } from '../types';
import { MAX_PREVIEW_INPUT_BYTES, resolvePreviewLimits, snapshotPreviewBytes } from '../budget';
import { createPreviewOperation } from '../operation';
import { createPdfPageRenderer } from './render-page';
import { createPdfBinaryDataFactory } from './binary-assets';

export type { PdfPageFrame, PdfPreviewHandle, PdfPreviewLimits, PreviewDisposable, PreviewReadOperation, PreviewReader, PreviewRequest } from '../types';

const WORKER_TIMEOUT_MS = 15000;
const DEFAULT_LIMITS: PdfPreviewLimits = { maxInputBytes: MAX_PREVIEW_INPUT_BYTES, maxPages: 100, maxImagePixels: 4000000, maxCanvasPixels: 4000000, maxRetainedPages: 2 };

export function createPdfPreviewOperation(request: PreviewRequest<PdfPreviewLimits>) {
  const limits = resolvePreviewLimits(DEFAULT_LIMITS, request.limits);
  const snapshot = snapshotPreviewBytes(request.bytes, limits.maxInputBytes);
  if (new TextDecoder().decode(new Uint8Array(snapshot, 0, Math.min(snapshot.byteLength, 5))) !== '%PDF-') throw new TypeError('Input is not a PDF document');
  return createPreviewOperation<PdfPreviewHandle>(request.signal, async (context) => {
    const [engine, { assets }] = await Promise.all([import('pdfjs-dist/build/pdf.mjs'), import('virtual:shennong-document-preview-assets')]);
    context.assertActive();
    if (engine.version !== '6.4.299' || assets.version !== engine.version || !/^[a-f0-9]{64}$/.test(assets.manifestSha256)) throw new Error('PDF engine and assets disagree');
    const workerUrl = new URL(assets.workerUrl, globalThis.location.href);
    if (workerUrl.origin !== globalThis.location.origin || !/^https?:$/.test(workerUrl.protocol)) throw new Error('PDF worker must be project-owned');
    const nativeWorker = new Worker(workerUrl, { type: 'module', name: 'shennong-document-preview' });
    context.own(() => nativeWorker.terminate());
    let rejectWorker!: (reason: unknown) => void;
    const workerFailure = new Promise<never>((_resolve, reject) => { rejectWorker = reject; });
    const onWorkerError = () => rejectWorker(new Error('PDF worker failed'));
    nativeWorker.addEventListener('error', onWorkerError);
    const onMessageError = () => rejectWorker(new Error('PDF worker message failed'));
    nativeWorker.addEventListener('messageerror', onMessageError);
    context.own(() => { nativeWorker.removeEventListener('error', onWorkerError); nativeWorker.removeEventListener('messageerror', onMessageError); });
    const pdfWorker = engine.PDFWorker.create({ port: nativeWorker });
    context.own(() => pdfWorker.destroy());
    // 6.4.299 no longer consumes this legacy option; keep the explicit policy for consumers.
    // The viewer never creates PDF scripting, and the true-worker gate also forbids JS eval via CSP.
    const options: Parameters<typeof engine.getDocument>[0] & { isEvalSupported: false } = {
      data: new Uint8Array(snapshot), worker: pdfWorker,
      cMapUrl: assets.cMapUrl, cMapPacked: true,
      standardFontDataUrl: assets.standardFontDataUrl,
      wasmUrl: assets.wasmUrl, iccUrl: assets.iccUrl,
      BinaryDataFactory: createPdfBinaryDataFactory(assets, context, rejectWorker),
      maxImageSize: limits.maxImagePixels, stopAtErrors: true,
      isEvalSupported: false, enableXfa: false,
      disableFontFace: true, useSystemFonts: false,
      useWorkerFetch: false, withCredentials: false,
      disableAutoFetch: true, disableStream: true, disableRange: true,
      isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
    };
    const loading = engine.getDocument(options);
    context.own(() => loading.destroy());
    const timer = setTimeout(() => rejectWorker(new Error('PDF worker initialization timed out')), WORKER_TIMEOUT_MS);
    const releaseTimer = context.own(() => clearTimeout(timer));
    const abortRead = () => rejectWorker(new DOMException('Document reading cancelled', 'AbortError'));
    context.signal.addEventListener('abort', abortRead, { once: true });
    context.own(() => context.signal.removeEventListener('abort', abortRead));
    const document = await Promise.race([loading.promise, workerFailure]);
    context.assertActive();
    if (!Number.isSafeInteger(document.numPages) || document.numPages < 1 || document.numPages > limits.maxPages) throw new RangeError('PDF page budget exceeded');
    // Prove actual worker parsing and first-page resource decoding before reporting a ready handle.
    const page = await Promise.race([document.getPage(1), workerFailure]);
    await Promise.race([page.getOperatorList({ annotationMode: 0 }), workerFailure]);
    await releaseTimer();
    context.assertActive();
    return { format: 'pdf', pageCount: document.numPages, renderPage: createPdfPageRenderer(document, limits, context, workerFailure), dispose: context.dispose };
  });
}
