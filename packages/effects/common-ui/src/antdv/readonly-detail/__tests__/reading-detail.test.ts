import type { ShennongReadonlyDetailSection } from '../types';

import { mount } from '@vue/test-utils';
import { h } from 'vue';

import { ConfigProvider, theme } from 'ant-design-vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ReadonlyDetail from '../readonly-detail.vue';

const wrappers: ReturnType<typeof mount>[] = [];
const sections: ShennongReadonlyDetailSection[] = [
  { key: 'identity', kind: 'fields', title: '基本资料', fields: [
    { key: 'name', label: '名称', value: '示例客户' },
    { key: 'zero', label: '额度', value: 0 },
    { key: 'empty', label: '说明', value: '' },
  ] },
  { key: 'entries', kind: 'table', title: '关联记录', columns: [
    { key: 'name', title: '名称', width: 240 },
    { key: 'amount', title: '金额', align: 'end' },
    { key: 'actions', title: '操作', width: 120, fixed: 'right' },
  ], rows: [{ key: 'first', cells: { name: '第一条', amount: 0, actions: '查看' } }] },
];

function render(props = {}) {
  vi.stubGlobal('ResizeObserver', class {
    disconnect() {}
    observe() {}
    unobserve() {}
  });
  const wrapper = mount(ReadonlyDetail, {
    props: { recordKey: 'record', sections, ...props },
  });
  wrappers.push(wrapper);
  return wrapper;
}

afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount());
  wrappers.length = 0;
  vi.unstubAllGlobals();
});

describe('explicit reading detail adoption', () => {
  it('adds caller-chosen mobile summaries without mounting cell slots twice or dropping complete values', async () => {
    const table = sections[1]!;
    if (table.kind !== 'table') throw new Error('Missing table control');
    const cell = vi.fn(({ value }) => h('span', String(value)));
    const wrapper = mount(ReadonlyDetail, { props: { recordKey: 'cards', appearance: 'reading', sections: [{ ...table, mobileSummaryKeys: ['name', 'amount'] }] }, slots: { cell } });
    wrappers.push(wrapper);
    expect(wrapper.findAll('.sn-readonly-detail__row-summary')).toHaveLength(1);
    expect(wrapper.get('.sn-readonly-detail__row-summary').text()).toContain('名称第一条金额0');
    expect(wrapper.findAll('.sn-readonly-detail__data-row td').map(node => node.text())).toEqual(['第一条', '0', '查看']);
    expect(cell).toHaveBeenCalledTimes(3);
    await wrapper.get('button[aria-expanded]').trigger('click');
    expect(wrapper.get('.sn-readonly-detail__data-row').attributes('data-expanded')).toBe('true');
    await wrapper.setProps({ recordKey: 'other' });
    expect(wrapper.get('.sn-readonly-detail__data-row').attributes('data-expanded')).toBe('false');
    expect(table).not.toHaveProperty('mobileSummaryKeys');
  });
  it('keeps legacy consumers out of the new layout by default', () => {
    const wrapper = render();
    expect(wrapper.classes()).not.toContain('sn-readonly-detail--reading');
    expect(wrapper.find('.sn-readonly-detail__header').exists()).toBe(false);
    expect(wrapper.find('nav').exists()).toBe(false);
    expect(wrapper.findAll('dd').map(node => node.text())).toEqual(['示例客户', '0', '']);
  });

  it('shows explicit title, status and summary while preserving fields and zero values', () => {
    const wrapper = render({ appearance: 'reading', title: '客户详情', description: 'KH001', status: '已启用', summary: [{ key: 'amount', label: '余额', value: 0 }] });
    expect(wrapper.classes()).toContain('sn-readonly-detail--reading');
    expect(wrapper.get('h2').text()).toBe('客户详情');
    expect(wrapper.get('.sn-readonly-detail__status').text()).toBe('已启用');
    expect(wrapper.get('.sn-readonly-detail__summary').text()).toContain('余额0');
    expect(wrapper.findAll('.sn-readonly-detail__field dd').map(node => node.text())).toEqual(['示例客户', '0', '']);
    expect(wrapper.find('input, select, textarea, [disabled]').exists()).toBe(false);
    expect(wrapper.emitted()).toEqual({});
  });

  it('provides optional in-record section navigation without inventing field groups', () => {
    const wrapper = render({ appearance: 'reading', showSectionNavigation: true });
    expect(wrapper.get('nav').text()).toBe('基本资料关联记录');
    expect(wrapper.findAll('h3').map(node => node.text())).toEqual(['基本资料', '关联记录']);
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
  });

  it('keeps consumer tabs in the same reading body instead of nesting scroll containers', () => {
    const wrapper = render({ appearance: 'reading' });
    wrapper.unmount();
    const withNavigation = mount(ReadonlyDetail, { props: { recordKey: 'tabs', sections, appearance: 'reading' }, slots: { navigation: () => h('div', { role: 'tablist' }, '客户 地址 银行') } });
    wrappers.push(withNavigation);
    expect(withNavigation.get('[role="tablist"]').text()).toBe('客户 地址 银行');
    expect(withNavigation.findAll('.sn-data-dialog-body')).toHaveLength(1);
    expect(withNavigation.findAll('.sn-readonly-detail__field dd')).toHaveLength(3);
  });

  it('keeps table alignment and fixing explicit without changing row identities or values', () => {
    const wrapper = render({ appearance: 'reading' });
    const header = wrapper.findAll('th');
    const cells = wrapper.findAll('td');
    expect(header[1]?.attributes('style')).toContain('text-align: end');
    expect(cells[1]?.attributes('style')).toContain('text-align: end');
    expect(header[2]?.attributes('style')).toContain('position: sticky');
    expect(cells[2]?.attributes('style')).toContain('position: sticky');
    expect(cells.map(node => node.text())).toEqual(['第一条', '0', '查看']);
  });

  it('does not leave stale summaries visible while a new record is loading or failed', async () => {
    const wrapper = render({ appearance: 'reading', title: '旧记录', summary: [{ key: 'amount', label: '金额', value: 12 }] });
    await wrapper.setProps({ recordKey: 'next', loading: true });
    expect(wrapper.text()).not.toContain('旧记录');
    expect(wrapper.text()).not.toContain('金额');
    await wrapper.setProps({ loading: false, error: '读取失败' });
    expect(wrapper.text()).toContain('读取失败');
    expect(wrapper.find('table').exists()).toBe(false);
    expect(wrapper.find('nav').exists()).toBe(false);
  });

  it('reads the installed Ant theme tokens reactively without styling legacy consumers', async () => {
    const legacy = render();
    expect(legacy.attributes('style') ?? '').not.toContain('--sn-detail-text');
    const provider = mount(ConfigProvider, {
      props: { theme: { algorithm: theme.defaultAlgorithm } },
      slots: { default: () => h(ReadonlyDetail, { recordKey: 'theme', sections, appearance: 'reading' }) },
    });
    wrappers.push(provider);
    const light = provider.get('.sn-readonly-detail--reading').attributes('style');
    expect(light).toContain('--sn-detail-label');
    await provider.setProps({ theme: { algorithm: theme.darkAlgorithm } });
    const dark = provider.get('.sn-readonly-detail--reading').attributes('style');
    expect(dark).toContain('--sn-detail-surface');
    expect(dark).not.toBe(light);
  });

  it('delegates scrolling only for explicitly embedded reading consumers', () => {
    const legacy = render({ scrollOwner: 'parent' });
    const embedded = render({ appearance: 'reading', scrollOwner: 'parent' });
    expect(legacy.attributes('data-scroll-owner')).toBeUndefined();
    expect(embedded.attributes('data-scroll-owner')).toBe('parent');
    expect(embedded.findAll('.sn-readonly-detail__field dd').map(node => node.text())).toEqual(['示例客户', '0', '']);
  });
});
