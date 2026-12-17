import type { VueWrapper } from '@vue/test-utils';

import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShennongExportRunContext, ShennongExportWorkflowProps } from '../types';

import ExportWorkflow from '../export-workflow.vue';

vi.mock('ant-design-vue', async (importOriginal) => ({
  theme: (await importOriginal<typeof import('ant-design-vue')>()).theme,
  Alert: { props: ['message'], template: '<p role="alert">{{ message }}</p>' },
  Button: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  Checkbox: { props: ['checked', 'disabled'], template: '<label><input type="checkbox" :checked="checked" :disabled="disabled" /><slot /></label>' },
  Modal: { name: 'Modal', props: ['open', 'title'], emits: ['ok', 'cancel'], template: '<section v-if="open" role="dialog" :aria-label="title"><slot /><footer><slot name="footer" /></footer></section>' },
  Progress: { props: ['percent'], template: '<output role="progressbar" :aria-valuenow="percent">{{ percent }}%</output>' },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

const wrappers: VueWrapper[] = [];
function mountWorkflow(props: Partial<ShennongExportWorkflowProps> = {}) {
  const wrapper = mount(ExportWorkflow, {
    props: {
      fields: [{ key: 'name', label: '名称' }],
      open: true,
      run: async () => ({ blob: new Blob(['ok']) }),
      ...props,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}

function getButton(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text() === label);
  if (!button) throw new Error(`Missing button: ${label}`);
  return button;
}

describe('ShennongExportWorkflow optional status', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:export-status') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('preserves legacy runners and hides optional details unless enabled', async () => {
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({ run: (current) => { context = current; return pending.promise; } });
    await getButton(wrapper, '开始导出').trigger('click');
    expect(context?.fieldKeys).toEqual(['name']);
    expect(context?.signal.aborted).toBe(false);
    context?.reportStatus?.({ stage: 'read', completedRecords: 200, completedPages: 2, generatedRows: 300 });
    context?.reportProgress(25);
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('25');
    expect(wrapper.find('dl').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('读取并整理数据');
    expect(wrapper.text()).not.toContain('已用时');
    expect(wrapper.text()).not.toContain('收起并继续');
    pending.resolve({ blob: new Blob(['legacy']) });
    await flushPromises();
    expect(wrapper.emitted('completed')).toHaveLength(1);
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(wrapper.text()).toContain('文件已生成，已发起下载');
  });

  it('shows only reported metrics and never invents an unknown total or percentage', async () => {
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({
      display: { stage: true, records: true, pages: true, generatedRows: true },
      run: (current) => { context = current; return pending.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    context?.reportStatus?.({ stage: 'read', completedRecords: 500 });
    await flushPromises();
    expect(wrapper.text()).toContain('读取并整理数据');
    expect(wrapper.get('dl').text()).toBe('已读取记录500 条');
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    context?.reportStatus?.({ completedRecords: 32000, totalRecords: 100000, completedPages: 64, totalPages: 200, generatedRows: 48500, percent: 32 });
    await flushPromises();
    expect(wrapper.get('dl').text()).toContain('32,000 / 100,000 条');
    expect(wrapper.get('dl').text()).toContain('64 / 200 页');
    expect(wrapper.get('dl').text()).toContain('48,500 行');
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('32');
    context?.reportStatus?.({ totalRecords: undefined, completedPages: undefined, percent: undefined });
    await flushPromises();
    expect(wrapper.get('dl').text()).toContain('32,000 条');
    expect(wrapper.get('dl').text()).not.toContain('100,000');
    expect(wrapper.get('dl').text()).not.toContain('已完成页数');
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
  });

  it('ignores invalid values, clamps explicit percentages, and keeps 100% distinct from completion', async () => {
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({
      display: { records: true, stage: true },
      run: (current) => { context = current; return pending.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    context?.reportStatus?.({ completedRecords: 10, stage: 'finish', percent: 20 });
    context?.reportStatus?.({ completedRecords: -1, totalRecords: 1.5, percent: Number.NaN });
    context?.reportProgress(Number.POSITIVE_INFINITY);
    await flushPromises();
    expect(wrapper.get('dl').text()).toBe('已读取记录10 条');
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('20');
    context?.reportProgress(-5);
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0');
    context?.reportProgress(150);
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('100');
    expect(wrapper.text()).toContain('完成文件整理');
    expect(wrapper.text()).not.toContain('文件已生成');
    expect(wrapper.emitted('completed')).toBeUndefined();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('clears a previous stage percentage while preserving same-stage reports', async () => {
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({
      display: { stage: true, records: true },
      run: (current) => { context = current; return pending.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    context?.reportStatus?.({ stage: 'read', percent: 32, completedRecords: 32000 });
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('32');
    context?.reportStatus?.({ stage: 'read', completedRecords: 32500 });
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('32');
    context?.reportStatus?.({ stage: 'write' });
    await flushPromises();
    expect(wrapper.text()).toContain('生成导出文件');
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    context?.reportStatus?.({ stage: 'write', percent: 5 });
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('5');
    context?.reportStatus?.({ stage: 'finish', percent: Number.NaN });
    await flushPromises();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.emitted('completed')).toBeUndefined();
  });

  it('keeps the last consistent counter pair when a report conflicts with its total', async () => {
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({
      display: { records: true, pages: true, generatedRows: true },
      run: (current) => { context = current; return pending.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    context?.reportStatus?.({ completedRecords: 32, totalRecords: 10, completedPages: 3, totalPages: 1, generatedRows: 40 });
    await flushPromises();
    expect(wrapper.get('dl').text()).toBe('已生成行数40 行');
    context?.reportStatus?.({ completedRecords: 32, totalRecords: 100, completedPages: 3, totalPages: 10 });
    context?.reportStatus?.({ totalRecords: 10, completedPages: 11, generatedRows: 45 });
    await flushPromises();
    expect(wrapper.get('dl').text()).toContain('32 / 100 条');
    expect(wrapper.get('dl').text()).toContain('3 / 10 页');
    expect(wrapper.get('dl').text()).toContain('45 行');
    expect(wrapper.get('dl').text()).not.toContain('32 / 10 条');
    expect(wrapper.get('dl').text()).not.toContain('11 / 10 页');
    context?.reportStatus?.({ completedRecords: 120, totalRecords: 200, completedPages: 11, totalPages: 20 });
    await flushPromises();
    expect(wrapper.get('dl').text()).toContain('120 / 200 条');
    expect(wrapper.get('dl').text()).toContain('11 / 20 页');
  });

  it('minimizes in normal component flow without closing or aborting and stops its optional timer', async () => {
    vi.useFakeTimers();
    const pending = deferred<{ blob: Blob }>();
    let context: ShennongExportRunContext | undefined;
    const wrapper = mountWorkflow({
      display: { elapsed: true, minimize: true },
      run: (current) => { context = current; return pending.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    await vi.advanceTimersByTimeAsync(42000);
    expect(wrapper.text()).toContain('已用时 00:42');
    await getButton(wrapper, '收起并继续').trigger('click');
    expect(wrapper.props('open')).toBe(true);
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(context?.signal.aborted).toBe(false);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper.get('.sn-export-workflow__strip').attributes('aria-busy')).toBe('true');
    await getButton(wrapper, '展开查看').trigger('click');
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    pending.resolve({ blob: new Blob(['ready']) });
    await flushPromises();
    expect(wrapper.text()).toContain('已用时 00:42');
    expect(vi.getTimerCount()).toBe(0);
    context?.reportStatus?.({ completedRecords: 999, percent: 1 });
    await flushPromises();
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('100');
  });

  it('invalidates an external close and ignores old reports, failures and finally during a new run', async () => {
    const first = deferred<{ blob: Blob }>();
    const second = deferred<{ blob: Blob }>();
    const contexts: ShennongExportRunContext[] = [];
    const wrapper = mountWorkflow({
      display: { stage: true, records: true },
      run: (context) => { contexts.push(context); return contexts.length === 1 ? first.promise : second.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    await wrapper.setProps({ open: false });
    expect(contexts[0]?.signal.aborted).toBe(true);
    await wrapper.setProps({ open: true });
    await getButton(wrapper, '开始导出').trigger('click');
    contexts[1]?.reportStatus?.({ stage: 'read', completedRecords: 25, percent: 25 });
    contexts[0]?.reportStatus?.({ stage: 'finish', completedRecords: 999, percent: 99 });
    contexts[0]?.reportProgress(98);
    first.reject(new Error('late failure'));
    await flushPromises();
    expect(wrapper.get('dl').text()).toBe('已读取记录25 条');
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('25');
    expect(wrapper.get<HTMLInputElement>('input').element.disabled).toBe(true);
    expect(wrapper.emitted('failed')).toBeUndefined();
    expect(wrapper.emitted('completed')).toBeUndefined();
    second.resolve({ blob: new Blob(['current']) });
    await flushPromises();
    expect(wrapper.emitted('completed')).toHaveLength(1);
    expect(wrapper.get<HTMLInputElement>('input').element.disabled).toBe(false);
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
  });

  it('keeps failure explicit and resets status only on an intentional retry', async () => {
    const first = deferred<{ blob: Blob }>();
    const second = deferred<{ blob: Blob }>();
    const contexts: ShennongExportRunContext[] = [];
    const wrapper = mountWorkflow({
      display: { records: true },
      run: (context) => { contexts.push(context); return contexts.length === 1 ? first.promise : second.promise; },
    });
    await getButton(wrapper, '开始导出').trigger('click');
    contexts[0]?.reportStatus?.({ completedRecords: 50 });
    first.reject(new Error('文件生成失败'));
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('文件生成失败');
    expect(contexts).toHaveLength(1);
    await getButton(wrapper, '重新导出').trigger('click');
    expect(contexts).toHaveLength(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('dl').exists()).toBe(false);
    expect(contexts[1]?.fieldKeys).toEqual(['name']);
    second.resolve({ blob: new Blob(['retried']) });
    await flushPromises();
    expect(wrapper.emitted('failed')).toHaveLength(1);
    expect(wrapper.emitted('completed')).toHaveLength(1);
  });
});
