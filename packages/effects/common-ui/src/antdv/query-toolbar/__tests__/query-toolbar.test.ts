import type { VueWrapper } from '@vue/test-utils';

import { mount } from '@vue/test-utils';
import { h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import QueryToolbar from '../query-toolbar.vue';
import toolbarSource from '../query-toolbar.vue?raw';

const mountedToolbars: VueWrapper[] = [];
const resizeObservers: TestResizeObserver[] = [];

class TestResizeObserver {
  readonly targets = new Set<Element>();
  readonly disconnect = vi.fn(() => this.targets.clear());

  constructor(private readonly callback: ResizeObserverCallback) {
    resizeObservers.push(this);
  }

  observe(target: Element) { this.targets.add(target); }
  unobserve(target: Element) { this.targets.delete(target); }

  deliver(target: Element, width: number) {
    const entry = { target, contentRect: { width } } as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }
}

afterEach(() => {
  mountedToolbars.splice(0).forEach(wrapper => {
    if (wrapper.exists()) wrapper.unmount();
  });
  resizeObservers.splice(0);
  vi.unstubAllGlobals();
});

function mountFlow(withCompactActions = true, attachTo?: HTMLElement) {
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  const draft = ref('original');
  const onCoreAction = vi.fn();
  const onMoreAction = vi.fn();
  const wrapper = mount(QueryToolbar, {
    attachTo,
    // 旧Props尚无layout；attrs使修复前类型检查仍能编译同一反例。
    attrs: { layout: 'flow' },
    slots: {
      filters: () => h('label', ['单号', h('input', {
        'aria-label': '单号',
        value: draft.value,
        onInput: (event: Event) => { draft.value = (event.target as HTMLInputElement).value; },
      })]),
      'primary-actions': () => [h('button', { 'data-testid': 'full-core', onClick: onCoreAction }, '核心操作'), h('button', '其他操作')],
      'secondary-actions': '<button>完整组更多</button>',
      ...(withCompactActions ? { 'compact-actions': () => [h('button', { 'data-testid': 'compact-core', onClick: onCoreAction }, '核心操作'), h('button', { 'data-testid': 'compact-more', onClick: onMoreAction }, '更多')] } : {}),
    },
  });
  mountedToolbars.push(wrapper);
  return { wrapper, onCoreAction, onMoreAction };
}

async function deliverMeasurements(wrapper: VueWrapper, containerWidth: number, fullActionsWidth: number) {
  await nextTick();
  const container = wrapper.element;
  const fullAction = wrapper.get('[data-testid="full-core"]').element;
  const containerObserver = resizeObservers.find(observer => observer.targets.has(container));
  const actionObserver = resizeObservers.find(observer => [...observer.targets].some(target => target !== container && target.contains(fullAction)));
  const actionTarget = actionObserver && [...actionObserver.targets].find(target => target !== container && target.contains(fullAction));
  if (!containerObserver || !actionObserver || !actionTarget) throw new Error('Flow container and full-action measurements were not installed');
  containerObserver.deliver(container, containerWidth);
  actionObserver.deliver(actionTarget, fullActionsWidth);
  await nextTick();
}

describe('ShennongQueryToolbar', () => {
  it('wraps horizontally instead of turning a width basis into empty height', () => {
    // happy-dom不计算容器布局；本断言保护CSS契约，真实尺寸由消费浏览器验证。
    const style = toolbarSource.split('<style scoped>')[1]!;
    expect(style.match(/\.sn-query-toolbar\s*\{([^}]+)\}/)?.[1]).toMatch(/flex-wrap:\s*wrap/);
    expect(style).not.toMatch(/flex-direction:\s*column/);
  });
  it('keeps filters and page actions in one semantic toolbar', () => {
    const wrapper = mount(QueryToolbar, {
      slots: {
        filters: '<input aria-label="单号" />',
        'primary-actions': '<button>查询</button>',
        'secondary-actions': '<button>导出</button>',
      },
    });

    expect(wrapper.get('section').attributes('aria-label')).toBe(
      '查询与页面操作',
    );
    expect(wrapper.get('.sn-query-toolbar__filters').text()).toBe('');
    expect(wrapper.get('.sn-query-toolbar__primary-actions').text()).toBe(
      '查询',
    );
    expect(wrapper.get('.sn-query-toolbar__secondary-actions').text()).toBe(
      '导出',
    );
  });

  it('uses the whole measured container, not the last line remainder, to choose compact actions', async () => {
    const { wrapper } = mountFlow();
    await deliverMeasurements(wrapper, 600, 400);
    expect(wrapper.find('[data-testid="compact-core"]').exists()).toBe(false);
    await deliverMeasurements(wrapper, 400, 400);
    expect(wrapper.find('[data-testid="compact-core"]').exists()).toBe(false);
    await deliverMeasurements(wrapper, 399.5, 400);
    expect(wrapper.get('[data-testid="compact-core"]').text()).toBe('核心操作');
    expect(wrapper.get('[data-testid="compact-more"]').text()).toBe('更多');
  });

  it('preserves field identity and the declared action handlers through narrow and wide containers', async () => {
    const { wrapper, onCoreAction, onMoreAction } = mountFlow();
    await deliverMeasurements(wrapper, 900, 500);
    const input = wrapper.get('input').element;
    await wrapper.get('input').setValue('kept-after-resize');
    const fullAction = wrapper.get('[data-testid="full-core"]').element;
    await deliverMeasurements(wrapper, 320, 500);
    expect(fullAction.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(fullAction.closest('[inert]')).not.toBeNull();
    expect(wrapper.get('[data-testid="compact-core"]').element.closest('[inert]')).toBeNull();
    await wrapper.get('[data-testid="compact-core"]').trigger('click');
    await wrapper.get('[data-testid="compact-more"]').trigger('click');
    expect(onCoreAction).toHaveBeenCalledTimes(1);
    expect(onMoreAction).toHaveBeenCalledTimes(1);
    await deliverMeasurements(wrapper, 900, 500);
    expect(wrapper.get('input').element).toBe(input);
    expect((input as HTMLInputElement).value).toBe('kept-after-resize');
    expect(wrapper.get('[data-testid="full-core"]').element).toBe(fullAction);
    expect(fullAction.closest('[inert]')).toBeNull();
    expect(wrapper.find('[data-testid="compact-core"]').exists()).toBe(false);
    await wrapper.get('[data-testid="full-core"]').trigger('click');
    expect(onCoreAction).toHaveBeenCalledTimes(2);
  });

  it('remeasures a changing complete group and does not invent compact actions when the slot is absent', async () => {
    const { wrapper } = mountFlow();
    await deliverMeasurements(wrapper, 390, 380);
    expect(wrapper.find('[data-testid="compact-core"]').exists()).toBe(false);
    await deliverMeasurements(wrapper, 390, 420);
    expect(wrapper.get('[data-testid="compact-more"]').text()).toBe('更多');
    await deliverMeasurements(wrapper, 390, 380);
    expect(wrapper.find('[data-testid="compact-core"]').exists()).toBe(false);
    const withoutCompact = mountFlow(false).wrapper;
    await deliverMeasurements(withoutCompact, 180, 500);
    expect(withoutCompact.get('[data-testid="full-core"]').text()).toBe('核心操作');
    expect(withoutCompact.find('[data-testid="compact-core"]').exists()).toBe(false);
    expect(withoutCompact.find('[data-testid="compact-more"]').exists()).toBe(false);
  });

  it('leaves grouped consumers unobserved and releases active flow measurements on unmount', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    const grouped = mount(QueryToolbar, { slots: { filters: '<input />', 'primary-actions': '<button>查询</button>' } });
    mountedToolbars.push(grouped);
    await nextTick();
    expect(resizeObservers.flatMap(observer => [...observer.targets])).toEqual([]);
    const { wrapper } = mountFlow();
    await deliverMeasurements(wrapper, 320, 500);
    const active = resizeObservers.filter(observer => observer.targets.size > 0);
    expect(active.length).toBeGreaterThan(0);
    wrapper.unmount();
    expect(active.every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);
    expect(active.flatMap(observer => [...observer.targets])).toEqual([]);
  });

  it('exposes activity without removing the intrinsic full group or oscillating at the same width', async () => {
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
    const wrapper = mount(QueryToolbar, {
      props: { layout: 'flow' },
      slots: {
        'primary-actions': ({ active }: { active: boolean }) => h('button', { 'data-testid': 'full-core', 'data-active': active }, '查询'),
        'secondary-actions': ({ active }: { active: boolean }) => h('button', { 'data-testid': 'full-more', 'data-active': active }, '更多'),
        'compact-actions': ({ active }: { active: boolean }) => h('button', { 'data-testid': 'compact-core', 'data-active': active }, '查询及更多'),
      },
    });
    mountedToolbars.push(wrapper);
    await deliverMeasurements(wrapper, 900, 500);
    const fullGroup = wrapper.get('.sn-query-toolbar__full-viewport .sn-query-toolbar__actions').element;
    expect(wrapper.get('[data-testid="full-core"]').attributes('data-active')).toBe('true');
    for (const _width of [320, 320, 320]) {
      await deliverMeasurements(wrapper, _width, 500);
      expect(wrapper.get('[data-testid="full-core"]').attributes('data-active')).toBe('false');
      expect(wrapper.get('[data-testid="full-more"]').attributes('data-active')).toBe('false');
      expect(wrapper.get('[data-testid="compact-core"]').attributes('data-active')).toBe('true');
      expect(wrapper.get('.sn-query-toolbar__full-viewport .sn-query-toolbar__actions').element).toBe(fullGroup);
      expect(resizeObservers.some(observer => observer.targets.has(fullGroup))).toBe(true);
    }
    await deliverMeasurements(wrapper, 900, 500);
    expect(wrapper.get('[data-testid="full-more"]').attributes('data-active')).toBe('true');
    const style = toolbarSource.split('<style scoped>')[1]!;
    expect(style).toMatch(/\.sn-query-toolbar--flow \.sn-query-toolbar__actions[^}]+width:\s*max-content/s);
    expect(style).toMatch(/\.sn-query-toolbar--flow \.sn-query-toolbar__actions[^}]+flex-wrap:\s*nowrap/s);
  });

  it('transfers only focus owned by the action group being replaced', async () => {
    const { wrapper } = mountFlow(true, document.body);
    await deliverMeasurements(wrapper, 900, 500);
    (wrapper.get('[data-testid="full-core"]').element as HTMLButtonElement).focus();
    await deliverMeasurements(wrapper, 320, 500);
    await nextTick();
    expect(document.activeElement).toBe(wrapper.get('[data-testid="compact-core"]').element);
    await deliverMeasurements(wrapper, 900, 500);
    await nextTick();
    expect(document.activeElement).toBe(wrapper.get('[data-testid="full-core"]').element);
    (wrapper.get('input').element as HTMLInputElement).focus();
    await deliverMeasurements(wrapper, 320, 500);
    await nextTick();
    expect(document.activeElement).toBe(wrapper.get('input').element);
  });

  it('keeps grouped slots active and ignores a compact slot until flow is explicitly selected', () => {
    const wrapper = mount(QueryToolbar, {
      slots: {
        'primary-actions': ({ active }: { active: boolean }) => h('button', { 'data-active': active }, '查询'),
        'secondary-actions': ({ active }: { active: boolean }) => h('button', { 'data-active': active }, '更多'),
        'compact-actions': '<button data-testid="compact-only">紧凑操作</button>',
      },
    });
    mountedToolbars.push(wrapper);
    expect(wrapper.findAll('[data-active="true"]').map(button => button.text())).toEqual(['查询', '更多']);
    expect(wrapper.find('[data-testid="compact-only"]').exists()).toBe(false);
  });

  it('transfers focus from a teleported menu labelled by a trigger in the replaced action group', async () => {
    const { wrapper } = mountFlow(true, document.body);
    await deliverMeasurements(wrapper, 900, 500);
    wrapper.get('[data-testid="full-core"]').element.id = 'flow-owned-menu-trigger';
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-labelledby', 'flow-owned-menu-trigger');
    const menuItem = document.createElement('button');
    menuItem.setAttribute('role', 'menuitem');
    menu.append(menuItem);
    document.body.append(menu);
    try {
      menuItem.focus();
      await deliverMeasurements(wrapper, 320, 500);
      await nextTick();
      expect(document.activeElement).toBe(wrapper.get('[data-testid="compact-core"]').element);
    } finally {
      menu.remove();
    }
  });

  it('does not take focus from a teleported menu owned by an unrelated trigger', async () => {
    const { wrapper } = mountFlow(true, document.body);
    await deliverMeasurements(wrapper, 900, 500);
    const externalTrigger = document.createElement('button');
    externalTrigger.id = 'unrelated-menu-trigger';
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-labelledby', externalTrigger.id);
    const menuItem = document.createElement('button');
    menuItem.setAttribute('role', 'menuitem');
    menu.append(menuItem);
    document.body.append(externalTrigger, menu);
    try {
      menuItem.focus();
      await deliverMeasurements(wrapper, 320, 500);
      await nextTick();
      expect(document.activeElement).toBe(menuItem);
    } finally {
      externalTrigger.remove();
      menu.remove();
    }
  });
});
