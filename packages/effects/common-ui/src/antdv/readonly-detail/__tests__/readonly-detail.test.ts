import type { ShennongReadonlyDetailSection } from '../types';

import { mount } from '@vue/test-utils';
import { h, nextTick } from 'vue';

import { Pagination } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ReadonlyDetail from '../readonly-detail.vue';

const wrappers: ReturnType<typeof mount>[] = [];
const observers = new Map<Element, ResizeObserverCallback>();
class TestResizeObserver {
  constructor(private callback: ResizeObserverCallback) {}
  disconnect() {
    for (const [element, callback] of observers)
      if (callback === this.callback) observers.delete(element);
  }
  observe(element: Element) {
    observers.set(element, this.callback);
  }
  unobserve(element: Element) {
    observers.delete(element);
  }
}

function createSections(
  pagination?: false | { pageSize: number; showSizeChanger?: boolean },
): ShennongReadonlyDetailSection[] {
  return [
    {
      kind: 'fields',
      key: 'main',
      title: '基本内容',
      fields: [
        { key: 'zero', label: '零值', value: 0 },
        { key: 'empty', label: '空串', value: '' },
        { key: 'null', label: '空值', value: null, span: 2 },
        { key: 'missing', label: '未定义', value: undefined },
        {
          key: 'notes',
          label: '说明',
          value: '第一行\n第二行',
          display: 'multiline',
          span: 'full',
        },
      ],
    },
    {
      kind: 'table',
      key: 'entries',
      title: '分录',
      columns: [
        { key: 'name', title: '名称' },
        { key: 'amount', title: '数量', width: 240 },
      ],
      rows: [
        { key: 'first', cells: { name: '第一条', amount: 0 } },
        { key: 'second', cells: { name: '第二条', amount: 7 } },
        { key: 'last', cells: { name: '最后一条', amount: null } },
      ],
      pagination,
    },
  ];
}

function render(sections = createSections(), options = {}) {
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  const wrapper = mount(ReadonlyDetail, {
    props: { recordKey: 'one', sections },
    ...options,
  });
  wrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  wrappers.forEach((wrapper) => wrapper.unmount());
  wrappers.length = 0;
  observers.clear();
  vi.unstubAllGlobals();
});

describe('ShennongReadonlyDetail', () => {
  it('declares required runtime props and the parameterless retry event', () => {
    expect(ReadonlyDetail.props).toMatchObject({
      recordKey: { required: true }, sections: { required: true },
      loading: { default: false }, error: { default: '' }, emptyText: { default: '' },
    });
    expect(ReadonlyDetail.emits).toEqual(['retry']);
  });

  it('preserves empty cell strings and undefined cell values when emptyText is provided', () => {
    const sections = createSections();
    if (sections[1]?.kind === 'table') sections[1].rows = [
      { key: 'empty', cells: { name: '', amount: undefined } },
      { key: 'null', cells: { name: null, amount: 0 } },
    ];
    const wrapper = render(sections, { props: { recordKey: 'empty', sections, emptyText: '未提供' } });
    expect(wrapper.findAll('td').map((cell) => cell.text())).toEqual(['', '未提供', '未提供', '0']);
  });
  it('preserves section, field, column and distinct row order and all rows by default', () => {
    const wrapper = render();
    expect(wrapper.findAll('h3').map((node) => node.text())).toEqual([
      '基本内容',
      '分录',
    ]);
    expect(wrapper.findAll('dt').map((node) => node.text())).toEqual([
      '零值',
      '空串',
      '空值',
      '未定义',
      '说明',
    ]);
    expect(wrapper.findAll('th').map((node) => node.text())).toEqual([
      '名称',
      '数量',
    ]);
    expect(wrapper.findAll('tbody tr').map((node) => node.text())).toEqual([
      '第一条0',
      '第二条7',
      '最后一条',
    ]);
    expect(wrapper.findComponent(Pagination).exists()).toBe(false);
  });

  it('renders zero, empty strings, null and undefined without coercion', () => {
    const wrapper = render();
    expect(wrapper.findAll('dd').map((node) => node.text())).toEqual([
      '0',
      '',
      '',
      '',
      '第一行\n第二行',
    ]);
    expect(wrapper.get('.sn-readonly-detail__multiline').text()).toBe(
      '第一行\n第二行',
    );
  });

  it('uses emptyText only for nullish values in fields and cells', () => {
    const wrapper = render(createSections(), {
      props: { recordKey: 0, sections: createSections(), emptyText: '—' },
    });
    expect(wrapper.findAll('dd').map((node) => node.text())).toEqual([
      '0',
      '',
      '—',
      '—',
      '第一行\n第二行',
    ]);
    expect(wrapper.findAll('tbody tr')[2]?.text()).toBe('最后一条—');
  });

  it('allows reaching the final row with real local pagination and resets on record change', async () => {
    const wrapper = render(createSections({ pageSize: 2 }));
    expect(wrapper.findAll('tbody tr')).toHaveLength(2);
    await wrapper.get('.ant-pagination-item-2').trigger('click');
    expect(wrapper.get('tbody').text()).toBe('最后一条');
    const nextSections = createSections({ pageSize: 2 });
    if (nextSections[1]?.kind === 'table')
      nextSections[1].rows = [
        { key: 'different', cells: { name: '新记录', amount: 12 } },
        ...nextSections[1].rows,
      ];
    await wrapper.setProps({ recordKey: 'two', sections: nextSections });
    expect(wrapper.get('tbody').text()).toContain('新记录12');
    expect(wrapper.get('.ant-pagination-item-active').text()).toBe('1');
  });

  it('clamps the current page after rows shrink and resets when page size changes', async () => {
    const wrapper = render(
      createSections({ pageSize: 1, showSizeChanger: true }),
    );
    await wrapper.get('.ant-pagination-item-3').trigger('click');
    expect(wrapper.get('tbody').text()).toBe('最后一条');
    const sections = createSections({ pageSize: 1 });
    if (sections[1]?.kind === 'table')
      sections[1].rows = sections[1].rows.slice(0, 1);
    await wrapper.setProps({ sections });
    expect(wrapper.get('tbody').text()).toBe('第一条0');
    await wrapper.setProps({ sections: createSections({ pageSize: 2 }) });
    expect(wrapper.findAll('tbody tr')).toHaveLength(2);
  });

  it('hides old contents while loading or failed and emits retry only on a user action', async () => {
    const wrapper = render();
    await wrapper.setProps({ loading: true, error: '读取失败' });
    expect(wrapper.find('table').exists()).toBe(false);
    expect(wrapper.find('dd').exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe('加载中');
    await wrapper.setProps({ loading: false });
    expect(wrapper.text()).toContain('读取失败');
    expect(wrapper.find('table').exists()).toBe(false);
    expect(wrapper.emitted('retry')).toBeUndefined();
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('retry')).toEqual([[]]);
    await nextTick();
    expect(wrapper.emitted('retry')).toHaveLength(1);
    await wrapper.setProps({ error: '' });
    expect(wrapper.get('tbody').text()).toContain('第二条7');
  });

  it('keeps default text for fields/cells not handled by conditional slots', () => {
    const wrapper = render(createSections(), {
      slots: {
        field: ({ field, value }: { field: { key: string }; value: unknown }) =>
          field.key === 'zero'
            ? h('a', { href: '#value' }, `数量${value}`)
            : undefined,
        cell: ({
          column,
          row,
          value,
        }: {
          column: { key: string };
          row: { key: string };
          value: unknown;
        }) =>
          column.key === 'name' && row.key === 'first'
            ? h('strong', String(value))
            : undefined,
        'section-footer': ({ section }: { section: { key: string } }) =>
          h('p', `说明:${section.key}`),
      },
    });
    expect(wrapper.get('a').text()).toBe('数量0');
    expect(wrapper.get('strong').text()).toBe('第一条');
    expect(wrapper.get('tbody').text()).toContain('第二条7');
    expect(wrapper.get('.sn-readonly-detail__multiline').text()).toBe(
      '第一行\n第二行',
    );
    expect(wrapper.findAll('p').map((node) => node.text())).toEqual([
      '说明:main',
      '说明:entries',
    ]);
  });

  it('accepts deeply frozen input without modifying it during pagination and record switching', async () => {
    const sections = createSections({ pageSize: 1 });
    function freeze(value: unknown) {
      if (value && typeof value === 'object') {
        Object.values(value).forEach((child) => freeze(child));
        Object.freeze(value);
      }
    }
    const before = JSON.stringify(sections);
    freeze(sections);
    const wrapper = render(sections);
    await wrapper.get('.ant-pagination-item-3').trigger('click');
    await wrapper.setProps({ recordKey: 'other' });
    expect(JSON.stringify(sections)).toBe(before);
    expect(wrapper.get('tbody').text()).toBe('第一条0');
    expect(Object.keys(wrapper.emitted())).not.toContain('update:sections');
  });

  it('reuses actual content-box columns, clamps spans and releases observers', async () => {
    const wrapper = render();
    await nextTick();
    const grid = wrapper.get('.sn-form-grid').element;
    const callback = observers.get(grid);
    expect(callback).toBeDefined();
    function resize(width: number) {
      callback!(
        [{ contentRect: { width } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    }
    resize(1000);
    await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe(
      '2',
    );
    resize(320);
    await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe(
      '1',
    );
    expect(
      wrapper
        .findAll('.sn-form-grid-item')
        .every((item) => item.attributes('style')?.includes('span 1')),
    ).toBe(true);
    resize(1000);
    await nextTick();
    expect(wrapper.get('.sn-form-grid').attributes('data-form-columns')).toBe(
      '2',
    );
    wrapper.unmount();
    expect(observers.has(grid)).toBe(false);
  });

  it('escapes text and provides keyboard focus to the wide table region', () => {
    const sections = createSections();
    if (sections[0]?.kind === 'fields')
      sections[0].fields = [
        { key: 'unsafe', label: '原文', value: '<img src=x onerror=alert(1)>' },
      ];
    const wrapper = render(sections);
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.get('dd').text()).toBe('<img src=x onerror=alert(1)>');
    expect(wrapper.get('[role="region"]').attributes('tabindex')).toBe('0');
  });
});
