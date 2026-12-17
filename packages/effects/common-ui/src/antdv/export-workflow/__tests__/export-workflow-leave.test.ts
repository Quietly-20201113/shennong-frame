import type { VueWrapper } from '@vue/test-utils';

import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, KeepAlive, ref } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShennongExportRunContext } from '../types';

import ExportWorkflow from '../export-workflow.vue';

vi.mock('ant-design-vue', async (importOriginal) => ({
  theme: (await importOriginal<typeof import('ant-design-vue')>()).theme,
  Alert: { props: ['message'], template: '<p role="alert">{{ message }}</p>' },
  Button: { props: ['disabled'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
  Checkbox: { props: ['checked', 'disabled'], template: '<label><input type="checkbox" :checked="checked" :disabled="disabled" /><slot /></label>' },
  Modal: { name: 'Modal', props: ['open', 'title'], emits: ['ok', 'cancel'], template: '<section v-if="open" role="dialog" :aria-label="title"><slot /><footer><slot name="footer" /></footer></section>' },
  Progress: { props: ['percent'], template: '<output>{{ percent }}</output>' },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

const wrappers: VueWrapper[] = [];
function getButton(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button').find((item) => item.text() === label);
  if (!button) throw new Error(`Missing button: ${label}`);
  return button;
}

async function mountRouteWorkflow(confirmLeave: boolean) {
  const pending = deferred<{ blob: Blob }>();
  let context: ShennongExportRunContext | undefined;
  const open = ref(true);
  const RoutePage = defineComponent({
    setup: () => () => h(ExportWorkflow, {
      display: { confirmLeave },
      fields: [{ key: 'name', label: '名称' }],
      open: open.value,
      'onUpdate:open': (value: boolean) => { open.value = value; },
      run: (current) => { context = current; return pending.promise; },
    }),
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/export', component: RoutePage },
      { path: '/other', component: { template: '<p>其他页面</p>' } },
    ],
  });
  await router.push('/export');
  await router.isReady();
  const wrapper = mount({ render: () => h(RouterView) }, { global: { plugins: [router] } });
  wrappers.push(wrapper);
  await getButton(wrapper, '开始导出').trigger('click');
  return { getContext: () => context, pending, router, wrapper };
}

describe('ShennongExportWorkflow opt-in leave protection', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:leave') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
  });

  it('installs no leave component or native listener by default', async () => {
    const addListener = vi.spyOn(window, 'addEventListener');
    const { getContext, pending, router, wrapper } = await mountRouteWorkflow(false);
    expect(wrapper.findComponent({ name: 'ShennongExportLeaveGuard' }).exists()).toBe(false);
    expect(addListener.mock.calls.filter(([name]) => name === 'beforeunload')).toHaveLength(0);
    await router.push('/other');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/other');
    expect(getContext()?.signal.aborted).toBe(true);
    getContext()?.reportProgress(99);
    pending.resolve({ blob: new Blob(['late']) });
    await flushPromises();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('keeps the current route on cancel and aborts only after explicit leave confirmation', async () => {
    const { getContext, pending, router, wrapper } = await mountRouteWorkflow(true);
    const firstNavigation = router.push('/other');
    await flushPromises();
    expect(wrapper.get('[role="dialog"][aria-label="离开将中断导出"]').text()).toContain('导出尚未完成');
    expect(router.currentRoute.value.path).toBe('/export');
    expect(getContext()?.signal.aborted).toBe(false);
    await getButton(wrapper, '留在当前页面').trigger('click');
    await firstNavigation;
    expect(router.currentRoute.value.path).toBe('/export');
    expect(getContext()?.signal.aborted).toBe(false);

    const secondNavigation = router.push('/other');
    await flushPromises();
    await getButton(wrapper, '中断并离开').trigger('click');
    await secondNavigation;
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/other');
    expect(getContext()?.signal.aborted).toBe(true);
    getContext()?.reportStatus?.({ stage: 'finish', percent: 100 });
    pending.resolve({ blob: new Blob(['late']) });
    await flushPromises();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('attaches native protection only while opted in and running, including routerless consumers', async () => {
    const pending = deferred<{ blob: Blob }>();
    const wrapper = mount(ExportWorkflow, {
      props: { open: true, fields: [{ key: 'name', label: '名称' }], display: { confirmLeave: true }, run: () => pending.promise },
    });
    wrappers.push(wrapper);
    const idleEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(idleEvent);
    expect(idleEvent.defaultPrevented).toBe(false);
    await getButton(wrapper, '开始导出').trigger('click');
    const runningEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(runningEvent);
    expect(runningEvent.defaultPrevented).toBe(true);
    await wrapper.setProps({ display: { confirmLeave: false } });
    const disabledEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(disabledEvent);
    expect(disabledEvent.defaultPrevented).toBe(false);
    await wrapper.setProps({ display: { confirmLeave: true } });
    pending.resolve({ blob: new Blob(['ready']) });
    await flushPromises();
    const completedEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(completedEvent);
    expect(completedEvent.defaultPrevented).toBe(false);
    expect(wrapper.emitted('completed')).toHaveLength(1);
  });

  it('cleans a kept-alive deactivation and never resumes the old task on reactivation', async () => {
    const pending = deferred<{ blob: Blob }>();
    const visible = ref(true);
    let context: ShennongExportRunContext | undefined;
    const wrapper = mount(defineComponent({
      setup: () => () => h(KeepAlive, null, {
        default: () => visible.value ? h(ExportWorkflow, {
          fields: [{ key: 'name', label: '名称' }],
          open: true,
          display: { confirmLeave: true, elapsed: true, minimize: true },
          run: (current) => { context = current; return pending.promise; },
        }) : null,
      }),
    }));
    wrappers.push(wrapper);
    await getButton(wrapper, '开始导出').trigger('click');
    await getButton(wrapper, '收起并继续').trigger('click');
    expect(context?.signal.aborted).toBe(false);
    visible.value = false;
    await flushPromises();
    expect(context?.signal.aborted).toBe(true);
    const inactiveEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(inactiveEvent);
    expect(inactiveEvent.defaultPrevented).toBe(false);
    context?.reportStatus?.({ stage: 'finish', percent: 100 });
    pending.resolve({ blob: new Blob(['late']) });
    await flushPromises();
    visible.value = true;
    await flushPromises();
    expect(getButton(wrapper, '开始导出').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('文件已生成');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
