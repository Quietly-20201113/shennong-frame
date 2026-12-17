import type { VueWrapper } from '@vue/test-utils';

import { mount } from '@vue/test-utils';
import { h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import PageActionMenu from '../page-action-menu.vue';

vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({ colorText: '#121212' }) }) },
  Button: {
    props: ['disabled', 'loading'],
    methods: { focus(this: { $el: HTMLButtonElement }) { this.$el.focus(); } },
    template: '<button :disabled="disabled"><slot /></button>',
  },
  Dropdown: {
    name: 'Dropdown',
    props: { open: { type: Boolean, default: undefined } },
    emits: ['openChange'],
    data: () => ({ isPopupReady: true }),
    template: '<div><span data-trigger @click="$emit(\'openChange\', !open)"><slot /></span><div data-popup :style="{ display: open === false || !isPopupReady ? \'none\' : \'\' }"><slot name="overlay" /></div></div>',
  },
  Menu: {
    name: 'Menu',
    emits: ['click'],
    props: ['items'],
    data: () => ({ areItemsReady: true }),
    template: '<div role="menu"><template v-if="areItemsReady"><section v-for="group in items" :key="group.key"><strong>{{ group.label }}</strong><button v-for="item in group.children" :key="item.key" role="menuitem" :aria-disabled="item.disabled ? true : undefined" :disabled="item.disabled" @click="$emit(\'click\', { key: item.key })">{{ item.label }}</button></section></template></div>',
  },
}));

const mountedMenus: VueWrapper[] = [];
const externalControls: HTMLElement[] = [];
const modeledElements = new WeakSet<HTMLElement>();
const pendingResizeObservers: ControlledResizeObserver[] = [];
const pendingMutationObservers: ControlledMutationObserver[] = [];

class ControlledResizeObserver {
  readonly disconnect = vi.fn();
  readonly observe = vi.fn();
  constructor(private readonly callback: ResizeObserverCallback) {
    pendingResizeObservers.push(this);
  }
  deliver() { this.callback([], this as unknown as ResizeObserver); }
}

class ControlledMutationObserver {
  readonly disconnect = vi.fn();
  readonly observe = vi.fn();
  constructor(private readonly callback: MutationCallback) {
    pendingMutationObservers.push(this);
  }
  deliver() { this.callback([], this as unknown as MutationObserver); }
}

function modelPopupGeometry(wrapper: VueWrapper) {
  // happy-dom has no layout and allows focus in display:none; model only these owned controls.
  for (const control of wrapper.findAll('button, [tabindex="-1"]')) {
    const element = control.element as HTMLElement;
    if (modeledElements.has(element)) continue;
    modeledElements.add(element);
    const nativeFocus = element.focus.bind(element);
    vi.spyOn(element, 'getClientRects').mockImplementation(() => {
      const popup = element.closest<HTMLElement>('[data-popup]');
      return (element.isConnected && popup?.style.display !== 'none' ? [new DOMRect(0, 0, 100, 44)] : []) as unknown as DOMRectList;
    });
    vi.spyOn(element, 'focus').mockImplementation(options => {
      if (element.getClientRects().length) nativeFocus(options);
    });
  }
}

function deliverPopupReadiness() {
  pendingResizeObservers.forEach(observer => observer.deliver());
  pendingMutationObservers.forEach(observer => observer.deliver());
}

afterEach(() => {
  mountedMenus.splice(0).forEach(wrapper => wrapper.unmount());
  externalControls.splice(0).forEach(control => control.remove());
  pendingResizeObservers.splice(0);
  pendingMutationObservers.splice(0);
  vi.unstubAllGlobals();
});

function mountKeyboardMenu() {
  const onExecute = vi.fn();
  const wrapper = mount(PageActionMenu, {
    attachTo: document.body,
    attrs: { keyboardNavigation: true, onExecute },
    props: { groups: [{ key: 'page', label: '页面操作', actions: [{ key: 'disabled', label: '不可操作', disabled: true }, { key: 'export', label: '导出' }, { key: 'columns', label: '显示字段' }] }] },
  });
  mountedMenus.push(wrapper);
  modelPopupGeometry(wrapper);
  return { wrapper, dropdown: wrapper.getComponent({ name: 'Dropdown' }), trigger: wrapper.findAll('button')[0]!, onExecute };
}

describe('ShennongPageActionMenu', () => {
  it.each(['disabled', 'loading'] as const)('checks %s inside an already-open menu callback', async (state) => {
    const wrapper = mount(PageActionMenu, { props: { groups: [{ key: 'page', label: '页面', actions: [{ key: 'submit', label: '提交' }] }] } });
    const menu = wrapper.findComponent({ name: 'Menu' });
    await wrapper.setProps({ [state]: true });
    menu.vm.$emit('click', { key: 'page:submit' });
    expect(wrapper.emitted('execute')).toBeUndefined();
    await wrapper.setProps({ [state]: false });
    menu.vm.$emit('click', { key: 'page:submit' });
    expect(wrapper.emitted('execute')?.length).toBe(1);
    wrapper.unmount();
  });

  it('blocks a loading item while keeping other actions available', () => {
    const wrapper = mount(PageActionMenu, { props: { groups: [{ key: 'page', label: '页面', actions: [{ key: 'busy', label: '进行中', loading: true }, { key: 'other', label: '其他' }] }] } });
    const menu = wrapper.findComponent({ name: 'Menu' });
    menu.vm.$emit('click', { key: 'page:busy' });
    expect(wrapper.emitted('execute')).toBeUndefined();
    menu.vm.$emit('click', { key: 'page:other' });
    expect(wrapper.emitted('execute')?.[0]?.[0]).toMatchObject({ key: 'other' });
    wrapper.unmount();
  });

  it('groups page and selected-record actions in one menu', async () => {
    const wrapper = mount(PageActionMenu, {
      props: {
        groups: [
          {
            actions: [{ key: 'export', label: '导出' }],
            key: 'page',
            label: '页面操作',
          },
          {
            actions: [{ key: 'submit', label: '提交' }],
            key: 'selected',
            label: '所选数据',
          },
        ],
      },
    });

    expect(wrapper.text()).toContain('更多操作');
    expect(wrapper.text()).toContain('页面操作');
    expect(wrapper.text()).toContain('所选数据');
    await wrapper.findAll('button').find((button) => button.text() === '导出')?.trigger('click');
    expect(wrapper.emitted('execute')?.[0]?.[0]).toMatchObject({
      key: 'export',
    });
  });

  it('does not execute a disabled action', async () => {
    const wrapper = mount(PageActionMenu, {
      props: {
        groups: [
          {
            actions: [{ disabled: true, key: 'refresh', label: '刷新' }],
            key: 'page',
            label: '页面操作',
          },
        ],
      },
    });

    await wrapper.findAll('button').find((button) => button.text() === '刷新')?.trigger('click');
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it('preserves danger metadata and uses a keyboard-focusable trigger', async () => {
    const wrapper = mount(PageActionMenu, {
      props: {
        groups: [
          {
            actions: [{ danger: true, key: 'remove', label: '删除' }],
            key: 'selected',
            label: '所选数据',
          },
        ],
      },
    });

    const trigger = wrapper.findAll('button')[0];
    expect(trigger?.element.tagName).toBe('BUTTON');
    await trigger?.trigger('keydown.enter');
    const items = wrapper.findComponent({ name: 'Menu' }).props('items') as Array<{
      children: Array<{ danger?: boolean; key: string }>;
    }>;
    expect(items[0]?.children[0]).toMatchObject({
      danger: true,
      key: 'selected:remove',
    });
  });

  it.each(['Enter', ' ', 'ArrowDown'])('opens through %s and focuses the first enabled item only when opted in', async key => {
    const { wrapper, dropdown, trigger } = mountKeyboardMenu();
    (trigger.element as HTMLButtonElement).focus();
    await trigger.trigger('keydown', { key });
    // Native buttons synthesize click for Enter/Space; happy-dom trigger does not.
    if (key !== 'ArrowDown') await trigger.trigger('click');
    await nextTick();
    expect(dropdown.props('open')).toBe(true);
    expect(document.activeElement).toBe(wrapper.get('[role="menuitem"]:not([aria-disabled="true"])').element);
    expect(trigger.attributes('aria-haspopup')).toBe('menu');
    expect(trigger.attributes('aria-expanded')).toBe('true');
    expect(wrapper.get('[role="menu"]').attributes('aria-labelledby')).toBe(trigger.attributes('id'));
    expect(wrapper.get('[role="menu"]').attributes('id')).toBe(trigger.attributes('aria-controls'));
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it('closes on Escape from the trigger or teleported-overlay scope and restores its own trigger', async () => {
    const { wrapper, dropdown, trigger } = mountKeyboardMenu();
    for (const fromOverlay of [false, true]) {
      dropdown.vm.$emit('openChange', true);
      await nextTick();
      const target = fromOverlay ? wrapper.get('[role="menuitem"]:not([aria-disabled="true"])') : trigger;
      (target.element as HTMLElement).focus();
      await target.trigger('keydown', { key: 'Escape' });
      await nextTick();
      expect(dropdown.props('open')).toBe(false);
      expect(trigger.attributes('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger.element);
    }
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it('moves through enabled items with arrows and Home/End without executing them', async () => {
    const { wrapper, dropdown } = mountKeyboardMenu();
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    const items = wrapper.findAll('[role="menuitem"]:not([aria-disabled="true"])');
    expect(document.activeElement).toBe(items[0]!.element);
    await items[0]!.trigger('keydown', { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]!.element);
    await items[1]!.trigger('keydown', { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]!.element);
    await items[0]!.trigger('keydown', { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[1]!.element);
    await items[1]!.trigger('keydown', { key: 'Home' });
    expect(document.activeElement).toBe(items[0]!.element);
    await items[0]!.trigger('keydown', { key: 'End' });
    expect(document.activeElement).toBe(items[1]!.element);
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it('closes outside or on execution without stealing focus from the next business control', async () => {
    const { wrapper, dropdown, trigger, onExecute } = mountKeyboardMenu();
    const nextControl = document.createElement('button');
    document.body.append(nextControl);
    externalControls.push(nextControl);
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    nextControl.focus();
    dropdown.vm.$emit('openChange', false);
    await nextTick();
    expect(document.activeElement).toBe(nextControl);
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    onExecute.mockImplementation(() => nextControl.focus());
    await wrapper.get('[role="menuitem"]:not([aria-disabled="true"])').trigger('click');
    await nextTick();
    expect(dropdown.props('open')).toBe(false);
    expect(wrapper.emitted('execute')?.[0]?.[0]).toMatchObject({ key: 'export' });
    expect(document.activeElement).toBe(nextControl);
    expect(document.activeElement).not.toBe(trigger.element);
  });

  it('keeps unrelated menu instances independent', async () => {
    const groups = [{ key: 'page', label: '页面操作', actions: [{ key: 'export', label: '导出' }] }];
    // useId is unique within one Vue application, matching two menus on one page.
    const wrapper = mount({ render: () => h('div', [h(PageActionMenu, { keyboardNavigation: true, groups }), h(PageActionMenu, { keyboardNavigation: true, groups })]) }, { attachTo: document.body });
    mountedMenus.push(wrapper);
    const menus = wrapper.findAllComponents(PageActionMenu);
    const first = { dropdown: menus[0]!.getComponent({ name: 'Dropdown' }), trigger: menus[0]!.findAll('button')[0]! };
    const second = { dropdown: menus[1]!.getComponent({ name: 'Dropdown' }), trigger: menus[1]!.findAll('button')[0]! };
    first.dropdown.vm.$emit('openChange', true);
    await nextTick();
    second.dropdown.vm.$emit('openChange', true);
    await nextTick();
    await second.trigger.trigger('keydown', { key: 'Escape' });
    await nextTick();
    expect(first.dropdown.props('open')).toBe(true);
    expect(second.dropdown.props('open')).toBe(false);
    expect(document.activeElement).toBe(second.trigger.element);
    expect(first.trigger.attributes('id')).not.toBe(second.trigger.attributes('id'));
  });

  it('leaves default consumers uncontrolled and without the opt-in keyboard DOM', async () => {
    const wrapper = mount(PageActionMenu, { props: { groups: [{ key: 'page', label: '页面', actions: [{ key: 'export', label: '导出' }] }] } });
    mountedMenus.push(wrapper);
    const trigger = wrapper.findAll('button')[0]!;
    expect(wrapper.getComponent({ name: 'Dropdown' }).props('open')).toBeUndefined();
    expect(trigger.attributes('aria-expanded')).toBeUndefined();
    expect(trigger.attributes('aria-haspopup')).toBeUndefined();
    await trigger.trigger('keydown', { key: 'Escape' });
    expect(wrapper.getComponent({ name: 'Dropdown' }).props('open')).toBeUndefined();
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it('waits for a mounted popup to become visible and focuses only once after readiness', async () => {
    vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
    vi.stubGlobal('MutationObserver', ControlledMutationObserver);
    const { wrapper, dropdown, trigger } = mountKeyboardMenu();
    await dropdown.setData({ isPopupReady: false });
    (trigger.element as HTMLElement).focus();
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    const firstItem = wrapper.get('[role="menuitem"]:not([aria-disabled="true"])').element as HTMLElement;
    expect(firstItem.getClientRects()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger.element);
    await dropdown.setData({ isPopupReady: true });
    deliverPopupReadiness();
    await nextTick();
    expect(firstItem.getClientRects()).toHaveLength(1);
    expect(document.activeElement).toBe(firstItem);
    expect(pendingResizeObservers.length + pendingMutationObservers.length).toBeGreaterThan(0);
    expect([...pendingResizeObservers, ...pendingMutationObservers].every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);
    (trigger.element as HTMLElement).focus();
    deliverPopupReadiness();
    await nextTick();
    expect(document.activeElement).toBe(trigger.element);
  });

  it('waits for late items and discards pending readiness after close or unmount', async () => {
    vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
    vi.stubGlobal('MutationObserver', ControlledMutationObserver);
    const { wrapper, dropdown, trigger } = mountKeyboardMenu();
    const menu = wrapper.getComponent({ name: 'Menu' });
    await menu.setData({ areItemsReady: false });
    (trigger.element as HTMLElement).focus();
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);
    await menu.setData({ areItemsReady: true });
    modelPopupGeometry(wrapper);
    deliverPopupReadiness();
    await nextTick();
    expect(document.activeElement).toBe(wrapper.get('[role="menuitem"]:not([aria-disabled="true"])').element);

    dropdown.vm.$emit('openChange', false);
    await nextTick();
    await dropdown.setData({ isPopupReady: false });
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    dropdown.vm.$emit('openChange', false);
    await nextTick();
    const outside = document.createElement('button');
    document.body.append(outside);
    externalControls.push(outside);
    outside.focus();
    await dropdown.setData({ isPopupReady: true });
    deliverPopupReadiness();
    await nextTick();
    expect(document.activeElement).toBe(outside);
    expect([...pendingResizeObservers, ...pendingMutationObservers].every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);

    await dropdown.setData({ isPopupReady: false });
    dropdown.vm.$emit('openChange', true);
    await nextTick();
    wrapper.unmount();
    mountedMenus.splice(mountedMenus.indexOf(wrapper), 1);
    deliverPopupReadiness();
    await nextTick();
    expect(document.activeElement).toBe(outside);
    expect([...pendingResizeObservers, ...pendingMutationObservers].every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);
  });
});
