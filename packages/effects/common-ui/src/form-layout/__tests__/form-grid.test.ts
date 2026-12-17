import { mount } from '@vue/test-utils';
import { defineComponent, KeepAlive, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import FormGrid from '../form-grid.vue';
import FormGridItem from '../form-grid-item.vue';
import { DEFAULT_FORM_GRID, resolveFormGridColumns, resolveFormGridSpan } from '../layout';

let deliverWidth: ((width: number) => void) | undefined;
const disconnect = vi.fn();
class TestResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    deliverWidth = (width) => callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  disconnect = disconnect;
  observe() {}
  unobserve() {}
}
afterEach(() => { vi.unstubAllGlobals(); disconnect.mockClear(); deliverWidth = undefined; });

describe('Form container layout', () => {
  it('reflows at actual field-width boundaries and caps columns', () => {
    for (const [width, columns] of [[0, 1], [374, 1], [655, 1], [656, 2], [657, 2], [2000, 2]] as const) {
      expect(resolveFormGridColumns(width, DEFAULT_FORM_GRID)).toBe(columns);
    }
    const four = { ...DEFAULT_FORM_GRID, maxColumns: 4 };
    expect(resolveFormGridColumns(1327, four)).toBe(3);
    expect(resolveFormGridColumns(1328, four)).toBe(4);
  });
  it('clamps spans to avoid implicit columns in a narrow container', () => {
    expect(resolveFormGridSpan(2, 1)).toBe(1);
    expect(resolveFormGridSpan('full', 4)).toBe(4);
    expect(resolveFormGridSpan(2, 4)).toBe(2);
  });
  it.each([{ minFieldWidth: 0 }, { maxColumns: 1.5 }, { columnGap: -1 }, { rowGap: Infinity }])('rejects invalid public configuration %j', (invalid) => {
    expect(() => resolveFormGridColumns(400, { ...DEFAULT_FORM_GRID, ...invalid })).toThrow(RangeError);
  });
  it('preserves mounted input and clamps item span during resize; releases observer', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    const Consumer = defineComponent({ components: { FormGrid, FormGridItem }, setup: () => ({ draft: ref('unchanged') }),
      template: '<FormGrid :max-columns="4"><FormGridItem :span="2" row-start><input v-model="draft" /></FormGridItem><FormGridItem span="full"><button>Save</button></FormGridItem></FormGrid>' });
    const wrapper = mount(Consumer);
    await nextTick();
    const input = wrapper.get('input').element;
    if (!deliverWidth) throw new Error('Form ResizeObserver was not installed');
    deliverWidth(1440); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('4');
    await wrapper.get('input').setValue('draft retained');
    deliverWidth(374); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('1');
    expect(wrapper.get('.sn-form-grid-item').attributes('style')).toContain('1 / span 1');
    expect(wrapper.get('input').element).toBe(input);
    expect((input as HTMLInputElement).value).toBe('draft retained');
    const beforeUnmount = disconnect.mock.calls.length;
    wrapper.unmount();
    expect(disconnect.mock.calls.length).toBeGreaterThan(beforeUnmount);
  });
});

describe('Form container resize update modes', () => {
  const observerInstances: FrameResizeObserver[] = [];
  const unmountConsumers: (() => void)[] = [];
  class FrameResizeObserver {
    target?: Element;
    constructor(private readonly callback: ResizeObserverCallback) { observerInstances.push(this); }
    observe = vi.fn((target: Element) => { this.target = target; });
    unobserve = vi.fn((target: Element) => { if (this.target === target) this.target = undefined; });
    disconnect = vi.fn(() => { this.target = undefined; });
    deliver(width: number, target = this.target) {
      if (!target) throw new Error('No Form container is being observed');
      this.callback([{ target, contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
    }
  }

  afterEach(() => {
    for (const unmount of unmountConsumers) unmount();
    unmountConsumers.length = 0;
    observerInstances.length = 0;
    vi.restoreAllMocks();
  });

  function createFrameClock() {
    const pending = new Map<number, FrameRequestCallback>();
    let frameId = 0;
    const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameId += 1; pending.set(frameId, callback); return frameId;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => { pending.delete(id); });
    return {
      pending, request, cancel,
      callback() {
        const callback = pending.values().next().value;
        if (!callback || pending.size !== 1) throw new Error('Expected exactly one pending Form frame');
        return callback;
      },
      flush() {
        const callbacks = [...pending.values()]; pending.clear();
        for (const callback of callbacks) callback(0);
      },
    };
  }

  function mountConsumer(mode: 'frame' | 'sync' | undefined, cached = false, rowStart = false) {
    vi.stubGlobal('ResizeObserver', FrameResizeObserver);
    const selectedMode = ref(mode), isOpen = ref(true), draft = ref('unchanged');
    const grid = '<FormGrid v-if="isOpen" :resize-update-mode="selectedMode" :max-columns="3"><FormGridItem :span="2" :row-start="rowStart"><input v-model="draft" /></FormGridItem></FormGrid>';
    const Consumer = defineComponent({ components: { FormGrid, FormGridItem, KeepAlive },
      setup: () => ({ selectedMode, isOpen, draft, rowStart }), template: cached ? `<KeepAlive>${grid}</KeepAlive>` : grid });
    const wrapper = mount(Consumer);
    unmountConsumers.push(() => { if (wrapper.exists()) wrapper.unmount(); });
    return { wrapper, selectedMode, isOpen };
  }

  function latestObserver() {
    const observer = observerInstances.at(-1);
    if (!observer) throw new Error('Form ResizeObserver was not installed');
    return observer;
  }

  it.each([undefined, 'sync'] as const)('keeps the existing immediate behavior for mode %s', async (mode) => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer(mode); await nextTick();
    latestObserver().deliver(1348); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
    expect(clock.request).not.toHaveBeenCalled();
    expect(clock.pending.size).toBe(0);
  });

  it('defers frame-mode layout writes and coalesces the latest width without replacing fields', async () => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer('frame', false, true); await nextTick();
    const observer = latestObserver(), input = wrapper.get('input').element;
    await wrapper.get('input').setValue('draft retained');
    observer.deliver(1348); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('1');
    observer.deliver(656); await nextTick();
    expect(clock.request).toHaveBeenCalledTimes(1);
    expect(clock.pending.size).toBe(1);
    clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
    observer.deliver(374); clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('1');
    expect(wrapper.get('.sn-form-grid-item').attributes('style')).toContain('1 / span 1');
    expect(wrapper.get('input').element).toBe(input);
    expect((input as HTMLInputElement).value).toBe('draft retained');
  });

  it('keeps the default non-row-start span and input identity during frame-mode resize', async () => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer('frame'); await nextTick();
    const observer = latestObserver(), input = wrapper.get('input').element;
    await wrapper.get('input').setValue('default draft retained');
    observer.deliver(1348); clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
    expect(wrapper.get('.sn-form-grid-item').attributes('style')).toBe('grid-column: span 2;');
    observer.deliver(374); clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('1');
    expect(wrapper.get('.sn-form-grid-item').attributes('style')).toBe('grid-column: span 1;');
    expect(wrapper.get('input').element).toBe(input);
    expect((input as HTMLInputElement).value).toBe('default draft retained');
  });

  it('cancels a pending width when the latest notification returns to the committed width', async () => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer('frame'); await nextTick();
    const observer = latestObserver(); observer.deliver(1348); clock.flush(); await nextTick();
    observer.deliver(656); const lateFrame = clock.callback(); observer.deliver(1348);
    expect(clock.pending.size).toBe(0);
    expect(clock.cancel).toHaveBeenCalledTimes(1);
    lateFrame(0); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
    observer.deliver(1348); await nextTick();
    expect(clock.request).toHaveBeenCalledTimes(2);
    expect(clock.pending.size).toBe(0);
  });

  it('cancels pending work on unmount and rejects late frame and observer callbacks', async () => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer('frame'); await nextTick();
    const observer = latestObserver(), target = wrapper.get('.sn-form-grid').element;
    observer.deliver(1348); const lateFrame = clock.callback(); wrapper.unmount();
    expect(clock.cancel).toHaveBeenCalledTimes(1);
    expect(clock.pending.size).toBe(0);
    expect(observer.disconnect).toHaveBeenCalled();
    lateFrame(0); observer.deliver(656, target); await nextTick();
    expect(clock.pending.size).toBe(0);
    expect(target.getAttribute('data-form-columns')).toBe('1');
  });

  it('pauses cached forms and resumes observation while an old frame cannot clear a new frame', async () => {
    const clock = createFrameClock(); const { wrapper, isOpen } = mountConsumer('frame', true); await nextTick();
    const observer = latestObserver(), target = wrapper.get('.sn-form-grid').element, input = wrapper.get('input').element;
    await wrapper.get('input').setValue('cached draft');
    observer.deliver(1348); const lateFrame = clock.callback();
    isOpen.value = false; await nextTick();
    expect(clock.pending.size).toBe(0);
    expect(observer.unobserve).toHaveBeenCalledWith(target);
    observer.deliver(656, target); expect(clock.pending.size).toBe(0);
    const observeCount = observer.observe.mock.calls.length;
    isOpen.value = true; await nextTick();
    expect(observer.observe.mock.calls.length).toBeGreaterThan(observeCount);
    observer.deliver(656, target); expect(clock.pending.size).toBe(1);
    lateFrame(0); expect(clock.pending.size).toBe(1);
    clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
    expect(wrapper.get('input').element).toBe(input);
    expect((input as HTMLInputElement).value).toBe('cached draft');
  });

  it('ignores notifications for another element without losing the current container update', async () => {
    const clock = createFrameClock(); const { wrapper } = mountConsumer('frame'); await nextTick();
    const observer = latestObserver(); observer.deliver(1348, document.createElement('div'));
    expect(clock.pending.size).toBe(0);
    observer.deliver(656); expect(clock.pending.size).toBe(1);
    clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
  });

  it('clears pending frame work when switching modes and preserves subsequent updates', async () => {
    const clock = createFrameClock(); const { wrapper, selectedMode } = mountConsumer('frame'); await nextTick();
    const observer = latestObserver(); observer.deliver(1348); const lateFrame = clock.callback();
    selectedMode.value = 'sync'; await nextTick();
    expect(clock.pending.size).toBe(0);
    observer.deliver(656); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
    lateFrame(0); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
    selectedMode.value = 'frame'; await nextTick(); observer.deliver(1348);
    expect(clock.pending.size).toBe(1);
    clock.flush(); await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
  });

  it('keeps default consumers immediate when another instance opts into frame updates', async () => {
    const clock = createFrameClock(); const immediate = mountConsumer(undefined); await nextTick();
    const immediateObserver = latestObserver(); const framed = mountConsumer('frame'); await nextTick();
    const frameObserver = latestObserver(); immediateObserver.deliver(1348); frameObserver.deliver(656); await nextTick();
    expect(immediate.wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
    expect(framed.wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('1');
    expect(clock.pending.size).toBe(1);
    clock.flush(); await nextTick();
    expect(immediate.wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('3');
    expect(framed.wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe('2');
  });
});
