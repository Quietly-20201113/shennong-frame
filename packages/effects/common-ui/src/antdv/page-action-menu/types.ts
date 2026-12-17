import type { ShennongOperationAction } from '../operation-overflow';

export interface ShennongPageActionGroup {
  actions: ShennongOperationAction[];
  headerTone?: 'muted';
  key: string;
  label: string;
}

export interface ShennongPageActionMenuProps {
  disabled?: boolean;
  groups: ShennongPageActionGroup[];
  keyboardNavigation?: boolean;
  label?: string;
  loading?: boolean;
  readable?: boolean;
}
