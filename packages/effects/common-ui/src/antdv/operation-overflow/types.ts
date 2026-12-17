export interface ShennongOperationAction {
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
  key: string;
  label: string;
}

export interface ShennongOperationOverflowProps {
  actions: ShennongOperationAction[];
  disabled?: boolean;
  loading?: boolean;
  maxPrimary?: number;
  moreLabel?: string;
  rowActions?: boolean;
}
