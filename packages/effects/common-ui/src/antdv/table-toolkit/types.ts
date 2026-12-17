import type { TableColumnType } from 'ant-design-vue';

export interface ShennongColumnSettingItem {
  defaultVisible?: boolean;
  isPermitted?: boolean;
  key: string;
  required?: boolean;
  title: string;
}

export interface ShennongTableColumnMeta<
  RecordType = unknown,
> extends ShennongColumnSettingItem {
  column: TableColumnType<RecordType>;
}

export interface ShennongServerSort {
  field: string;
  order: 'asc' | 'desc';
}

export interface ShennongAntSorterLike {
  columnKey?: string | number;
  field?: readonly (number | string)[] | number | string;
  order?: 'ascend' | 'descend' | null;
}

export interface ShennongColumnSettingsProps {
  columns: ShennongColumnSettingItem[];
  modelValue: string[];
  open?: boolean;
  showTrigger?: boolean;
  title?: string;
}
