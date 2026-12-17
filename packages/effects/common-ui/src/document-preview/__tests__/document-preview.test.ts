import type { ShennongDocumentPreviewDocx, ShennongDocumentPreviewDocxLimits, ShennongDocumentPreviewPdf, ShennongDocumentPreviewPdfPage, ShennongDocumentPreviewProps, ShennongDocumentPreviewReadOperation, ShennongDocumentPreviewRequest, ShennongDocumentPreviewResult } from '../types';

import { defineComponent, h, KeepAlive, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

import DocumentPreview from '../document-preview.vue';

vi.mock('ant-design-vue', async () => ({
  theme: (await vi.importActual<typeof import('ant-design-vue')>('ant-design-vue')).theme,
  Alert: { props: ['message'], template: '<p role="alert">{{ message }}</p>' },
  Button: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  Empty: { props: ['description'], template: '<p data-empty>{{ description }}</p>' },
  Spin: { template: '<span data-spin />' },
  Select: { props: ['options', 'value'], emits: ['update:value'], template: '<select :value="value" @change="$emit(\'update:value\', Number($event.target.value))"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select>' },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
}
function operation<T extends ShennongDocumentPreviewResult>(result: Promise<T>): ShennongDocumentPreviewReadOperation<T> {
  return { result, dispose: vi.fn(async () => {}) };
}
function docx(text = '正文'): ShennongDocumentPreviewDocx {
  return { format: 'docx', html: `<p>${text}</p>`, css: '.safe p{color:black}', scopeClass: 'safe', dispose: vi.fn(async () => {}) };
}
function frame(): ShennongDocumentPreviewPdfPage {
  return { widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(4), dispose: vi.fn(async () => {}) };
}
function props(overrides: Partial<ShennongDocumentPreviewProps> = {}): ShennongDocumentPreviewProps {
  return { active: true, sourceKey: 'A', format: 'docx', read: vi.fn(async () => new Uint8Array([1, 2, 3])), loaders: { docx: vi.fn(() => operation(Promise.resolve(docx()))) }, ...overrides };
}
const mounted: ReturnType<typeof mount>[] = [];
function show(overrides: Partial<ShennongDocumentPreviewProps> = {}) {
  const wrapper = mount(DocumentPreview, { props: props(overrides) });
  mounted.push(wrapper);
  return wrapper;
}
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ putImageData: vi.fn() }) as never);
  vi.stubGlobal('ImageData', class { constructor(public pixels: Uint8ClampedArray, public width: number, public height: number) {} });
});
afterEach(() => { mounted.splice(0).forEach((wrapper) => wrapper.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('ShennongDocumentPreview', () => {
  it('has no second fullscreen owner; DOCX uses fixed CSP and an empty sandbox', async () => {
    const wrapper = show({ canDownload: true });
    await flushPromises();
    const iframe = wrapper.get('iframe');
    expect(iframe.attributes('sandbox')).toBe('');
    expect(iframe.attributes('allow')).toBeUndefined();
    expect(iframe.attributes('srcdoc')).toContain('<article class="safe">');
    expect(iframe.attributes('srcdoc')).toContain("default-src 'none'");
    expect(wrapper.text()).not.toMatch(/全屏|虚拟|渲染|API|缓存/);
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('download')).toHaveLength(1);
  });

  it('rejects bytes before copying or calling a parser and never displays raw error text', async () => {
    const reader = vi.fn(() => operation(Promise.resolve(docx())));
    const wrapper = show({ limits: { maxBytes: 2 }, loaders: { docx: reader } });
    await flushPromises();
    expect(reader).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toBe('文件暂时无法查看，请重试或下载原文件');
    expect(wrapper.find('iframe').exists()).toBe(false);
    expect(wrapper.find('[data-empty]').exists()).toBe(false);
    expect(wrapper.find('[data-spin]').exists()).toBe(false);
  });

  it('loading-time close immediately disposes the operation and aborts its signal', async () => {
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const task = operation(pending.promise);
    const reader = vi.fn((_request: ShennongDocumentPreviewRequest<ShennongDocumentPreviewDocxLimits>) => task);
    const wrapper = show({ loaders: { docx: reader } });
    await flushPromises();
    expect(wrapper.find('[data-spin]').exists()).toBe(true);
    await wrapper.setProps({ active: false });
    await flushPromises();
    expect(task.dispose).toHaveBeenCalledOnce();
    expect(reader.mock.calls[0]?.[0]?.signal.aborted).toBe(true);
    const late = docx('旧任务');
    pending.resolve(late);
    await flushPromises();
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(wrapper.find('iframe').exists()).toBe(false);
    expect(wrapper.emitted('ready')).toBeUndefined();
  });

  it('an old late document is released without changing B or disposing B', async () => {
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const first = operation(pending.promise);
    const current = docx('新任务');
    const second = operation(Promise.resolve(current));
    const reader = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const wrapper = show({ loaders: { docx: reader } });
    await flushPromises();
    await wrapper.setProps({ sourceKey: 'B' });
    await flushPromises();
    const late = docx('旧任务');
    pending.resolve(late);
    await flushPromises();
    expect(wrapper.get('iframe').attributes('srcdoc')).toContain('新任务');
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(current.dispose).not.toHaveBeenCalled();
    expect(first.dispose).toHaveBeenCalledOnce();
  });

  it('late failure after replacement is not an error in B', async () => {
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const reader = vi.fn().mockReturnValueOnce(operation(pending.promise)).mockReturnValueOnce(operation(Promise.resolve(docx('B'))));
    const wrapper = show({ loaders: { docx: reader } });
    await flushPromises();
    await wrapper.setProps({ sourceKey: 'B' });
    await flushPromises();
    pending.reject(new TypeError('private engine failure'));
    await flushPromises();
    expect(wrapper.emitted('error')).toBeUndefined();
    expect(wrapper.get('iframe').attributes('srcdoc')).toContain('B');
  });

  it('a late download never enters a parser after close', async () => {
    const pending = deferred<Uint8Array>();
    const reader = vi.fn(() => operation(Promise.resolve(docx())));
    const wrapper = show({ read: () => pending.promise, loaders: { docx: reader } });
    await flushPromises();
    await wrapper.setProps({ active: false });
    pending.resolve(new Uint8Array([1]));
    await flushPromises();
    expect(reader).not.toHaveBeenCalled();
  });

  it('failure disposes the operation; retry replaces error with loading and then content', async () => {
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const failed = operation(Promise.reject(new TypeError('secret internal detail')));
    const reader = vi.fn().mockReturnValueOnce(failed).mockReturnValueOnce(operation(pending.promise));
    const wrapper = show({ loaders: { docx: reader } });
    await flushPromises();
    expect(failed.dispose).toHaveBeenCalledOnce();
    expect(wrapper.text()).not.toContain('secret');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('[data-spin]').exists()).toBe(true);
    pending.resolve(docx());
    await flushPromises();
    expect(wrapper.find('iframe').exists()).toBe(true);
  });

  it('captures a private ArrayBuffer snapshot before a reader can mutate the downloaded view', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const reader = vi.fn((_request: ShennongDocumentPreviewRequest<ShennongDocumentPreviewDocxLimits>) => operation(Promise.resolve(docx())));
    show({ read: async () => bytes, loaders: { docx: reader } });
    await flushPromises();
    const request = reader.mock.calls[0]?.[0];
    expect(request?.bytes).toBeInstanceOf(ArrayBuffer);
    bytes[0] = 9;
    expect(Array.from(new Uint8Array(request!.bytes))).toEqual([1, 2, 3]);
    expect(request?.limits).toEqual({ maxInputBytes: 10_485_760, maxPages: 100 });
  });

  it('PDF starts with an actual rendered frame and releases it before replacing a page', async () => {
    const first = frame();
    const second = frame();
    const renderPage = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const document: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 2, renderPage, dispose: vi.fn(async () => {}) };
    const wrapper = show({ format: 'pdf', loaders: { pdf: () => operation(Promise.resolve(document)) } });
    await flushPromises();
    expect(wrapper.get('canvas').attributes('width')).toBe('1');
    expect(renderPage.mock.calls[0]?.[0]).toMatchObject({ pageNumber: 1 });
    await wrapper.get('button[aria-label="下一页"]').trigger('click');
    await flushPromises();
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(renderPage.mock.calls[1]?.[0]).toMatchObject({ pageNumber: 2 });
    await wrapper.setProps({ active: false });
    await flushPromises();
    expect(second.dispose).toHaveBeenCalledOnce();
    expect(document.dispose).toHaveBeenCalledOnce();
  });

  it('a later PDF page failure invalidates the whole document instead of keeping partial success', async () => {
    const rendered = frame();
    const document: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 2, renderPage: vi.fn().mockResolvedValueOnce(rendered).mockRejectedValueOnce(new Error('later page missing image')), dispose: vi.fn(async () => {}) };
    const task = operation(Promise.resolve(document));
    const wrapper = show({ format: 'pdf', loaders: { pdf: () => task } });
    await flushPromises();
    await wrapper.get('button[aria-label="下一页"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('canvas').exists()).toBe(false);
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(document.dispose).toHaveBeenCalledOnce();
    expect(task.dispose).toHaveBeenCalledOnce();
    expect(rendered.dispose).toHaveBeenCalledOnce();
  });

  it('rejects an over-budget PDF frame without displaying it', async () => {
    const rendered = { ...frame(), widthPx: 2, heightPx: 2, rgba: new Uint8ClampedArray(16) };
    const document: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: async () => rendered, dispose: vi.fn(async () => {}) };
    const wrapper = show({ format: 'pdf', limits: { maxCanvasPixels: 3 }, loaders: { pdf: () => operation(Promise.resolve(document)) } });
    await flushPromises();
    expect(wrapper.find('canvas').exists()).toBe(false);
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(rendered.dispose).toHaveBeenCalledOnce();
  });

  it('does not announce PDF ready when the canvas cannot display the frame', async () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const rendered = frame();
    const document: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: async () => rendered, dispose: vi.fn(async () => {}) };
    const wrapper = show({ format: 'pdf', loaders: { pdf: () => operation(Promise.resolve(document)) } });
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.emitted('ready')).toBeUndefined();
    expect(rendered.dispose).toHaveBeenCalledOnce();
    expect(document.dispose).toHaveBeenCalledOnce();
  });

  it('awaits disposal and starts only the latest replacement after rapid source changes', async () => {
    const closed = deferred<void>();
    const first = operation(Promise.resolve(docx('A')));
    first.dispose = vi.fn(() => closed.promise);
    const reader = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(operation(Promise.resolve(docx('C'))));
    const wrapper = show({ loaders: { docx: reader } });
    await flushPromises();
    await wrapper.setProps({ sourceKey: 'B' });
    await flushPromises();
    await wrapper.setProps({ sourceKey: 'C' });
    await flushPromises();
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(reader).toHaveBeenCalledTimes(1);
    closed.resolve();
    await flushPromises();
    expect(reader).toHaveBeenCalledTimes(2);
    expect(wrapper.get('iframe').attributes('srcdoc')).toContain('C');
  });

  it('a late PDF frame is released without replacing the new document', async () => {
    const pending = deferred<ShennongDocumentPreviewPdfPage>();
    const old: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: () => pending.promise, dispose: vi.fn(async () => {}) };
    const current: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: async () => frame(), dispose: vi.fn(async () => {}) };
    const reader = vi.fn().mockReturnValueOnce(operation(Promise.resolve(old))).mockReturnValueOnce(operation(Promise.resolve(current)));
    const wrapper = show({ format: 'pdf', loaders: { pdf: reader } });
    await flushPromises();
    await wrapper.setProps({ sourceKey: 'B' });
    await flushPromises();
    const late = frame();
    pending.resolve(late);
    await flushPromises();
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(current.dispose).not.toHaveBeenCalled();
    expect(wrapper.get('canvas').attributes('width')).toBe('1');
    expect(wrapper.emitted('error')).toBeUndefined();
    expect(wrapper.emitted('ready')).toHaveLength(1);
  });

  it('readonly XLSX text paginates all rows/columns without mounting more than 3000 cells or links', async () => {
    const rows = Array.from({ length: 1000 }, (_, row) => Array.from({ length: 100 }, (_, column) => row === 0 && column === 0 ? '<a href="https://external.test">原文字</a>' : `${row + 1}:${column + 1}`));
    const wrapper = show({ format: 'xlsx', loaders: { xlsx: () => operation(Promise.resolve({ format: 'xlsx', sheets: [{ name: '第一页', rows }, { name: '第二页', rows: [['0001', 'TRUE', '0']] }], dispose: vi.fn(async () => {}) })) } });
    await flushPromises();
    expect(wrapper.findAll('td,th').length).toBeLessThanOrEqual(3000);
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.get('td').text()).toContain('<a href=');
    await wrapper.get('[aria-label="下一行页"]').trigger('click');
    await wrapper.get('[aria-label="下一列页"]').trigger('click');
    expect(wrapper.get('td').text()).toBe('51:51');
    await wrapper.get('select').setValue('1');
    expect(wrapper.get('td').text()).toBe('0001');
    expect(wrapper.text()).toContain('仅显示单元格内容，不保留原表格格式；完整样式请下载查看。');
  });

  it('keepAlive deactivation disposes an in-flight operation and activation creates a new session', async () => {
    const visible = ref(true);
    const pending = deferred<ShennongDocumentPreviewDocx>();
    const task = operation(pending.promise);
    const reader = vi.fn().mockReturnValueOnce(task).mockReturnValueOnce(operation(Promise.resolve(docx('重开'))));
    const settings = props({ loaders: { docx: reader } });
    const wrapper = mount(defineComponent({ setup: () => () => h(KeepAlive, null, { default: () => visible.value ? h(DocumentPreview, settings) : null }) }));
    mounted.push(wrapper);
    await flushPromises();
    visible.value = false;
    await flushPromises();
    expect(task.dispose).toHaveBeenCalledOnce();
    visible.value = true;
    await flushPromises();
    expect(wrapper.get('iframe').attributes('srcdoc')).toContain('重开');
    pending.resolve(docx('旧'));
    await flushPromises();
    expect(wrapper.get('iframe').attributes('srcdoc')).not.toContain('旧');
  });
});
