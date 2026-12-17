import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import OperationOverflow from '../operation-overflow.vue';

vi.mock('ant-design-vue', () => ({
  Button: {
    name: 'Button',
    emits: ['click'],
    props: ['danger', 'disabled', 'type'],
    template:
      '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  Dropdown: {
    name: 'Dropdown',
    template: '<div><slot /><slot name="overlay" /></div>',
  },
  Menu: {
    name: 'Menu',
    emits: ['click'],
    props: ['items'],
    template:
      '<div><button v-for="item in items" :key="item.key" :disabled="item.disabled" @click="$emit(\'click\', { key: item.key })">{{ item.label }}</button></div>',
  },
}));

describe('ShennongOperationOverflow', () => {
  it.each(['disabled', 'loading'] as const)('blocks primary and already-open overflow callbacks when %s', async (state) => {
    const wrapper = mount(OperationOverflow, { props: { actions: [{ key: 'view', label: '查看' }, { key: 'remove', label: '删除' }], maxPrimary: 1 } });
    const primary = wrapper.findComponent({ name: 'Button' });
    const menu = wrapper.findComponent({ name: 'Menu' });
    await wrapper.setProps({ [state]: true });
    primary.vm.$emit('click');
    menu.vm.$emit('click', { key: 'remove' });
    expect(wrapper.emitted('execute')).toBeUndefined();
    await wrapper.setProps({ [state]: false });
    menu.vm.$emit('click', { key: 'remove' });
    expect(wrapper.emitted('execute')?.length).toBe(1);
    wrapper.unmount();
  });

  it('honors per-action loading without blocking another record action', async () => {
    const wrapper = mount(OperationOverflow, { props: { actions: [{ key: 'busy', label: '进行中', loading: true }, { key: 'other', label: '其他' }], maxPrimary: 1 } });
    wrapper.findComponent({ name: 'Button' }).vm.$emit('click');
    expect(wrapper.emitted('execute')).toBeUndefined();
    wrapper.findComponent({ name: 'Menu' }).vm.$emit('click', { key: 'other' });
    expect(wrapper.emitted('execute')?.[0]?.[0]).toMatchObject({ key: 'other' });
    wrapper.unmount();
  });

  it('keeps primary actions visible and sends remaining actions to more', async () => {
    const wrapper = mount(OperationOverflow, {
      props: {
        actions: [
          { key: 'view', label: '查看' },
          { key: 'edit', label: '编辑' },
          { danger: true, key: 'remove', label: '删除' },
        ],
        maxPrimary: 2,
      },
    });

    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([
      '查看',
      '编辑',
      '更多',
      '删除',
    ]);
    await wrapper.findAll('button')[3]?.trigger('click');
    expect(wrapper.emitted('execute')?.[0]?.[0]).toMatchObject({
      key: 'remove',
    });
  });

  it('does not execute disabled actions', async () => {
    const wrapper = mount(OperationOverflow, {
      props: {
        actions: [{ disabled: true, key: 'edit', label: '编辑' }],
      },
    });
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('execute')).toBeUndefined();
  });

  it.each([
    { count: 0, primary: [], overflow: [] },
    { count: 1, primary: ['详情'], overflow: [] },
    { count: 2, primary: ['详情', '反提交'], overflow: [] },
    { count: 3, primary: ['详情', '反提交', '审核'], overflow: [] },
    { count: 4, primary: ['详情', '反提交', '更多'], overflow: ['审核', '删除'] },
    { count: 5, primary: ['详情', '反提交', '更多'], overflow: ['审核', '删除', '导出'] },
  ])('uses three slots for $count row actions', ({ count, primary, overflow }) => {
    const actions = [
      { key: 'detail', label: '详情' },
      { key: 'withdraw', label: '反提交' },
      { key: 'approve', label: '审核' },
      { key: 'delete', label: '删除' },
      { key: 'export', label: '导出' },
    ];
    const wrapper = mount(OperationOverflow, {
      props: { actions: actions.slice(0, count), maxPrimary: 1, rowActions: true },
    });

    expect(wrapper.findAllComponents({ name: 'Button' }).map((button) => button.text())).toEqual(primary);
    const menu = wrapper.findComponent({ name: 'Menu' });
    if (overflow.length === 0) {
      expect(menu.exists()).toBe(false);
    } else {
      expect(menu.findAll('button').map((button) => button.text())).toEqual(overflow);
    }
    wrapper.unmount();
  });

  it('retains action state and identity when the row switches between three and four actions', async () => {
    const detail = { key: 'detail', label: '详情' };
    const edit = { key: 'edit', label: '编辑' };
    const approve = { key: 'approve', label: '审核', loading: true };
    const remove = { danger: true, disabled: true, key: 'delete', label: '删除' };
    const wrapper = mount(OperationOverflow, {
      props: { actions: [detail, edit, approve], rowActions: true },
    });

    const directApprove = wrapper.findAllComponents({ name: 'Button' })[2];
    expect(directApprove?.text()).toBe('审核');
    directApprove?.vm.$emit('click');
    await wrapper.setProps({ actions: [detail, edit, approve, remove] });
    const menu = wrapper.getComponent({ name: 'Menu' });
    expect(menu.props('items')).toEqual([
      { danger: undefined, disabled: true, key: 'approve', label: '审核' },
      { danger: true, disabled: true, key: 'delete', label: '删除' },
    ]);
    menu.vm.$emit('click', { key: 'approve' });
    menu.vm.$emit('click', { key: 'delete' });
    expect(wrapper.emitted('execute')).toBeUndefined();

    const readyApprove = { ...approve, loading: false };
    await wrapper.setProps({ actions: [detail, edit, readyApprove] });
    expect(wrapper.findComponent({ name: 'Menu' }).exists()).toBe(false);
    await wrapper.findAllComponents({ name: 'Button' })[2]?.trigger('click');
    expect(wrapper.emitted('execute')).toEqual([[readyApprove]]);
    wrapper.unmount();
  });
});
