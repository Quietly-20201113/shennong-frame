import { shallowMount } from '@vue/test-utils';

import { describe, expect, it, vi } from 'vitest';

import ShennongLayout from '../src/shennong-layout.vue';

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>();
  const { ref } = await import('vue');

  return {
    ...actual,
    useMouse: () => ({ y: ref(0) }),
    useScroll: () => ({
      arrivedState: { top: true },
      directions: { bottom: false, top: false },
      isScrolling: ref(false),
      y: ref(0),
    }),
    useThrottleFn: (callback: (...args: any[]) => any) => callback,
  };
});

describe('ShennongLayout mobile contract', () => {
  it('keeps content full width and uses an overlay sidebar on mobile', async () => {
    const wrapper = shallowMount(ShennongLayout, {
      global: {
        stubs: {
          IconButton: {
            template:
              '<button data-testid="sidebar-toggle" type="button"><slot /></button>',
          },
          LayoutContent: {
            template: '<main><slot /></main>',
          },
          LayoutFooter: true,
          LayoutHeader: {
            template: '<header><slot name="toggle-button" /></header>',
          },
          LayoutSidebar: {
            template: '<aside><slot /></aside>',
          },
          LayoutTabbar: true,
          ShennongIconButton: {
            template:
              '<button data-testid="sidebar-toggle" type="button"><slot /></button>',
          },
        },
      },
      props: {
        isMobile: true,
        sidebarCollapse: true,
      },
    });

    const root = wrapper.element as HTMLElement;
    const content = root.children[1] as HTMLElement;
    const headerWrapper = content.children[0] as HTMLElement;

    expect(root.classList.contains('w-full')).toBe(true);
    expect(root.classList.contains('sn-safe-area-padding-inline')).toBe(true);
    expect(content.classList.contains('overflow-hidden')).toBe(true);
    expect(headerWrapper.style.width).toBe('100%');
    expect(headerWrapper.style.left).toBe('unset');
    expect(wrapper.find('.bg-overlay').exists()).toBe(false);

    await wrapper.get('[data-testid="sidebar-toggle"]').trigger('click');

    expect(wrapper.find('.bg-overlay').exists()).toBe(true);
  });
});
