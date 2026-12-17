import type { ShennongDocumentPreviewDocx, ShennongDocumentPreviewPdf, ShennongDocumentPreviewPdfPage, ShennongDocumentPreviewProps, ShennongDocumentPreviewReadOperation } from '../types';
import { defineComponent, h, reactive } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { useDocumentPreview } from '../use-document-preview';

function document(text = '正文'): ShennongDocumentPreviewDocx {
  return { format: 'docx', html: text, css: '', scopeClass: 'safe', dispose: vi.fn(async () => {}) };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
}
const wrappers: ReturnType<typeof mount>[] = [];
function harness(reader: NonNullable<ShennongDocumentPreviewProps['loaders']['docx']>, overrides: Partial<ShennongDocumentPreviewProps> = {}) {
  const settings = reactive<ShennongDocumentPreviewProps>({ active: true, sourceKey: 'A', format: 'docx', read: async () => new Uint8Array([1]), loaders: { docx: reader }, ...overrides });
  const error = vi.fn(), ready = vi.fn();
  let preview!: ReturnType<typeof useDocumentPreview>;
  const wrapper = mount(defineComponent({ setup() { preview = useDocumentPreview(settings, error, ready); return () => h('div', preview.status.value); } }));
  wrappers.push(wrapper);
  return { settings, preview, error, ready };
}
afterEach(async () => { wrappers.splice(0).forEach((wrapper) => wrapper.unmount()); await flushPromises(); });

describe('cleanup failures belong to their originating preview session', () => {
  for (const mode of ['synchronous', 'asynchronous']) {
    it(`${mode} cleanup failure prevents the replacement reader from starting`, async () => {
      const failure = new TypeError('cleanup could not release resources');
      const first: ShennongDocumentPreviewReadOperation<ShennongDocumentPreviewDocx> = { result: Promise.resolve(document('A')), dispose: vi.fn(() => { if (mode === 'synchronous') throw failure; return Promise.reject(failure); }) };
      const reader = vi.fn().mockReturnValueOnce(first).mockReturnValue({ result: Promise.resolve(document('B')), dispose: async () => {} });
      const view = harness(reader);
      await flushPromises();
      expect(view.ready).toHaveBeenCalledOnce();
      view.settings.sourceKey = 'B';
      await flushPromises();
      expect(reader).toHaveBeenCalledTimes(1);
      expect(view.preview.status.value).toBe('error');
      expect(view.preview.result.value).toBeUndefined();
      expect(view.error).toHaveBeenCalledExactlyOnceWith(failure);
      expect(view.preview.cleanupFailures.value).toEqual([{ revision: 1, cause: failure }]);
      await view.preview.open();
      expect(reader).toHaveBeenCalledTimes(1);
      expect(view.preview.status.value).toBe('error');
    });
  }
  it('late A handle cleanup rejection does not emit an error into ready B', async () => {
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const first = { result: pending.promise, dispose: vi.fn(async () => {}) };
    const current = document('B');
    const reader = vi.fn().mockReturnValueOnce(first).mockReturnValue({ result: Promise.resolve(current), dispose: async () => {} });
    const view = harness(reader);
    await flushPromises();
    view.settings.sourceKey = 'B';
    await flushPromises();
    expect(view.preview.result.value).toBe(current);
    const failure = new Error('late A disposal failed');
    const late = { ...document('A'), dispose: vi.fn(async () => { throw failure; }) };
    pending.resolve(late);
    await flushPromises();
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(view.error).not.toHaveBeenCalled();
    expect(view.preview.status.value).toBe('ready');
    expect(view.preview.result.value).toBe(current);
    expect(current.dispose).not.toHaveBeenCalled();
    expect(view.preview.cleanupFailures.value).toEqual([{ revision: 1, cause: failure }]);
  });
  it('explicit dispose retains rejection and idempotent failed resource ownership', async () => {
    const failure = new Error('dispose rejection must remain observable');
    const task = { result: Promise.resolve(document()), dispose: vi.fn(async () => { throw failure; }) };
    const view = harness(() => task);
    await flushPromises();
    await expect(view.preview.dispose()).rejects.toBe(failure);
    await expect(view.preview.dispose()).rejects.toBe(failure);
    expect(task.dispose).toHaveBeenCalledOnce();
    expect(view.preview.result.value).toBeUndefined();
  });

  it('late PDF frame cleanup rejection stays with A, without clearing the current B frame', async () => {
    const pending = deferred<ShennongDocumentPreviewPdfPage>();
    const makeFrame = (): ShennongDocumentPreviewPdfPage => ({ widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(4), dispose: vi.fn(async () => {}) });
    const first: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: vi.fn(() => pending.promise), dispose: vi.fn(async () => {}) };
    const currentFrame = makeFrame();
    const current: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: async () => currentFrame, dispose: vi.fn(async () => {}) };
    const reader = vi.fn().mockReturnValueOnce({ result: Promise.resolve(first), dispose: async () => {} }).mockReturnValueOnce({ result: Promise.resolve(current), dispose: async () => {} });
    const view = harness(() => ({ result: Promise.resolve(document()), dispose: async () => {} }), { format: 'pdf', loaders: { pdf: reader } });
    await flushPromises();
    expect(first.renderPage).toHaveBeenCalledOnce();
    view.settings.sourceKey = 'B';
    await flushPromises();
    expect(view.preview.page.value).toBe(currentFrame);
    const failure = new Error('late A PDF frame cleanup failed');
    const late = { ...makeFrame(), dispose: vi.fn(async () => { throw failure; }) };
    pending.resolve(late);
    await flushPromises();
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(view.error).not.toHaveBeenCalled();
    expect(view.preview.status.value).toBe('ready');
    expect(view.preview.page.value).toBe(currentFrame);
    expect(current.dispose).not.toHaveBeenCalled();
    expect(currentFrame.dispose).not.toHaveBeenCalled();
    expect(view.preview.cleanupFailures.value).toEqual([{ revision: 1, cause: failure }]);
  });
});

