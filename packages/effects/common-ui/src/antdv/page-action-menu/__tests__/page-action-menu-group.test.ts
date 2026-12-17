import type { VueWrapper } from '@vue/test-utils';

import type { ShennongPageActionGroup } from '../types';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { flushPromises, mount } from '@vue/test-utils';
import { h, ref } from 'vue';

import { ConfigProvider, Menu, theme } from 'ant-design-vue';
import { afterEach, describe, expect, it } from 'vitest';
import { compileStyle, parse } from 'vue/compiler-sfc';

import PageActionMenu from '../page-action-menu.vue';

const SOURCE_PATH = resolve(process.cwd(), 'packages/effects/common-ui/src/antdv/page-action-menu/page-action-menu.vue');
const source = parse(readFileSync(SOURCE_PATH, 'utf8')).descriptor;
const scopeId = (PageActionMenu as unknown as { __scopeId: string }).__scopeId;
const css = compileStyle({ filename: SOURCE_PATH, source: source.styles[0]!.content, id: scopeId, scoped: true });
const DEFAULT_COLORS = { colorText: '#161616', colorFillSecondary: 'rgba(0, 0, 0, 0.06)' };
const DARK_COLORS = { colorText: '#eeeeee', colorFillSecondary: 'rgba(255, 255, 255, 0.12)' };
let wrapper: undefined | VueWrapper;
let stylesheet: HTMLStyleElement | undefined;

afterEach(async () => {
  wrapper?.unmount();
  wrapper = undefined;
  await flushPromises();
  stylesheet?.remove();
  stylesheet = undefined;
  document.body.innerHTML = '';
});

function createGroups(headerTone?: 'muted'): Array<ShennongPageActionGroup & { headerTone?: 'muted' }> {
  return [
    { key: 'plain', label: '普通操作', actions: [{ key: 'first', label: '第一项' }] },
    { key: 'arbitrary', label: '第二组', headerTone, actions: [
      { key: 'enabled', label: '可执行', danger: true },
      { key: 'disabled', label: '不可执行', disabled: true },
      { key: 'loading', label: '处理中', loading: true },
    ] },
  ];
}

async function mountGroups(headerTone?: 'muted', keyboardNavigation = false, readable = false) {
  const groups = ref(createGroups(headerTone));
  const isDark = ref(false);
  const isDisabled = ref(false);
  const isLoading = ref(false);
  stylesheet = document.createElement('style');
  stylesheet.textContent = css.code;
  document.head.append(stylesheet);
  wrapper = mount({
    render: () => h(ConfigProvider, {
      theme: { algorithm: isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm, token: isDark.value ? DARK_COLORS : DEFAULT_COLORS },
    }, { default: () => h(PageActionMenu, { groups: groups.value, keyboardNavigation, readable, disabled: isDisabled.value, loading: isLoading.value }) }),
  }, { attachTo: document.body });
  const trigger = wrapper.get('button');
  await trigger.trigger(keyboardNavigation ? 'keydown' : 'click', keyboardNavigation ? { key: 'ArrowDown' } : undefined);
  await flushPromises();
  const menu = () => document.querySelector<HTMLElement>('.sn-page-action-menu')!;
  const titles = () => [...menu().querySelectorAll<HTMLElement>('.ant-dropdown-menu-item-group-title')];
  expect(titles()).toHaveLength(2);
  return { groups, isDark, isDisabled, isLoading, menu, titles, component: wrapper.getComponent(PageActionMenu) };
}

function computedColors(element: HTMLElement) {
  const style = getComputedStyle(element);
  return { color: style.color, background: style.backgroundColor };
}

function normalizedColors(colors: typeof DEFAULT_COLORS) {
  const element = document.createElement('div');
  element.style.color = colors.colorText;
  element.style.backgroundColor = colors.colorFillSecondary;
  return { color: element.style.color, background: element.style.backgroundColor };
}

describe('ShennongPageActionGroup optional muted header', () => {
  it('preserves omitted tone without adding group markers or theme overrides', async () => {
    const state = await mountGroups();
    expect(state.menu().querySelector('[data-sn-page-action-header-tone]')).toBeNull();
    expect(state.menu().style.getPropertyValue('--sn-page-action-group-muted-background')).toBe('');
    expect(state.menu().style.getPropertyValue('--sn-page-action-group-muted-color')).toBe('');
    expect(state.menu().classList.contains('sn-page-action-menu--readable')).toBe(false);
    expect(state.component.getComponent(Menu).props('items')).toEqual(createGroups().map(group => ({
      children: group.actions.map(action => ({ danger: action.danger, disabled: action.disabled || action.loading, key: group.key + ':' + action.key, label: action.label })),
      key: group.key, label: group.label, type: 'group',
    })));
  });

  it.each([false, true])('styles only the marked title independently of readable, keyboard=%s', async keyboard => {
    const state = await mountGroups('muted', keyboard);
    expect(state.menu().classList.contains('sn-page-action-menu--readable')).toBe(false);
    expect(state.menu().querySelectorAll('[data-sn-page-action-header-tone="muted"]')).toHaveLength(1);
    expect(computedColors(state.titles()[1]!)).toEqual(normalizedColors(DEFAULT_COLORS));
    expect(computedColors(state.titles()[0]!).background).not.toBe(normalizedColors(DEFAULT_COLORS).background);
    const marked = state.titles()[1]!.parentElement!;
    expect(computedColors(marked).background).not.toBe(normalizedColors(DEFAULT_COLORS).background);
    for (const item of marked.querySelectorAll<HTMLElement>('[role="menuitem"]')) expect(computedColors(item).background).not.toBe(normalizedColors(DEFAULT_COLORS).background);
  });

  it.each([false, true])('tracks bright/dark tokens and removes all tone styling when withdrawn, readable=%s', async readable => {
    const state = await mountGroups(undefined, true, readable);
    const initialPlain = state.titles().map(element => computedColors(element));
    state.groups.value = createGroups('muted');
    await flushPromises();
    expect(computedColors(state.titles()[1]!)).toEqual(normalizedColors(DEFAULT_COLORS));
    expect(computedColors(state.titles()[0]!)).toEqual(initialPlain[0]);
    state.isDark.value = true;
    await flushPromises();
    expect(computedColors(state.titles()[1]!)).toEqual(normalizedColors(DARK_COLORS));
    state.groups.value = createGroups();
    await flushPromises();
    expect(state.menu().querySelector('[data-sn-page-action-header-tone]')).toBeNull();
    expect(state.menu().style.getPropertyValue('--sn-page-action-group-muted-background')).toBe('');
    expect(state.menu().style.getPropertyValue('--sn-page-action-group-muted-color')).toBe('');
    if (readable) expect(state.menu().style.getPropertyValue('--sn-page-action-group-title-color')).toBe(DARK_COLORS.colorText);
    state.isDark.value = false;
    await flushPromises();
    expect(state.titles().map(element => computedColors(element))).toEqual(initialPlain);
  });

  it('keeps original action identity/order/metadata and guards while tone changes', async () => {
    const state = await mountGroups('muted');
    const group = state.groups.value[1]!;
    const menuComponent = state.component.getComponent(Menu);
    const items = menuComponent.props('items') as Array<{ children: Array<{ danger?: boolean; key: string }> }>;
    expect(items[1]!.children.map(item => item.key)).toEqual(group.actions.map(action => group.key + ':' + action.key));
    expect(items[1]!.children[0]!.danger).toBe(true);
    for (const key of ['disabled', 'loading']) menuComponent.vm.$emit('click', { key: group.key + ':' + key });
    expect(state.component.emitted('execute')).toBeUndefined();
    state.isDisabled.value = true;
    await flushPromises();
    menuComponent.vm.$emit('click', { key: group.key + ':enabled' });
    state.isDisabled.value = false;
    state.isLoading.value = true;
    await flushPromises();
    menuComponent.vm.$emit('click', { key: group.key + ':enabled' });
    expect(state.component.emitted('execute')).toBeUndefined();
    state.isLoading.value = false;
    await flushPromises();
    await wrapper!.getComponent(Menu).findAll('[role="menuitem"]').find(item => item.text() === '可执行')!.trigger('click');
    expect(state.component.emitted('execute')).toHaveLength(1);
    expect(state.component.emitted('execute')![0]![0]).toBe(group.actions[0]);
    expect(computedColors(state.titles()[1]!)).toEqual(normalizedColors(DEFAULT_COLORS));
  });
});
