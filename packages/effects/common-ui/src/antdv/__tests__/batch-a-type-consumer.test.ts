import { describe, expect, it } from 'vitest';

import type {
  ShennongColumnSettingsProps,
  ShennongDataDialogBodyProps,
  ShennongExportField,
  ShennongExportWorkflowProps,
  ShennongOperationAction,
  ShennongOperationOverflowProps,
  ShennongPageActionGroup,
  ShennongPageActionMenuProps,
  ShennongQueryToolbarProps,
  ShennongTableColumnMeta,
} from '../index';
import {
  createShennongDatePresets,
  getDefaultVisibleColumnKeys,
  normalizeShennongTableSort,
} from '../index';

describe('antdv batch A public contract', () => {
  it('exposes business-neutral types and pure helpers', () => {
    const columns: ShennongTableColumnMeta[] = [
      { column: {}, key: 'name', title: '名称' },
    ];
    const fields: ShennongExportField[] = [{ key: 'name', label: '名称' }];
    const actions: ShennongOperationAction[] = [{ key: 'view', label: '查看' }];
    const actionGroups: ShennongPageActionGroup[] = [
      { actions, key: 'page', label: '页面操作' },
    ];
    const componentProps: [
      ShennongColumnSettingsProps,
      ShennongDataDialogBodyProps,
      ShennongExportWorkflowProps,
      ShennongOperationOverflowProps,
      ShennongPageActionMenuProps,
      ShennongQueryToolbarProps,
    ] = [
      { columns, modelValue: ['name'] },
      {},
      {
        fields,
        open: false,
        run: async () => ({ blob: new Blob() }),
      },
      { actions },
      { groups: actionGroups },
      {},
    ];

    expect(getDefaultVisibleColumnKeys(columns)).toEqual(['name']);
    expect(fields[0]?.key).toBe('name');
    expect(actions[0]?.key).toBe('view');
    expect(componentProps).toHaveLength(6);
    expect(createShennongDatePresets(new Date(2026, 9, 1))).toHaveLength(6);
    expect(
      normalizeShennongTableSort({ columnKey: 'name', order: 'descend' }),
    ).toEqual({ field: 'name', order: 'desc' });
  });
});
