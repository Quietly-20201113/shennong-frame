import type { VueWrapper } from '@vue/test-utils';

import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ShennongExportRunContext } from '../types';

import ExportWorkflow from '../export-workflow.vue';
import { resolveExportWorkflowLayout } from '../export-workflow-layout';

vi.mock('ant-design-vue', async (importOriginal) => ({
  theme: (await importOriginal<typeof import('ant-design-vue')>()).theme,
  Alert: { props: ['message'], template: '<p role="alert">{{ message }}</p>' },
  Button: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  Checkbox: { props: ['checked', 'disabled'], template: '<label><input type="checkbox" :checked="checked" :disabled="disabled" /><slot /></label>' },
  Modal: { name: 'Modal', props: ['open', 'title', 'width'], emits: ['ok', 'cancel'], template: '<section v-if="open" role="dialog" :aria-label="title"><slot /><footer><slot name="footer" /></footer></section>' },
  Progress: { props: ['percent'], template: '<output role="progressbar">{{ percent }}%</output>' },
}));

const wrappers: VueWrapper[] = [];

function getButton(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text() === label);
  if (!button) throw new Error(`Missing button: ${label}`);
  return button;
}

describe('export workflow content layout', () => {
  afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));

  it.each([
    { fields: 0, width: 520 },
    { fields: 1, width: 520 },
    { fields: 12, width: 520 },
    { fields: 13, width: 760 },
    { fields: 24, width: 760 },
    { fields: 25, width: 1000 },
    { fields: 48, width: 1000 },
  ])('prefers the approved compact width for $fields rendered fields', ({ fields, width }) => {
    expect(resolveExportWorkflowLayout(fields).width).toBe(width);
  });

  it('limits each container capacity by the actual number of fields and never exceeds four columns', () => {
    expect(resolveExportWorkflowLayout(0).fieldColumns).toEqual({ '--sn-export-columns-two': 1, '--sn-export-columns-three': 1, '--sn-export-columns-four': 1 });
    expect(resolveExportWorkflowLayout(2).fieldColumns).toEqual({ '--sn-export-columns-two': 2, '--sn-export-columns-three': 2, '--sn-export-columns-four': 2 });
    expect(resolveExportWorkflowLayout(3).fieldColumns).toEqual({ '--sn-export-columns-two': 2, '--sn-export-columns-three': 3, '--sn-export-columns-four': 3 });
    expect(resolveExportWorkflowLayout(48).fieldColumns).toEqual({ '--sn-export-columns-two': 2, '--sn-export-columns-three': 3, '--sn-export-columns-four': 4 });
  });

  it('keeps the short progress outside the scrolling fields and optional details without changing selection', async () => {
    let context: ShennongExportRunContext | undefined;
    const fields = Array.from({ length: 25 }, (_, index) => ({
      key: `field-${index}`, label: `字段${index + 1}`, defaultSelected: index < 2, disabled: index === 2,
    }));
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields, open: true, display: { stage: true, pages: true, records: true, generatedRows: true },
        run: (current) => { context = current; return new Promise<{ blob: Blob }>(() => {}); },
      },
    });
    wrappers.push(wrapper);
    expect(wrapper.findComponent({ name: 'Modal' }).props('width')).toBe(1000);
    expect(wrapper.findAll('.sn-export-workflow__field').map((field) => field.text())).toEqual(fields.map((field) => field.label));
    const inputs = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]');
    expect(inputs.slice(0, 3).map((input) => [input.element.checked, input.element.disabled])).toEqual([[true, false], [true, false], [false, true]]);
    const scroll = wrapper.get('.sn-export-workflow__scroll');
    expect(scroll.find('fieldset').exists()).toBe(true);
    expect(scroll.attributes('tabindex')).toBeUndefined();
    await getButton(wrapper, '开始导出').trigger('click');
    context?.reportStatus?.({ stage: 'read', percent: 32, completedPages: 64, totalPages: 200, completedRecords: 32000, totalRecords: 100000, generatedRows: 48500 });
    await flushPromises();
    const summary = wrapper.get('.sn-export-workflow__summary');
    expect(summary.text()).toContain('读取并整理数据');
    expect(summary.get('[role="progressbar"]').text()).toBe('32%');
    expect(scroll.find('[role="progressbar"]').exists()).toBe(false);
    expect(scroll.get('.sn-export-workflow__details').text()).toContain('32,000 / 100,000 条');
    expect(scroll.get('.sn-export-workflow__details').text()).toContain('64 / 200 页');
    expect(scroll.get('.sn-export-workflow__details').text()).toContain('48,500 行');
    expect(scroll.attributes('tabindex')).toBe('0');
    expect(context?.fieldKeys).toEqual(['field-0', 'field-1']);
    expect(inputs.every((input) => input.element.disabled)).toBe(true);
    expect(wrapper.get('footer').find('.sn-export-workflow__scroll').exists()).toBe(false);
    await getButton(wrapper, '取消导出').trigger('click');
    expect(context?.signal.aborted).toBe(true);
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false]);
  });

  it('keeps the original failure message and retry outside the scrolling middle', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('导出暂不可用，请重试')).mockImplementation(() => new Promise<{ blob: Blob }>(() => {}));
    const wrapper = mount(ExportWorkflow, {
      props: { open: true, fields: [{ key: 'name', label: '名称' }], run },
    });
    wrappers.push(wrapper);
    await getButton(wrapper, '开始导出').trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('导出暂不可用，请重试');
    expect(wrapper.get('.sn-export-workflow__scroll').find('[role="alert"]').exists()).toBe(false);
    expect(getButton(wrapper, '重新导出').element.closest('.sn-export-workflow__scroll')).toBeNull();
    await getButton(wrapper, '重新导出').trigger('click');
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls.map(([context]) => context.fieldKeys)).toEqual([['name'], ['name']]);
  });
});
