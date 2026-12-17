import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/build/pdf.mjs';
import type { PreviewContext } from '../operation';
import type { PdfPageFrame, PdfPreviewHandle, PdfPreviewLimits } from '../types';
import { createPreviewAbortError } from '../operation';

async function settleCancelledRender(render: RenderTask) {
  try {
    await render.promise;
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'RenderingCancelledException') throw error;
  }
}

export function createPdfPageRenderer(document: PDFDocumentProxy, limits: PdfPreviewLimits, context: PreviewContext, workerFailure: Promise<never>) {
  let revision = 0;
  let pending: RenderTask | undefined;
  const frames = new Set<PdfPageFrame>();
  context.own(async () => {
    revision++;
    const rendering = pending;
    rendering?.cancel();
    pending = undefined;
    if (rendering) await settleCancelledRender(rendering);
  });

  return async (request: Parameters<PdfPreviewHandle['renderPage']>[0]): Promise<PdfPageFrame> => {
    context.assertActive();
    if (request.signal.aborted) throw createPreviewAbortError();
    if (!Number.isSafeInteger(request.pageNumber) || request.pageNumber < 1 || request.pageNumber > document.numPages || !Number.isSafeInteger(request.widthPx) || request.widthPx <= 0) throw new RangeError('Invalid PDF page request');
    const current = ++revision;
    pending?.cancel();
    const assertCurrent = () => {
      context.assertActive();
      if (request.signal.aborted || current !== revision) throw createPreviewAbortError();
    };
    let render: RenderTask | undefined;
    let releaseCanvas: (() => Promise<void>) | undefined;
    const cancel = () => render?.cancel();
    request.signal.addEventListener('abort', cancel, { once: true });
    try {
      const page = await Promise.race([document.getPage(request.pageNumber), workerFailure]);
      assertCurrent();
      const original = page.getViewport({ scale: 1 });
      const scale = request.widthPx / original.width;
      const viewport = page.getViewport({ scale });
      const widthPx = Math.ceil(viewport.width);
      const heightPx = Math.ceil(viewport.height);
      const pixels = widthPx * heightPx;
      if (!Number.isSafeInteger(pixels) || pixels <= 0 || pixels > limits.maxCanvasPixels) throw new RangeError('PDF canvas budget exceeded');
      const canvas = globalThis.document.createElement('canvas');
      releaseCanvas = context.own(async () => {
        try {
          if (render) await settleCancelledRender(render);
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          canvas.remove();
        }
      });
      canvas.width = widthPx;
      canvas.height = heightPx;
      const drawing = canvas.getContext('2d', { willReadFrequently: true });
      if (!drawing) throw new Error('PDF canvas is unavailable');
      render = page.render({ canvas, canvasContext: drawing, viewport, annotationMode: 0 });
      pending = render;
      const releaseRender = context.own(async () => {
        render?.cancel();
        if (render) await settleCancelledRender(render);
      });
      try {
        await Promise.race([render.promise, workerFailure]);
        assertCurrent();
        let rgba = drawing.getImageData(0, 0, widthPx, heightPx).data;
        while (frames.size >= limits.maxRetainedPages) {
          const oldest = frames.values().next().value;
          if (oldest) await oldest.dispose();
        }
        assertCurrent();
        const dispose = context.own(() => {
          rgba.fill(0);
          rgba = new Uint8ClampedArray(0);
          frames.delete(frame);
        });
        const frame: PdfPageFrame = { widthPx, heightPx, get rgba() { return rgba; }, dispose };
        frames.add(frame);
        return frame;
      } finally {
        if (pending === render) pending = undefined;
        await releaseRender();
      }
    } catch (error) {
      if (request.signal.aborted || current !== revision || context.signal.aborted) throw createPreviewAbortError();
      // A genuine failure on a later page invalidates the entire document, not just that page.
      await context.dispose();
      throw error;
    } finally {
      request.signal.removeEventListener('abort', cancel);
      await releaseCanvas?.();
    }
  };
}
