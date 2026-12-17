import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import ImageUploadDropzone from '../image-upload-dropzone.vue';

vi.mock('ant-design-vue', () => ({
  theme: {
    useToken: () => ({ token: { value: {
      colorBorder: 'rgb(70, 70, 70)', colorFillAlter: 'rgb(20, 20, 20)',
      colorPrimary: 'rgb(0, 150, 150)', colorPrimaryBg: 'rgb(0, 45, 45)',
      colorText: 'rgb(240, 240, 240)',
    } } }),
  },
  Upload: {
    name: 'Upload',
    emits: ['reject'],
    props: ['accept', 'beforeUpload', 'disabled', 'multiple', 'showUploadList', 'type'],
    template: '<div class="ant-upload-drag"><div class="ant-upload-btn" role="button" :tabindex="disabled ? -1 : 0"><slot /></div></div>',
  },
}));

function mountDropzone(overrides: Record<string, unknown> = {}) {
  return mount(ImageUploadDropzone, {
    props: {
      accept: 'image/png,image/jpeg', acceptedTypes: ['image/png', 'image/jpeg'],
      beforeUpload: vi.fn(() => false), buttonText: '选择图片', disabled: false,
      isFull: false, isUploading: false, maxCount: 2, maxSizeMb: 8, multiple: false,
      ...overrides,
    },
  });
}

function createFileEvent(type: string) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { dropEffect: 'none', types: ['Files'] } });
  return event;
}

describe('image upload opt-in dropzone', () => {
  it('passes the existing upload contract to Ant drag selection without a second transfer path', () => {
    const beforeUpload = vi.fn(() => false);
    const wrapper = mountDropzone({ beforeUpload, multiple: true });
    expect(wrapper.findComponent({ name: 'Upload' }).props()).toMatchObject({
      accept: 'image/png,image/jpeg', beforeUpload, disabled: false,
      multiple: true, showUploadList: false, type: 'drag',
    });
    expect(wrapper.get('[role="group"]').attributes('aria-label')).toBe('图片附件上传区（可多选）');
    expect(wrapper.text()).toContain('支持 PNG、JPEG，单张不超过 8 MB，最多 2 张');
    const drop = createFileEvent('drop');
    wrapper.element.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(beforeUpload).not.toHaveBeenCalled();
  });

  it('provides drag feedback and clears it after leaving or dropping', async () => {
    const wrapper = mountDropzone();
    const enter = createFileEvent('dragenter');
    wrapper.element.dispatchEvent(enter);
    await wrapper.vm.$nextTick();
    expect(enter.defaultPrevented).toBe(true);
    expect(wrapper.classes()).toContain('is-dragging');
    expect(wrapper.text()).toContain('松开即可添加图片');
    await wrapper.trigger('dragleave');
    expect(wrapper.classes()).not.toContain('is-dragging');
    wrapper.element.dispatchEvent(createFileEvent('dragenter'));
    wrapper.element.dispatchEvent(createFileEvent('drop'));
    await wrapper.vm.$nextTick();
    expect(wrapper.classes()).not.toContain('is-dragging');
  });

  it('forwards Ant rejected files for existing validation only while selection is available', async () => {
    const wrapper = mountDropzone();
    const files = [new File(['gif'], 'bad.gif', { type: 'image/gif' })];
    wrapper.findComponent({ name: 'Upload' }).vm.$emit('reject', files);
    expect(wrapper.emitted('reject')).toEqual([[files]]);
    for (const state of [{ disabled: true }, { disabled: false, isFull: true }]) {
      await wrapper.setProps(state);
      wrapper.findComponent({ name: 'Upload' }).vm.$emit('reject', files);
    }
    expect(wrapper.emitted('reject')).toHaveLength(1);
  });

  it.each([
    [{ disabled: true }, '当前不可添加图片'],
    [{ isFull: true }, '已达图片数量上限，可移除后继续添加'],
    [{ disabled: true, isUploading: true }, '图片上传中，请稍候'],
  ])('retains an unavailable selection area and prevents native opening: %j', async (overrides, prompt) => {
    const beforeUpload = vi.fn(() => false);
    const wrapper = mountDropzone({ beforeUpload, ...overrides });
    const enter = createFileEvent('dragenter');
    wrapper.element.dispatchEvent(enter);
    const drop = createFileEvent('drop');
    wrapper.element.dispatchEvent(drop);
    await wrapper.vm.$nextTick();
    expect(wrapper.findComponent({ name: 'Upload' }).props('disabled')).toBe(true);
    expect(wrapper.get('[role="group"]').attributes('aria-disabled')).toBe('true');
    expect(wrapper.get('[role="group"]').attributes('aria-busy')).toBe(String('isUploading' in overrides && overrides.isUploading));
    expect(wrapper.text()).toContain(prompt);
    expect(wrapper.classes()).not.toContain('is-dragging');
    expect(drop.defaultPrevented).toBe(true);
    expect(beforeUpload).not.toHaveBeenCalled();
  });

  it('adds Space as the equivalent click for the single Ant keyboard target', async () => {
    const wrapper = mountDropzone();
    const trigger = wrapper.get('[role="button"]');
    const click = vi.fn();
    trigger.element.addEventListener('click', click);
    const space = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: ' ' });
    trigger.element.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(click).toHaveBeenCalledOnce();
    await wrapper.setProps({ disabled: true });
    trigger.element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: ' ' }));
    expect(click).toHaveBeenCalledOnce();
    expect(wrapper.findAll('[role="button"]')).toHaveLength(1);
    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('derives new selection surfaces and foreground from the active theme tokens', () => {
    const wrapper = mountDropzone();
    expect(wrapper.attributes('style')).toContain('--sn-upload-text: rgb(240, 240, 240)');
    expect(wrapper.attributes('style')).toContain('--sn-upload-background: rgb(20, 20, 20)');
  });

  it('uses explicit hint text without changing selection and retains the original hint when omitted', () => {
    const wrapper = mountDropzone({ maxSizeMb: Infinity, selectionHint: '支持 JPG / PNG / GIF，每次选择一张，最多3张' });
    expect(wrapper.text()).toContain('支持 JPG / PNG / GIF，每次选择一张，最多3张');
    expect(wrapper.text()).not.toContain('Infinity');
    expect(wrapper.getComponent({ name: 'Upload' }).props()).toMatchObject({ multiple: false, disabled: false, type: 'drag' });
    expect(mountDropzone().text()).toContain('支持 PNG、JPEG，单张不超过 8 MB，最多 2 张');
  });
});
