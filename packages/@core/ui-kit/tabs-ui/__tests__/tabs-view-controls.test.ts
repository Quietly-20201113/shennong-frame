import { mount } from '@vue/test-utils';
import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import TabsView from '../src/tabs-view.vue';
import { useTabsViewScroll } from '../src/use-tabs-view-scroll';

vi.mock('../src/use-tabs-drag', () => ({
  useTabsDrag: vi.fn(),
}));

vi.mock('../src/use-tabs-view-scroll', () => ({
  useTabsViewScroll: vi.fn(),
}));

describe('TabsView scroll controls', () => {
  beforeEach(() => {
    vi.mocked(useTabsViewScroll).mockReturnValue({
      handleScrollAt: vi.fn(),
      handleWheel: vi.fn(),
      initScrollbar: vi.fn(),
      scrollbarRef: ref(null),
      scrollDirection: vi.fn(),
      scrollIsAtLeft: ref(false),
      scrollIsAtRight: ref(false),
      showScrollButton: ref(true),
    });
  });

  it('uses labelled keyboard-operable touch targets', () => {
    const wrapper = mount(TabsView, {
      global: {
        stubs: {
          ShennongScrollbar: {
            template: '<div><slot /></div>',
          },
          Tabs: true,
          TabsChrome: true,
        },
      },
    });

    expect(wrapper.classes()).toContain('sn-safe-area-padding-inline');

    const left = wrapper.get('[data-tabs-scroll="left"]');
    const right = wrapper.get('[data-tabs-scroll="right"]');

    expect(left.element.tagName).toBe('BUTTON');
    expect(right.element.tagName).toBe('BUTTON');
    expect(left.attributes('aria-label')).toBeTruthy();
    expect(right.attributes('aria-label')).toBeTruthy();
    expect(left.classes()).toContain('min-w-8');
    expect(right.classes()).toContain('min-w-8');
  });
});
