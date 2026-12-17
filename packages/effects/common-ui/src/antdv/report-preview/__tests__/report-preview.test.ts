import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ReportPreview from '../report-preview.vue';

vi.mock('ant-design-vue', () => ({
  Alert: {
    name: 'Alert',
    props: ['message'],
    template: '<p role="alert">{{ message }}</p>',
  },
  Button: {
    name: 'Button',
    emits: ['click'],
    props: ['disabled', 'loading'],
    template:
      '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Spin: { name: 'Spin', template: '<div><slot /></div>' },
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

describe('ShennongReportPreview', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:report'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('renders isolated report HTML with an accessible title', () => {
    const wrapper = mount(ReportPreview, {
      props: { html: '<h1>报表</h1>', previewTitle: '接苗单预览' },
    });

    expect(wrapper.get('iframe').attributes('srcdoc')).toBe('<h1>报表</h1>');
    expect(wrapper.get('iframe').attributes('title')).toBe('接苗单预览');
  });

  it('prints through an isolated window', async () => {
    const print = vi.fn();
    const addEventListener = vi.fn((_name, listener: () => void) => listener());
    const reportWindow = {
      addEventListener,
      document: { close: vi.fn(), write: vi.fn() },
      opener: window,
      print,
    };
    vi.spyOn(window, 'open').mockReturnValue(reportWindow as never);
    const wrapper = mount(ReportPreview, {
      props: { html: '<h1>报表</h1>', previewTitle: '业务报表' },
    });

    await wrapper.get('button').trigger('click');

    expect(reportWindow.document.write).toHaveBeenCalledWith('<h1>报表</h1>');
    expect(reportWindow.opener).toBeNull();
    expect(print).toHaveBeenCalledOnce();
    expect(wrapper.emitted('printed')).toHaveLength(1);
  });

  it('shows a retryable message when the browser blocks printing', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const wrapper = mount(ReportPreview, {
      props: { html: '<h1>报表</h1>', previewTitle: '业务报表' },
    });

    await wrapper.get('button').trigger('click');

    expect(wrapper.get('[role="alert"]').text()).toContain('允许弹出窗口');
    expect(wrapper.emitted('error')).toHaveLength(1);
  });

  it('downloads once while a request is pending and uses the returned filename', async () => {
    const pending = deferred<{ blob: Blob; fileName: string }>();
    const download = vi.fn(() => pending.promise);
    const wrapper = mount(ReportPreview, {
      props: {
        download,
        html: '<h1>报表</h1>',
        previewTitle: '业务报表',
      },
    });
    const buttons = wrapper.findAll('button');

    await buttons[1]?.trigger('click');
    await buttons[1]?.trigger('click');
    expect(download).toHaveBeenCalledOnce();
    pending.resolve({ blob: new Blob(['pdf']), fileName: '接苗单.pdf' });
    await flushPromises();

    expect(wrapper.emitted('downloaded')?.[0]?.[0]).toBe('接苗单.pdf');
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report');
  });

  it('allows download retry and clears the error when report content changes', async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error('下载服务暂不可用'))
      .mockResolvedValueOnce(new Blob(['pdf']));
    const wrapper = mount(ReportPreview, {
      props: {
        download,
        html: '<h1>旧报表</h1>',
        previewTitle: '业务报表',
      },
    });

    await wrapper.findAll('button')[1]?.trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('下载服务暂不可用');

    await wrapper.findAll('button')[1]?.trigger('click');
    await flushPromises();
    expect(download).toHaveBeenCalledTimes(2);

    await wrapper.setProps({ html: '<h1>新报表</h1>' });
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });
});
