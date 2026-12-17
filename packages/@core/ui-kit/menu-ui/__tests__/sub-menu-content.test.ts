import { mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import SubMenuContent from '../src/components/sub-menu-content.vue';
import { useMenuContext } from '../src/hooks';

vi.mock('../src/hooks', () => ({
  useMenuContext: vi.fn(),
}));

describe('SubMenuContent keyboard contract', () => {
  beforeEach(() => {
    vi.mocked(useMenuContext).mockReturnValue({
      openedMenus: [],
      props: {
        collapse: false,
        collapseShowTitle: false,
        mode: 'vertical',
      },
    } as any);
  });

  it('exposes menuitem semantics and activates from Enter or Space', async () => {
    const wrapper = mount(SubMenuContent, {
      global: {
        stubs: {
          ShennongIcon: true,
        },
      },
      props: {
        isTopLevelMenuSubmenu: true,
        path: '/archive',
      },
      slots: {
        title: '电子档案',
      },
    });

    const trigger = wrapper.get('[role="menuitem"]');

    expect(trigger.attributes('tabindex')).toBe('0');
    expect(trigger.attributes('aria-expanded')).toBe('false');

    await trigger.trigger('keydown', { key: 'Enter' });
    await trigger.trigger('keydown', { key: ' ' });

    expect(wrapper.emitted('activate')).toHaveLength(2);
  });
});
