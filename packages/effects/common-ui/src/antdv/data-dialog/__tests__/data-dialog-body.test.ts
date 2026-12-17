import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import DataDialogBody from '../data-dialog-body.vue';

describe('ShennongDataDialogBody', () => {
  it('owns one scrollable body and keeps footer outside it', () => {
    const wrapper = mount(DataDialogBody, {
      slots: {
        default: '<table><tbody><tr><td>内容</td></tr></tbody></table>',
        footer: '<button>保存</button>',
      },
    });

    expect(wrapper.findAll('.sn-data-dialog-body__scroll')).toHaveLength(1);
    expect(wrapper.get('.sn-data-dialog-body__scroll').text()).toContain(
      '内容',
    );
    expect(wrapper.get('.sn-data-dialog-body__footer').text()).toBe('保存');
  });
});
