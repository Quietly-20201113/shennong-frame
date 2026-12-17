import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPdfPreviewOperation } from '../index';

const mocks = vi.hoisted(() => ({
  destroy: vi.fn(), terminate: vi.fn(), getDocument: vi.fn(),
  getPage: vi.fn(), render: vi.fn(), getOperatorList: vi.fn(),
}));
vi.mock('pdfjs-dist/build/pdf.mjs', () => ({ version: '6.4.299', PDFWorker: { create: vi.fn(() => ({ destroy: mocks.destroy })) }, getDocument: mocks.getDocument }));
vi.mock('virtual:shennong-document-preview-assets', () => ({ assets: {
  version: '6.4.299', manifestSha256: 'a'.repeat(64), workerUrl: '/controlled/worker.mjs',
  cMapUrl: '/controlled/cmaps/', standardFontDataUrl: '/controlled/standard_fonts/', wasmUrl: '/controlled/wasm/', iccUrl: '/controlled/iccs/', files: [],
} }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function initialize() {
  vi.stubGlobal('Worker', class extends EventTarget { terminate = mocks.terminate; });
  mocks.getOperatorList.mockResolvedValue({});
  mocks.getPage.mockResolvedValue({ getOperatorList: mocks.getOperatorList, getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 100 * scale }), render: mocks.render });
  mocks.getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 1, getPage: mocks.getPage }), destroy: mocks.destroy });
  return { bytes: new TextEncoder().encode('%PDF-fixture').buffer, signal: new AbortController().signal };
}
describe('PDF owned reader options and pending rendering', () => {
  it('passes explicit eval/XFA/image strictness and owns a native module worker', async () => {
    const operation = createPdfPreviewOperation(initialize());
    const handle = await operation.result;
    expect(mocks.getDocument.mock.calls[0]?.[0]).toMatchObject({ isEvalSupported: false, enableXfa: false, stopAtErrors: true, maxImageSize: 4000000, useWorkerFetch: false, isOffscreenCanvasSupported: false });
    expect(mocks.getOperatorList).toHaveBeenCalledWith({ annotationMode: 0 });
    await handle.dispose();
    expect(mocks.terminate).toHaveBeenCalledTimes(1);
  });
  it('waits for cancelled render settlement before declaring canvas release complete', async () => {
    const request = initialize();
    const operation = createPdfPreviewOperation(request);
    const handle = await operation.result;
    let rejectRender!: (error: Error) => void;
    const pending = new Promise<void>((_resolve, reject) => { rejectRender = reject; });
    const cancel = vi.fn();
    mocks.render.mockReturnValue({ promise: pending, cancel });
    vi.stubGlobal('CanvasRenderingContext2D', class { getImageData = vi.fn(); });
    const canvases: HTMLCanvasElement[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      canvases.push(this);
      return new CanvasRenderingContext2D();
    });
    const rendering = handle.renderPage({ pageNumber: 1, widthPx: 100, signal: new AbortController().signal });
    const rejected = expect(rendering).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(mocks.render).toHaveBeenCalledTimes(1));
    const canvas = canvases[0];
    let disposed = false;
    const disposal = handle.dispose().then(() => { disposed = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(cancel).toHaveBeenCalled();
    expect(disposed).toBe(false);
    expect(canvas?.width).toBe(100);
    const cancellation = new Error('cancelled');
    cancellation.name = 'RenderingCancelledException';
    rejectRender(cancellation);
    await Promise.all([disposal, rejected]);
    expect(canvas?.width).toBe(0);
    expect(canvas?.height).toBe(0);
  });
});
