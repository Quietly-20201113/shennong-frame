import type { VueWrapper } from '@vue/test-utils';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { flushPromises, mount } from '@vue/test-utils';
import { computed, defineComponent, h, ref } from 'vue';

import { ConfigProvider, theme } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileStyle, parse } from 'vue/compiler-sfc';

import PageActionMenu from '../page-action-menu.vue';

const ROOT_FONT_SIZE = 16;
const MIN_TOUCH_SIZE = 44;
const LIGHT_TEXT = '#121212';
const DARK_TEXT = '#f2f2f2';
const source = readFileSync(resolve(process.cwd(), 'packages/effects/common-ui/src/antdv/page-action-menu/page-action-menu.vue'), 'utf8');
const descriptor = parse(source).descriptor;
const compiledStyle = compileStyle({
  filename: 'page-action-menu.vue',
  id: (PageActionMenu as unknown as { __scopeId: string }).__scopeId,
  scoped: true,
  source: descriptor.styles[0]!.content,
});
let wrapper: undefined | VueWrapper;
let stylesheet: HTMLStyleElement | undefined;
let previousFontSize = '';

afterEach(async () => {
  wrapper?.unmount(); wrapper = undefined;
  await flushPromises();
  stylesheet?.remove(); stylesheet = undefined;
  document.documentElement.style.fontSize = previousFontSize;
  document.body.innerHTML = '';
});

async function openMenu(readable?: boolean, keyboardNavigation = true) {
  expect(compiledStyle.errors).toEqual([]);
  previousFontSize = document.documentElement.style.fontSize;
  document.documentElement.style.fontSize = ROOT_FONT_SIZE + 'px';
  stylesheet = document.createElement('style'); stylesheet.textContent = compiledStyle.code; document.head.append(stylesheet);
  const isDark = ref(false);
  const isReadable = ref(readable);
  const onExecute = vi.fn();
  const action = { key: 'export', label: '导出' };
  const blocked = { key: 'blocked', label: '不可操作', disabled: true, danger: true };
  const groups = [{ key: 'page', label: '页面操作', actions: [action] }, { key: 'selected', label: '所选数据（2）', actions: [blocked] }];
  const menuProps = { groups, keyboardNavigation, onExecute };
  wrapper = mount(defineComponent({
    setup() {
      const themeConfig = computed(() => ({ algorithm: isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { colorText: isDark.value ? DARK_TEXT : LIGHT_TEXT } }));
      return () => h(ConfigProvider, { theme: themeConfig.value }, { default: () => h(PageActionMenu, { ...menuProps, ...(isReadable.value === undefined ? {} : { readable: isReadable.value }) }) });
    },
  }), { attachTo: document.body });
  const trigger = wrapper.get('button');
  await trigger.trigger(keyboardNavigation ? 'keydown' : 'click', keyboardNavigation ? { key: 'ArrowDown' } : undefined);
  await flushPromises();
  const menu = document.querySelector<HTMLElement>('.sn-page-action-menu');
  expect(menu).not.toBeNull();
  const headers = [...menu!.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item-group-title')];
  const items = [...menu!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  expect(headers.map(header => header.textContent)).toEqual(['页面操作', '所选数据（2）']);
  expect(items.map(item => item.textContent)).toEqual(['导出', '不可操作']);
  return { menu: menu!, headers, items, isDark, isReadable, onExecute, action };
}

function getMinimumHeight(element: HTMLElement) {
  const minimum = getComputedStyle(element).minHeight;
  if (minimum.endsWith('rem')) return Number.parseFloat(minimum) * ROOT_FONT_SIZE;
  return Number.parseFloat(minimum);
}

describe('ShennongPageActionMenu optional readable mode', () => {
  it.each([undefined, false])('keeps %s consumers without optional title tokens or size styling', async readable => {
    const { menu } = await openMenu(readable);
    expect(menu.classList.contains('sn-page-action-menu--readable')).toBe(false);
    expect(menu.style.getPropertyValue('--sn-page-action-group-title-color')).toBe('');
    expect(wrapper!.getComponent(PageActionMenu).props('keyboardNavigation')).toBe(true);
  });

  it.each([false, true])('styles real Dropdown-prefixed items only when opted in, keyboard=%s', async keyboard => {
    const { menu, items, onExecute, action } = await openMenu(true, keyboard);
    expect(menu.classList.contains('sn-page-action-menu--readable')).toBe(true);
    expect(items[0]!.classList.contains('ant-dropdown-menu-item')).toBe(true);
    for (const item of items) expect(getMinimumHeight(item)).toBeGreaterThanOrEqual(MIN_TOUCH_SIZE);
    expect(items[1]!.getAttribute('aria-disabled')).toBe('true');
    items[1]!.click(); await flushPromises(); expect(onExecute).not.toHaveBeenCalled();
    items[0]!.click(); await flushPromises(); expect(onExecute).toHaveBeenCalledExactlyOnceWith(action);
  });

  it('uses the current public theme text token and reacts to theme changes without changing groups', async () => {
    const { menu, headers, items, isDark, onExecute } = await openMenu(true);
    expect(menu.style.getPropertyValue('--sn-page-action-group-title-color')).toBe(LIGHT_TEXT);
    isDark.value = true; await flushPromises();
    expect(menu.style.getPropertyValue('--sn-page-action-group-title-color')).toBe(DARK_TEXT);
    expect(headers.map(header => header.textContent)).toEqual(['页面操作', '所选数据（2）']);
    expect(items.map(item => item.dataset.menuId)).toEqual(['page:export', 'selected:blocked']);
    expect(onExecute).not.toHaveBeenCalled();
  });

  it('removes only the optional styling when switched off on an existing instance', async () => {
    const { menu, headers, isReadable } = await openMenu(true);
    expect(menu.classList.contains('sn-page-action-menu--readable')).toBe(true);
    isReadable.value = false; await flushPromises();
    expect(menu.classList.contains('sn-page-action-menu--readable')).toBe(false);
    expect(menu.style.getPropertyValue('--sn-page-action-group-title-color')).toBe('');
    expect(headers.map(header => header.textContent)).toEqual(['页面操作', '所选数据（2）']);
  });
});
