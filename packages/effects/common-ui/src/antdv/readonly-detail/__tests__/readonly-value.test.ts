import { mount } from '@vue/test-utils';
import { h } from 'vue';

import { Descriptions } from 'ant-design-vue';
import { describe, expect, it } from 'vitest';

import Detail from '../readonly-detail.vue';
import Value from '../readonly-value.vue';

describe('explicit readonly values', () => {
  it.each([[0, '0'], [false, '否'], [true, '是'], ['', '—'], [null, '—']])('preserves %s without disabled controls', (value, expected) => {
    const wrapper = mount(Value, { props: { value }, attrs: { disabled: true, onChange: () => { throw new Error('must not write'); } } });
    expect(wrapper.text()).toBe(expected);
    expect(wrapper.find('[disabled],input,select,textarea').exists()).toBe(false);
    expect(wrapper.emitted()).toEqual({});
    wrapper.unmount();
  });
  it('uses caller-owned dictionaries and preserves retired codes', () => {
    const wrapper = mount(Value, { props: { value: ['0', 2, 'retired'], options: [{ value: 0, label: '零级' }, { value: '2', label: '二级' }] } });
    expect(wrapper.text()).toBe('零级、二级、retired');
    wrapper.unmount();
  });
  it('keeps explicit display values and checked false ahead of raw ids', () => {
    const wrapper = mount(Value, { props: { value: 'private-id', displayValue: '业务名称', checked: false } });
    expect(wrapper.text()).toBe('业务名称');
    wrapper.unmount();
    const checked = mount(Value, { props: { checked: false } });
    expect(checked.text()).toBe('否');
    checked.unmount();
  });
  it('keeps specialized content opt-in without replacing field or legacy contracts', () => {
    const slots = { default: () => h(Descriptions, {}, { default: () => h(Descriptions.Item, { label: '金额' }, () => '0') }) };
    const reading = mount(Detail, { props: { recordKey: 'r', sections: [], appearance: 'reading', scrollOwner: 'parent' }, slots });
    expect(reading.get('.ant-descriptions-item-label').text()).toBe('金额');
    expect(reading.get('.ant-descriptions-item-content').text()).toBe('0');
    expect(reading.find('input').exists()).toBe(false);
    const legacy = mount(Detail, { props: { recordKey: 'r', sections: [] }, slots });
    expect(legacy.find('.ant-descriptions').exists()).toBe(false);
    reading.unmount(); legacy.unmount();
  });
});
