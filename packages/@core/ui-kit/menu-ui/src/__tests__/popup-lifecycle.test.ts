import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';

import { ShennongHoverCard } from '@shennong-core/shadcn-ui';

import Menu from '../menu.vue';

const menus = [{ name: '目录', path: '/root', children: [{ name: '子目录', path: '/child', children: [{ name: '页面', path: '/page' }] }] }];
const RouterLink = defineComponent({ inheritAttrs: false, setup: (_, { slots }) => () => slots.default?.({ href: '/page' }) });
const wrappers: ReturnType<typeof mount>[] = [];

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function mountMenu(collapse: boolean, mode: 'horizontal' | 'vertical' = 'vertical') {
  const wrapper = mount(Menu, { attachTo: document.body, props: { menus, collapse, mode, defaultActive: '/page' }, global: { stubs: { RouterLink } } });
  wrappers.push(wrapper);
  return wrapper;
}

describe('menu popup lifecycle', () => {
  it('keeps an ancestor open when hover-card pointer exit fires inside its portalled child', async () => {
    vi.useFakeTimers();
    const wrapper = mountMenu(true);
    await wrapper.get('.shennong-sub-menu').trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(300);
    const nested = document.querySelector('.shennong-menu__popup-container .shennong-sub-menu');
    nested!.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(300);
    const cards = wrapper.findAllComponents(ShennongHoverCard);
    expect(cards).toHaveLength(2);
    cards[0]!.vm.$emit('update:open', false);
    await nextTick();
    expect(document.querySelectorAll('.shennong-menu__popup-container[data-state="open"]')).toHaveLength(2);
    expect(document.querySelector('a.shennong-menu-item')?.textContent).toContain('页面');
    cards[1]!.vm.$emit('update:open', false);
    await nextTick();
    expect(document.querySelectorAll('.shennong-menu__popup-container[data-state="open"]')).toHaveLength(1);
    await wrapper.get('.shennong-sub-menu').trigger('mouseleave');
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
  });

  it('keeps a hidden active descendant highlighted in horizontal overflow', async () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { resizeCallbacks.push(callback); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ marginLeft: '0', marginRight: '0', paddingLeft: '0', paddingRight: '0' } as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    const wrapper = mountMenu(false, 'horizontal');
    await nextTick();
    for (const callback of [...resizeCallbacks]) callback([], {} as ResizeObserver);
    await nextTick();
    await nextTick();
    const overflow = wrapper.get('.shennong-sub-menu');
    expect(overflow.find('.is-more').exists()).toBe(true);
    expect(overflow.classes()).toContain('is-active');
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
  });

  it.each(['vertical', 'horizontal'] as const)('closed %s menus do not own a dismissable layer', async (mode) => {
    mountMenu(true, mode);
    await nextTick();
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
  });

  it('keeps nested active state before hovering and after closing a collapsed menu', async () => {
    vi.useFakeTimers();
    const wrapper = mountMenu(true);
    expect(wrapper.get('.shennong-sub-menu').classes()).toContain('is-active');
    await wrapper.get('.shennong-sub-menu').trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelector('.shennong-menu__popup-container[data-state="open"]')).not.toBeNull();
    await wrapper.get('.shennong-sub-menu').trigger('mouseleave');
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
    expect(wrapper.get('.shennong-sub-menu').classes()).toContain('is-active');
  });

  it('expanded vertical menus still register and select nested pages', async () => {
    const wrapper = mountMenu(false);
    await nextTick();
    const page = wrapper.findAll('[role="menuitem"]').find((item) => item.text() === '页面');
    expect(page).toBeDefined();
    await page!.trigger('click');
    expect(wrapper.findComponent({ name: 'Menu' }).emitted('select')?.[0]).toEqual(['/page', ['/root', '/child', '/page']]);
  });

  it('closes a reopened parent on pointer exit after selecting its portalled child', async () => {
    vi.useFakeTimers();
    const wrapper = mountMenu(true);
    await wrapper.get('.shennong-sub-menu').trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(300);
    document.querySelector('.shennong-menu__popup-container .shennong-sub-menu')!
      .dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(300);
    document.querySelector<HTMLAnchorElement>('a.shennong-menu-item')!.click();
    await nextTick();
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
    await wrapper.get('.shennong-sub-menu').trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(1);
    await wrapper.get('.shennong-sub-menu').trigger('mouseleave');
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
  });

  it('opens nested collapsed menus and selects a page without keeping hidden layers', async () => {
    vi.useFakeTimers();
    const wrapper = mountMenu(true);
    await wrapper.get('.shennong-sub-menu').trigger('mouseenter');
    await vi.advanceTimersByTimeAsync(300);
    const nested = document.querySelector('.shennong-menu__popup-container .shennong-sub-menu');
    expect(nested).not.toBeNull();
    nested!.dispatchEvent(new MouseEvent('mouseenter'));
    await vi.advanceTimersByTimeAsync(300);
    const page = document.querySelector<HTMLAnchorElement>('a.shennong-menu-item');
    expect(page?.textContent).toContain('页面');
    page!.click();
    await nextTick();
    expect(wrapper.findComponent({ name: 'Menu' }).emitted('select')?.[0]).toEqual(['/page', ['/root', '/child', '/page']]);
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('[data-dismissable-layer][data-state="open"]')).toHaveLength(0);
    expect(wrapper.get('.shennong-sub-menu').classes()).toContain('is-active');
  });
});
