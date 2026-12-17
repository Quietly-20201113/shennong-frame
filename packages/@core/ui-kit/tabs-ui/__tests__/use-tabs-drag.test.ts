import { flushPromises, mount } from '@vue/test-utils';
import { computed, defineComponent, h, nextTick, reactive, ref } from 'vue';

import { useIsMobile, useSortable } from '@shennong-core/composables';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTabsDrag } from '../src/use-tabs-drag';

vi.mock('@shennong-core/composables', () => ({
  useIsMobile: vi.fn(),
  useSortable: vi.fn(),
}));

type SortableInstance = Awaited<
  ReturnType<ReturnType<typeof useSortable>['initializeSortable']>
>;

describe('useTabsDrag', () => {
  const mobileState = ref(false);
  const isMobile = computed(() => mobileState.value);
  const destroy = vi.fn();
  const sortableInstance = { destroy } as unknown as SortableInstance;
  const initializeSortable = vi.fn(async () => sortableInstance);
  const emit = vi.fn();

  function mountHarness(
    initialProps: {
      draggable?: boolean;
      styleType?: 'brisk' | 'card' | 'chrome' | 'plain';
    } = {},
  ) {
    const props = reactive({
      contentClass: 'test-tabs-content',
      draggable: true,
      styleType: 'chrome' as const,
      ...initialProps,
    });

    const Harness = defineComponent({
      setup() {
        useTabsDrag(props, emit);
        return () => h('div', { class: props.contentClass });
      },
    });

    return {
      props,
      wrapper: mount(Harness, { attachTo: document.body }),
    };
  }

  async function settle() {
    await nextTick();
    await flushPromises();
    await nextTick();
  }

  beforeEach(() => {
    mobileState.value = false;
    destroy.mockReset();
    emit.mockReset();
    initializeSortable.mockReset();
    initializeSortable.mockImplementation(async () => sortableInstance);
    vi.mocked(useIsMobile).mockReturnValue({ isMobile });
    vi.mocked(useSortable).mockReturnValue({ initializeSortable });
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('creates one Sortable instance on desktop', async () => {
    const { wrapper } = mountHarness();

    await settle();

    expect(useSortable).toHaveBeenCalledTimes(1);
    expect(initializeSortable).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('destroys on mobile and recreates exactly once when returning to desktop', async () => {
    const { wrapper } = mountHarness();

    await settle();
    mobileState.value = true;
    await settle();

    expect(destroy).toHaveBeenCalledTimes(1);

    mobileState.value = false;
    await settle();

    expect(initializeSortable).toHaveBeenCalledTimes(2);

    wrapper.unmount();
    expect(destroy).toHaveBeenCalledTimes(2);
  });

  it('destroys when dragging is disabled and recreates when enabled', async () => {
    const { props, wrapper } = mountHarness();

    await settle();
    props.draggable = false;
    await settle();

    expect(destroy).toHaveBeenCalledTimes(1);

    props.draggable = true;
    await settle();

    expect(initializeSortable).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });

  it('destroys a stale async instance after the viewport changes', async () => {
    let resolveInstance: ((instance: SortableInstance) => void) | undefined;
    const staleDestroy = vi.fn();

    initializeSortable.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInstance = resolve;
        }),
    );

    const { wrapper } = mountHarness();

    await nextTick();
    mobileState.value = true;
    await nextTick();

    resolveInstance?.({ destroy: staleDestroy } as unknown as SortableInstance);
    await settle();

    expect(staleDestroy).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('reinitializes once when the style changes', async () => {
    const { props, wrapper } = mountHarness();

    await settle();
    props.styleType = 'plain';
    await settle();

    expect(destroy).toHaveBeenCalledTimes(1);
    expect(initializeSortable).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });
});
