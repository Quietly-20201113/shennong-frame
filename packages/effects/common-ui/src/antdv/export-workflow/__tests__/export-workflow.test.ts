import { Checkbox } from 'ant-design-vue';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShennongExportRunContext } from '../types';

import ExportWorkflow from '../export-workflow.vue';

vi.mock('ant-design-vue', async (importOriginal) => ({
  theme: (await importOriginal<typeof import('ant-design-vue')>()).theme,
  Checkbox: (await importOriginal<typeof import('ant-design-vue')>()).Checkbox,
  Alert: {
    name: 'Alert',
    props: ['message'],
    template: '<p role="alert">{{ message }}</p>',
  },
  Button: {
    name: 'Button',
    emits: ['click'],
    template: '<button @click="$emit(\'click\')"><slot /></button>',
  },
  Modal: {
    name: 'Modal',
    emits: ['cancel', 'ok'],
    props: ['open'],
    template: '<section v-if="open"><slot /></section>',
  },
  Progress: {
    name: 'Progress',
    props: ['percent'],
    template: '<output>{{ percent }}</output>',
  },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe('ShennongExportWorkflow', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:export'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('uses themed field controls while preserving defaults, disabled fields and selected keys', async () => {
    const run = vi.fn(async () => ({ blob: new Blob(['xlsx']) }));
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields: [
          { defaultSelected: true, key: 'name', label: '名称' },
          { key: 'amount', label: '金额' },
          {
            defaultSelected: true,
            disabled: true,
            key: 'private',
            label: '受限字段',
          },
        ],
        open: true,
        run,
      },
    });

    expect(wrapper.findAllComponents(Checkbox)).toHaveLength(3);
    expect(
      wrapper.findAll('.ant-checkbox-wrapper').map((field) => field.text()),
    ).toEqual(['名称', '金额', '受限字段']);
    const controls = wrapper.findAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(controls.map((control) => control.element.checked)).toEqual([
      true,
      false,
      false,
    ]);
    expect(controls[2]!.element.disabled).toBe(true);
    await controls[1]!.setValue(true);
    await controls[0]!.setValue(false);
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('ok');
    await flushPromises();

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ fieldKeys: ['amount'] }),
    );
    wrapper.unmount();
  });

  it('locks every themed field while exporting and restores defaults after reopening', async () => {
    const pending = deferred<{ blob: Blob }>();
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields: [
          { key: 'name', label: '名称' },
          { key: 'amount', label: '金额' },
        ],
        open: true,
        run: () => pending.promise,
      },
    });
    const controls = wrapper.findAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    await controls[1]!.setValue(false);
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('ok');
    await flushPromises();

    expect(wrapper.findAllComponents(Checkbox)).toHaveLength(2);
    expect(
      wrapper
        .findAllComponents(Checkbox)
        .every((control) => control.props('disabled')),
    ).toBe(true);
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('cancel');
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true });
    pending.resolve({ blob: new Blob(['late']) });
    await flushPromises();

    expect(
      wrapper
        .findAll<HTMLInputElement>('input[type="checkbox"]')
        .map((control) => control.element.checked),
    ).toEqual([true, true]);
    expect(
      wrapper
        .findAllComponents(Checkbox)
        .every((control) => !control.props('disabled')),
    ).toBe(true);
    expect(wrapper.emitted('completed')).toBeUndefined();
    wrapper.unmount();
  });

  it('uses selected fields and reports progress before download', async () => {
    const run = vi.fn(async ({ fieldKeys, reportProgress }) => {
      reportProgress(45);
      expect(fieldKeys).toEqual(['name']);
      return { blob: new Blob(['xlsx']), fileName: '业务数据.xlsx' };
    });
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields: [
          { defaultSelected: true, key: 'name', label: '名称' },
          { key: 'amount', label: '金额' },
        ],
        open: true,
        run,
      },
    });

    wrapper.findComponent({ name: 'Modal' }).vm.$emit('ok');
    await flushPromises();

    expect(run).toHaveBeenCalledOnce();
    expect(wrapper.emitted('completed')).toHaveLength(1);
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export');
  });

  it('aborts a running export when closed and ignores late completion', async () => {
    const pending = deferred<{ blob: Blob }>();
    let signal: AbortSignal | undefined;
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields: [{ key: 'name', label: '名称' }],
        open: true,
        run: ({ signal: currentSignal }: ShennongExportRunContext) => {
          signal = currentSignal;
          return pending.promise;
        },
      },
    });
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('ok');
    await flushPromises();
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('cancel');
    pending.resolve({ blob: new Blob(['late']) });
    await flushPromises();

    expect(signal?.aborted).toBe(true);
    expect(wrapper.emitted('completed')).toBeUndefined();
    expect(wrapper.emitted('update:open')?.at(-1)?.[0]).toBe(false);
  });

  it('keeps a failed export retryable', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('导出服务暂不可用'))
      .mockResolvedValueOnce({ blob: new Blob(['ok']) });
    const wrapper = mount(ExportWorkflow, {
      props: {
        fields: [{ key: 'name', label: '名称' }],
        open: true,
        run,
      },
    });
    wrapper.findComponent({ name: 'Modal' }).vm.$emit('ok');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('导出服务暂不可用');

    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(run).toHaveBeenCalledTimes(2);
    expect(wrapper.emitted('completed')).toHaveLength(1);
  });
});
