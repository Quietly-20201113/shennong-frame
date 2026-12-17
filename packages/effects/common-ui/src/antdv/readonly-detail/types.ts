import type { ShennongFormGridProps } from '../../form-layout';

export type ShennongReadonlyDetailValue = null | number | string | undefined;
export type ShennongReadonlyDetailFieldLayout = Pick<ShennongFormGridProps, 'columnGap' | 'maxColumns' | 'minFieldWidth' | 'rowGap'>;

export interface ShennongReadonlyDetailField {
  key: string;
  label: string;
  value: ShennongReadonlyDetailValue;
  display?: 'multiline' | 'text';
  span?: 1 | 2 | 'full';
}

export interface ShennongReadonlyDetailColumn {
  key: string;
  title: string;
  width?: number;
  align?: 'center' | 'end' | 'start';
  fixed?: 'right';
}

export interface ShennongReadonlyDetailRow {
  key: number | string;
  cells: Readonly<Record<string, ShennongReadonlyDetailValue>>;
}

export type ShennongReadonlyDetailSection =
  | {
      columns: readonly ShennongReadonlyDetailColumn[];
      key: string;
      kind: 'table';
      mobileSummaryKeys?: readonly string[];
      pagination?: false | { pageSize: number; showSizeChanger?: boolean };
      rows: readonly ShennongReadonlyDetailRow[];
      title?: string;
    }
  | {
      fieldLayout?: ShennongReadonlyDetailFieldLayout;
      fields: readonly ShennongReadonlyDetailField[];
      key: string;
      kind: 'fields';
      title?: string;
    };

export interface ShennongReadonlyDetailProps {
  recordKey: number | string;
  sections: readonly ShennongReadonlyDetailSection[];
  appearance?: 'legacy' | 'reading';
  layout?: 'document' | 'embedded';
  fieldLayout?: ShennongReadonlyDetailFieldLayout;
  title?: string;
  description?: string;
  status?: string;
  summary?: readonly ShennongReadonlyDetailField[];
  showSectionNavigation?: boolean;
  scrollOwner?: 'parent' | 'self';
  loading?: boolean;
  error?: string;
  emptyText?: string;
}

export interface ShennongReadonlyDetailFieldSlotProps {
  section: Extract<ShennongReadonlyDetailSection, { kind: 'fields' }>;
  field: ShennongReadonlyDetailField;
  value: ShennongReadonlyDetailValue;
}

export interface ShennongReadonlyDetailCellSlotProps {
  section: Extract<ShennongReadonlyDetailSection, { kind: 'table' }>;
  column: ShennongReadonlyDetailColumn;
  row: ShennongReadonlyDetailRow;
  value: ShennongReadonlyDetailValue;
}

export interface ShennongReadonlyDetailSectionFooterSlotProps {
  section: ShennongReadonlyDetailSection;
}

export interface ShennongReadonlyDetailSlots {
  default?: () => unknown;
  actions?: () => unknown;
  navigation?: () => unknown;
  footer?: () => unknown;
  field?: (props: ShennongReadonlyDetailFieldSlotProps) => unknown;
  cell?: (props: ShennongReadonlyDetailCellSlotProps) => unknown;
  'section-footer'?: (
    props: ShennongReadonlyDetailSectionFooterSlotProps,
  ) => unknown;
}

export interface ShennongReadonlyDetailEmits {
  retry: [];
}
