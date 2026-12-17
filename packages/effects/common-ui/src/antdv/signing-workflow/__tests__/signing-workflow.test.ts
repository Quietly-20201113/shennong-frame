import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import SigningWorkflow from '../signing-workflow.vue';

vi.mock('ant-design-vue', () => ({
  Alert: {
    name: 'Alert',
    props: ['message'],
    template: '<p role="alert">{{ message }}</p>',
  },
  Form: { name: 'Form', template: '<form><slot /></form>' },
  FormItem: {
    name: 'FormItem',
    props: ['label'],
    template: '<label>{{ label }}<slot /></label>',
  },
  Select: {
    name: 'Select',
    emits: ['change', 'popupScroll', 'search'],
    props: ['disabled', 'loading', 'options', 'placeholder', 'value'],
    template: '<button type="button">{{ placeholder }}</button>',
  },
  Spin: { name: 'Spin', template: '<div><slot /></div>' },
}));

const roles = [
  {
    fieldPlacement: { key: 'review-field', keyword: 'review', label: '复核' },
    key: 'reviewer',
    label: '复核人',
    options: [{ label: '李四', value: 'user-2' }],
    order: 2,
  },
  {
    fieldPlacement: { key: 'apply-field', keyword: 'apply', label: '申请' },
    key: 'applicant',
    label: '申请人',
    options: [{ label: '张三', value: 'user-1' }],
    order: 1,
  },
];

describe('ShennongSigningWorkflow', () => {
  it('renders roles in business order and emits controlled selections', () => {
    const wrapper = mount(SigningWorkflow, {
      props: { modelValue: {}, roles },
    });
    const selects = wrapper.findAllComponents({ name: 'Select' });

    expect(wrapper.findAll('label').map((item) => item.text())).toEqual([
      '申请人请选择申请人',
      '复核人请选择复核人',
    ]);
    selects[0]?.vm.$emit('change', 'user-1');
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toEqual({
      applicant: 'user-1',
    });
  });

  it('forwards remote search and paging events with the role key', () => {
    const wrapper = mount(SigningWorkflow, {
      props: { modelValue: {}, roles },
    });
    const select = wrapper.findAllComponents({ name: 'Select' })[0];
    const event = new Event('scroll');

    select?.vm.$emit('search', '张');
    select?.vm.$emit('popupScroll', event);

    expect(wrapper.emitted('search')?.[0]).toEqual(['applicant', '张']);
    expect(wrapper.emitted('popupScroll')?.[0]).toEqual(['applicant', event]);
  });

  it('uses business-language progress and error messages', () => {
    const wrapper = mount(SigningWorkflow, {
      props: {
        errorMessage: '签署服务暂不可用',
        modelValue: {},
        roles,
        stage: 'submitting',
      },
    });

    expect(wrapper.get('[role="status"]').text()).toContain('正在创建签署任务');
    expect(wrapper.get('[role="alert"]').text()).toBe('签署服务暂不可用');
  });
});
