import { mount } from '@vue/test-utils';

import { describe, expect, it } from 'vitest';

import TabsChrome from '../src/components/tabs-chrome/tabs.vue';
import Tabs from '../src/components/tabs/tabs.vue';

const tabs = [
  {
    fullPath: '/home',
    key: 'home',
    meta: {
      affixTab: true,
      tabClosable: true,
      title: '首页',
    },
    name: 'Home',
    path: '/home',
  },
  {
    fullPath: '/orders',
    key: 'orders',
    meta: {
      tabClosable: true,
      title: '订单',
    },
    name: 'Orders',
    path: '/orders',
  },
] as any;

const global = {
  stubs: {
    ShennongContextMenu: {
      template: '<div><slot /></div>',
    },
    ShennongIcon: true,
  },
};

describe.each([
  ['plain', Tabs],
  ['chrome', TabsChrome],
])('%s tabs interactions', (_name, component) => {
  it('never marks an affixed tab as draggable', () => {
    const wrapper = mount(component, {
      global,
      props: {
        active: 'orders',
        tabs,
      },
    });

    const [affixedTab, regularTab] = wrapper.findAll('[data-tab-item="true"]');

    expect(affixedTab?.classes()).toContain('affix-tab');
    expect(affixedTab?.classes()).not.toContain('draggable');
    expect(regularTab?.classes()).toContain('draggable');
  });

  it('supports keyboard activation with tab semantics', async () => {
    const wrapper = mount(component, {
      global,
      props: {
        active: 'home',
        tabs,
      },
    });

    const regularTab = wrapper.findAll('[data-tab-item="true"]')[1];

    expect(regularTab?.attributes('role')).toBe('tab');
    expect(regularTab?.attributes('tabindex')).toBe('0');

    await regularTab?.trigger('keydown', { key: 'Enter' });

    expect(wrapper.emitted('update:active')).toContainEqual(['orders']);
  });

  it('provides accessible close and unpin touch targets', () => {
    const wrapper = mount(component, {
      global,
      props: {
        active: 'orders',
        tabs,
      },
    });

    const [affixedTab, regularTab] = wrapper.findAll('[data-tab-item="true"]');
    const closeButton = regularTab!.get('[data-tab-action="close"]');
    const unpinButton = affixedTab!.get('[data-tab-action="unpin"]');

    expect(closeButton.attributes('aria-label')).toContain('订单');
    expect(unpinButton.attributes('aria-label')).toContain('首页');
    expect(closeButton.classes()).toContain('size-6');
    expect(unpinButton.classes()).toContain('size-6');
  });
});
