import { mount } from '@vue/test-utils';
import { h } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShennongFormGrid } from '../../../form-layout';
import ReadonlyDetailGroup from '../readonly-detail-group.vue';
import ReadonlyDetail from '../readonly-detail.vue';

const wrappers: ReturnType<typeof mount>[] = [];
afterEach(() => { wrappers.forEach(wrapper => wrapper.unmount()); wrappers.length = 0; vi.unstubAllGlobals(); });

describe('explicit document detail layout', () => {
  it('provides a semantic group for special readonly content without form controls or events', () => {
    const wrapper = mount(ReadonlyDetailGroup, { props: { title: '关联资料' }, slots: { default: () => h('p', '完整分录') } });
    wrappers.push(wrapper);
    expect(wrapper.get('h3').text()).toBe('关联资料');
    expect(wrapper.get('.sn-readonly-detail-group__body').text()).toBe('完整分录');
    expect(wrapper.find('input, select, [disabled]').exists()).toBe(false);
    expect(wrapper.emitted()).toEqual({});
  });
  it('applies caller field layouts per group and renders audit content after the complete body', () => {
    vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} unobserve() {} });
    const wrapper = mount(ReadonlyDetail, {
      props: {
        recordKey: 'record', appearance: 'reading', layout: 'document', fieldLayout: { maxColumns: 3, minFieldWidth: 320 },
        sections: [
          { key: 'base', kind: 'fields', fields: [{ key: 'zero', label: '数量', value: 0 }] },
          { key: 'address', kind: 'fields', fieldLayout: { maxColumns: 1 }, fields: [{ key: 'address', label: '完整地址', value: '长地址', span: 'full' }] },
        ],
      },
      slots: { default: () => h('div', '关联分录'), footer: () => h('div', '操作记录') },
    });
    wrappers.push(wrapper);
    expect(wrapper.classes()).toContain('sn-readonly-detail--document');
    const grids = wrapper.findAllComponents(ShennongFormGrid);
    expect(grids.map(grid => grid.props('maxColumns'))).toEqual([3, 1]);
    expect(grids.map(grid => grid.props('minFieldWidth'))).toEqual([320, 320]);
    expect(wrapper.text()).toContain('数量0');
    expect(wrapper.get('.sn-readonly-detail__content').element.compareDocumentPosition(wrapper.get('.sn-readonly-detail__footer').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps legacy layout and old reading default consumers unchanged without opt-in', () => {
    vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} unobserve() {} });
    for (const appearance of ['legacy', 'reading'] as const) {
      const wrapper = mount(ReadonlyDetail, { props: { recordKey: appearance, appearance, sections: [] } });
      wrappers.push(wrapper);
      expect(wrapper.classes()).not.toContain('sn-readonly-detail--document');
      expect(wrapper.find('.sn-readonly-detail__footer').exists()).toBe(false);
    }
  });
});
