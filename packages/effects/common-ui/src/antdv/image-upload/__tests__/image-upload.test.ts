import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ShennongImageUpload from '../image-upload.vue';

vi.mock('ant-design-vue', () => ({
  Button: {
    name: 'Button',
    emits: ['click'],
    props: ['disabled', 'loading'],
    template:
      '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Image: {
    name: 'Image',
    props: ['src'],
    template: '<img data-preview-image :src="src" />',
  },
  Popconfirm: {
    name: 'Popconfirm',
    emits: ['confirm'],
    template: '<div data-popconfirm><slot /></div>',
  },
  Popover: {
    name: 'Popover',
    props: ['title', 'trigger'],
    data: () => ({ visible: false }),
    template: '<div data-name-popover @click="visible = !visible"><slot /><div v-if="visible" data-full-name><slot name="content" /></div></div>',
  },
  Progress: {
    name: 'Progress',
    props: ['percent'],
    template: '<output>{{ percent }}</output>',
  },
  Spin: {
    name: 'Spin',
    template: '<span data-spin />',
  },
  theme: {
    useToken: () => ({ token: { value: {
      colorBgElevated: '#fff', colorBorder: '#d9d9d9', colorFillAlter: '#fafafa',
      colorPrimary: '#1677ff', colorPrimaryBg: '#e6f4ff', colorText: '#141414',
    } } }),
  },
  Upload: {
    name: 'Upload',
    emits: ['reject'],
    props: ['accept', 'beforeUpload', 'disabled', 'multiple', 'type'],
    template: '<div data-upload-trigger><slot /></div>',
  },
}));

function deferred<T>() {
  let reject!: (reason?: unknown) => void;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    reject = rejectPromise;
    resolve = resolvePromise;
  });
  return { promise, reject, resolve };
}

function createFile(name: string, size = 4) {
  return new File([new Uint8Array(size)], name, { type: 'image/png' });
}

function mountUpload(overrides: Record<string, unknown> = {}) {
  return mount(ShennongImageUpload, {
    props: {
      acceptedTypes: ['image/png', 'image/jpeg'],
      maxCount: 2,
      maxSizeMb: 8,
      modelValue: [],
      upload: vi.fn(),
      ...overrides,
    },
  });
}

async function selectFile(wrapper: ReturnType<typeof mountUpload>, file: File) {
  const trigger = wrapper.findComponent({ name: 'Upload' });
  await trigger.props('beforeUpload')(file);
  await flushPromises();
}

describe('ShennongImageUpload', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn((file: File) => `blob:${file.name}`),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
  });

  it('renders a controlled list in the supplied order', () => {
    const wrapper = mountUpload({
      modelValue: [
        { key: 'a', name: '正面.png', status: 'done', url: '/a.png' },
        { key: 'b', name: '反面.png', status: 'done', url: '/b.png' },
      ],
    });

    expect(wrapper.findAll('article').map((item) => item.text())).toEqual([
      '正面.png预览 移除',
      '反面.png预览 移除',
    ]);
  });

  it('rejects unsupported or oversized images before transport', async () => {
    const upload = vi.fn();
    const wrapper = mountUpload({ upload });

    await selectFile(
      wrapper,
      new File(['pdf'], 'document.pdf', { type: 'application/pdf' }),
    );
    expect(wrapper.get('[role="alert"]').text()).toContain('请选择以下格式');

    await selectFile(wrapper, createFile('large.png', 9 * 1024 * 1024));
    expect(wrapper.get('[role="alert"]').text()).toContain('不能超过 8 MB');
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps selection order when uploads finish out of order', async () => {
    const first = deferred<{ key: string }>();
    const second = deferred<{ key: string }>();
    const upload = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const wrapper = mountUpload({ multiple: true, upload });
    const firstFile = createFile('first.png');
    const secondFile = createFile('second.png');
    const trigger = wrapper.findComponent({ name: 'Upload' });

    await trigger.props('beforeUpload')(firstFile, [firstFile, secondFile]);
    await trigger.props('beforeUpload')(secondFile, [firstFile, secondFile]);
    await flushPromises();
    second.resolve({ key: 'second-id' });
    await flushPromises();
    first.resolve({ key: 'first-id' });
    await flushPromises();

    const lastUpdate = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as
      | Array<{ key: string; name: string }>
      | undefined;
    expect(lastUpdate?.map((item) => item.key)).toEqual([
      'first-id',
      'second-id',
    ]);
    expect(lastUpdate?.map((item) => item.name)).toEqual([
      'first.png',
      'second.png',
    ]);
  });

  it('shows an immediate uploading state without waiting for numeric progress', async () => {
    const pendingUpload = deferred<{ key: string }>();
    const wrapper = mountUpload({
      upload: vi.fn(() => pendingUpload.promise),
    });

    await selectFile(wrapper, createFile('pending.png'));

    expect(wrapper.get('[role="status"]').text()).toContain(
      '正在上传 1 张图片',
    );
    expect(wrapper.find('[data-spin]').exists()).toBe(true);
    expect(wrapper.emitted('statusChange')?.at(-1)?.[0]).toEqual({
      failedCount: 0,
      isUploading: true,
      uploadingCount: 1,
    });

    pendingUpload.resolve({ key: 'uploaded-id' });
    await flushPromises();

    expect(wrapper.get('[role="status"]').text()).toContain('图片上传成功');
    expect(wrapper.emitted('statusChange')?.at(-1)?.[0]).toEqual({
      failedCount: 0,
      isUploading: false,
      uploadingCount: 0,
    });
  });

  it('keeps a failed item retryable without changing completed items', async () => {
    const upload = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络中断'))
      .mockResolvedValueOnce({ key: 'uploaded-id' });
    const wrapper = mountUpload({
      modelValue: [{ key: 'saved', name: '已保存.png', status: 'done' }],
      upload,
    });

    await selectFile(wrapper, createFile('retry.png'));
    expect(wrapper.text()).toContain('网络中断');
    expect(wrapper.text()).toContain('重试');

    const retryButton = wrapper
      .findAll('button')
      .find((button) => button.text() === '重试');
    expect(retryButton).toBeDefined();
    await retryButton?.trigger('click');
    await flushPromises();

    const lastUpdate = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as
      | Array<{ key: string }>
      | undefined;
    expect(upload).toHaveBeenCalledTimes(2);
    expect(lastUpdate?.map((item) => item.key)).toEqual([
      'saved',
      'uploaded-id',
    ]);
  });

  it('deduplicates pending preview actions and preserves the item on failure', async () => {
    const preview = deferred<string>();
    const resolvePreview = vi.fn(() => preview.promise);
    const wrapper = mountUpload({
      modelValue: [{ key: 'saved', name: '待预览.png', status: 'done' }],
      resolvePreview,
    });
    const previewButton = wrapper
      .findAll('button')
      .find((button) => button.text() === '预览');
    expect(previewButton).toBeDefined();

    await previewButton?.trigger('click');
    await previewButton?.trigger('click');
    expect(resolvePreview).toHaveBeenCalledOnce();

    preview.reject(new Error('预览地址失效'));
    await flushPromises();
    expect(wrapper.text()).toContain('预览地址失效');
    expect(wrapper.find('article').attributes('data-status')).toBe('done');
  });

  it('emits confirmed removal and releases local object URLs on unmount', async () => {
    const upload = vi.fn().mockResolvedValue({ key: 'uploaded-id' });
    const wrapper = mountUpload({ upload });
    await selectFile(wrapper, createFile('remove.png'));

    wrapper.findComponent({ name: 'Popconfirm' }).vm.$emit('confirm');
    await flushPromises();
    expect(wrapper.emitted('remove')).toHaveLength(1);
    const lastUpdate = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as
      | unknown[]
      | undefined;
    expect(lastUpdate).toHaveLength(0);

    wrapper.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('does not emit a late upload result after unmount', async () => {
    const pendingUpload = deferred<{ key: string }>();
    const statusChange = vi.fn();
    const updateModelValue = vi.fn();
    const wrapper = mountUpload({
      onStatusChange: statusChange,
      'onUpdate:modelValue': updateModelValue,
      upload: vi.fn(() => pendingUpload.promise),
    });
    await selectFile(wrapper, createFile('closing.png'));
    const updateCount = updateModelValue.mock.calls.length;
    const stateCount = statusChange.mock.calls.length;

    wrapper.unmount();
    pendingUpload.resolve({ key: 'late-id' });
    await flushPromises();

    expect(updateModelValue).toHaveBeenCalledTimes(updateCount);
    expect(statusChange).toHaveBeenCalledTimes(stateCount);
  });

  it('uses wrapping width constraints suitable for narrow forms', () => {
    const wrapper = mountUpload();
    expect(
      wrapper.get('[data-shennong-image-upload]').attributes('style'),
    ).toContain('max-width: 100%');
    expect(
      wrapper.get('[data-upload-trigger] button').attributes('style'),
    ).toContain('min-height: 44px');
  });

  it('keeps the compact selector by default and opts into the drag selector before previews', () => {
    const compact = mountUpload();
    expect(compact.find('[data-shennong-image-upload-dropzone]').exists()).toBe(false);
    const wrapper = mountUpload({
      modelValue: [{ key: 'saved', name: '凭证.png', status: 'done' }],
      selectionMode: 'dropzone',
    });
    const root = wrapper.get('[data-shennong-image-upload]');
    expect(root.element.firstElementChild).toBe(wrapper.get('[role="group"]').element);
    expect(wrapper.findComponent({ name: 'Upload' }).props()).toMatchObject({
      accept: 'image/png,image/jpeg', disabled: false, multiple: false, type: 'drag',
    });
    expect(wrapper.get('[role="group"]').attributes('aria-label')).toBe('图片附件上传区（一次一张）');
  });

  it('reuses format, size and count validation in dropzone mode', async () => {
    const upload = vi.fn();
    const wrapper = mountUpload({ selectionMode: 'dropzone', upload });
    await selectFile(wrapper, new File(['pdf'], 'document.pdf', { type: 'application/pdf' }));
    await selectFile(wrapper, createFile('large.png', 9 * 1024 * 1024));
    expect(upload).not.toHaveBeenCalled();

    await wrapper.setProps({ modelValue: [{ key: 'a', name: 'a.png' }, { key: 'b', name: 'b.png' }] });
    expect(wrapper.findComponent({ name: 'Upload' }).props('disabled')).toBe(true);
    await selectFile(wrapper, createFile('third.png'));
    expect(wrapper.get('[role="alert"]').text()).toBe('最多上传 2 张图片');
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps full-name actions opt-in and displays the original name without writes', async () => {
    const name = '完整文件名称-长名称需要换行显示.png';
    const modelValue = [{ key: 'saved-name', name, status: 'done' }];
    expect(mountUpload({ modelValue }).find('[data-name-popover]').exists()).toBe(false);
    const upload = vi.fn();
    const wrapper = mountUpload({ modelValue, showFullName: true, upload });
    const action = wrapper.get(`button[aria-label="查看${name}完整名称"]`);
    expect(action.attributes('style')).toContain('min-height: 44px');
    expect(wrapper.getComponent({ name: 'Popover' }).props()).toMatchObject({ title: '完整文件名', trigger: 'click' });
    await action.trigger('click');
    expect(wrapper.get('[data-full-name]').text()).toBe(name);
    expect(wrapper.get('[data-full-name] span').attributes('style')).toContain('overflow-wrap: anywhere');
    expect(upload).not.toHaveBeenCalled();
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(wrapper.emitted('remove')).toBeUndefined();
    expect(modelValue).toEqual([{ key: 'saved-name', name, status: 'done' }]);
  });

  it('customizes the hint without changing unlimited size, GIF, count or single-selection rules', async () => {
    const upload = vi.fn(async (_file: File) => ({ key: 'gif-id' }));
    const selectionHint = '支持 JPG / PNG / GIF，每次选择一张，最多3张';
    const wrapper = mountUpload({ acceptedTypes: ['image/png', 'image/jpeg', 'image/gif'], maxCount: 3, maxSizeMb: Infinity, multiple: false, selectionHint, selectionMode: 'dropzone', upload });
    expect(wrapper.get('[role="group"]').text()).toContain(selectionHint);
    expect(wrapper.get('[role="group"]').text()).not.toContain('Infinity');
    expect(wrapper.getComponent({ name: 'Upload' }).props('multiple')).toBe(false);
    const file = new File(['gif'], 'image.gif', { type: 'image/gif' });
    Object.defineProperty(file, 'size', { value: 400 * 1024 * 1024 });
    await selectFile(wrapper, file);
    expect(upload).toHaveBeenCalledOnce();
    expect(upload.mock.calls[0]?.[0]).toBe(file);
    await wrapper.setProps({ modelValue: [{ key: 'a', name: 'a.gif' }, { key: 'b', name: 'b.gif' }, { key: 'c', name: 'c.gif' }] });
    await selectFile(wrapper, new File(['gif'], 'fourth.gif', { type: 'image/gif' }));
    expect(upload).toHaveBeenCalledOnce();
    expect(wrapper.get('[role="alert"]').text()).toBe('最多上传 3 张图片');
  });

  it('shows the existing format message for Ant rejected drops without uploading or bypassing disabled selection', async () => {
    const upload = vi.fn();
    const overrides = { acceptedTypes: ['.jpg', '.png'], selectionMode: 'dropzone', upload };
    const rejectedFile = new File(['image'], 'bad.gif', { type: 'image/png' });
    const wrapper = mountUpload(overrides);
    wrapper.findComponent({ name: 'Upload' }).vm.$emit('reject', [rejectedFile]);
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('请选择以下格式的图片：.jpg、.png');
    expect(upload).not.toHaveBeenCalled();

    const disabled = mountUpload({ ...overrides, disabled: true });
    disabled.findComponent({ name: 'Upload' }).vm.$emit('reject', [rejectedFile]);
    await flushPromises();
    expect(disabled.find('[role="alert"]').exists()).toBe(false);
    expect(upload).not.toHaveBeenCalled();
  });

  it('preserves the same-batch upload path and disables further drop selection while pending', async () => {
    const first = deferred<{ key: string }>();
    const second = deferred<{ key: string }>();
    const upload = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const wrapper = mountUpload({ multiple: true, selectionMode: 'dropzone', upload });
    const firstFile = createFile('first.png');
    const secondFile = createFile('second.png');
    const trigger = wrapper.findComponent({ name: 'Upload' });
    await trigger.props('beforeUpload')(firstFile, [firstFile, secondFile]);
    await trigger.props('beforeUpload')(secondFile, [firstFile, secondFile]);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(trigger.props('disabled')).toBe(true);
    expect(wrapper.get('[role="group"]').text()).toContain('图片上传中，请稍候');
    first.resolve({ key: 'first-id' });
    second.resolve({ key: 'second-id' });
    await flushPromises();
  });

  it('prevents file navigation on previews only in dropzone mode without uploading or opening preview', () => {
    const upload = vi.fn();
    const resolvePreview = vi.fn();
    const createDrop = (types: string[]) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types } });
      return event;
    };
    for (const selectionMode of ['compact', 'dropzone'] as const) {
      const wrapper = mountUpload({
        disabled: true,
        modelValue: [{ key: 'saved', name: '凭证.png', status: 'done' }],
        resolvePreview, selectionMode, upload,
      });
      const fileDrop = createDrop(['Files']);
      wrapper.get('article').element.dispatchEvent(fileDrop);
      expect(fileDrop.defaultPrevented).toBe(selectionMode === 'dropzone');
      const textDrop = createDrop(['text/plain']);
      wrapper.get('article').element.dispatchEvent(textDrop);
      expect(textDrop.defaultPrevented).toBe(false);
      expect(wrapper.find('[data-preview-image]').exists()).toBe(false);
      wrapper.unmount();
    }
    expect(upload).not.toHaveBeenCalled();
    expect(resolvePreview).not.toHaveBeenCalled();
  });

  it('keeps saved images previewable without exposing write actions in read-only mode', async () => {
    const resolvePreview = vi.fn(async () => '/preview.png');
    const wrapper = mountUpload({
      disabled: true,
      modelValue: [{ key: 'saved', name: '凭证.png', status: 'done' }],
      resolvePreview,
    });

    expect(wrapper.findComponent({ name: 'Upload' }).props('disabled')).toBe(
      true,
    );
    expect(wrapper.findComponent({ name: 'Popconfirm' }).exists()).toBe(false);
    const previewButton = wrapper
      .findAll('button')
      .find((button) => button.text() === '预览');
    await previewButton?.trigger('click');
    await flushPromises();

    expect(resolvePreview).toHaveBeenCalledOnce();
    expect(wrapper.get('[data-preview-image]').attributes('src')).toBe(
      '/preview.png',
    );
  });
});
