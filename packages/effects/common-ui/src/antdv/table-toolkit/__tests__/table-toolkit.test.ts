import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import ColumnSettings from '../column-settings.vue';

vi.mock('ant-design-vue', () => ({
  Button: {
    emits: ['click'],
    props: ['disabled', 'type'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Checkbox: {
    emits: ['change'],
    inheritAttrs: false,
    props: ['checked', 'disabled'],
    template: '<label><input v-bind="$attrs" type="checkbox" :checked="checked" :disabled="disabled" @change="$emit(\'change\', $event)" /><slot /></label>',
  },
  Modal: {
    emits: ['cancel'],
    props: ['open', 'title'],
    template: '<section v-if="open"><h2>{{ title }}</h2><slot /><slot name="footer" /></section>',
  },
}));

import {
  getDefaultVisibleColumnKeys,
  normalizeShennongTableSort,
  normalizeVisibleColumnKeys,
  readColumnPreference,
  resolveVisibleTableColumns,
  writeColumnPreference,
} from '../index';

const columns = [
  {
    column: { dataIndex: 'name' },
    key: 'name',
    required: true,
    title: '名称',
  },
  {
    column: { dataIndex: 'amount' },
    defaultVisible: true,
    key: 'amount',
    title: '金额',
  },
  {
    column: { dataIndex: 'remark' },
    defaultVisible: false,
    key: 'remark',
    title: '备注',
  },
  {
    column: { dataIndex: 'secret' },
    isPermitted: false,
    key: 'secret',
    title: '内部字段',
  },
];

describe('table toolkit', () => {
  it('keeps required defaults and removes unpermitted columns', () => {
    expect(getDefaultVisibleColumnKeys(columns)).toEqual(['name', 'amount']);
    expect(normalizeVisibleColumnKeys(columns, ['remark', 'secret'])).toEqual([
      'remark',
      'name',
    ]);
    expect(
      resolveVisibleTableColumns(columns, ['amount']).map(
        (item) => item.dataIndex,
      ),
    ).toEqual(['name', 'amount']);
  });

  it('maps active Ant sort and clears inactive sort', () => {
    expect(
      normalizeShennongTableSort({ field: 'amount', order: 'ascend' }),
    ).toEqual({ field: 'amount', order: 'asc' });
    expect(
      normalizeShennongTableSort([{ field: 'name', order: null }]),
    ).toBeUndefined();
    expect(
      normalizeShennongTableSort({
        columnKey: 'organization',
        field: ['organization', 'name'],
        order: 'descend',
      }),
    ).toEqual({ field: 'organization', order: 'desc' });
    expect(
      normalizeShennongTableSort({
        field: ['formObj', 'createTime'],
        order: 'ascend',
      }),
    ).toEqual({ field: 'formObj.createTime', order: 'asc' });
  });

  it('reads and writes only explicit preference storage', () => {
    const storage = {
      getItem: vi.fn(() => '["amount",2]'),
      setItem: vi.fn(),
    };
    expect(readColumnPreference(storage, 'columns')).toEqual(['amount']);
    writeColumnPreference(storage, 'columns', ['name']);
    expect(storage.setItem).toHaveBeenCalledWith('columns', '["name"]');
  });

  it('keeps field changes as a draft until the user confirms', async () => {
    const wrapper = mount(ColumnSettings, {
      props: {
        columns,
        modelValue: ['name', 'amount'],
        open: true,
        'onUpdate:open': (open: boolean) => wrapper.setProps({ open }),
      },
    });

    await wrapper.get('[data-column-key="remark"]').setValue(true);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();

    await wrapper.get('[data-testid="confirm-columns"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual([
      'name',
      'amount',
      'remark',
    ]);
  });

  it('discards draft field changes when the user cancels', async () => {
    const wrapper = mount(ColumnSettings, {
      props: {
        columns,
        modelValue: ['name', 'amount'],
        open: true,
      },
    });

    await wrapper.get('[data-column-key="remark"]').setValue(true);
    await wrapper.get('[data-testid="cancel-columns"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });
});
