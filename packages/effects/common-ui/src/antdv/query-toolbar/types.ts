import type { VNode } from 'vue';

export interface ShennongQueryToolbarProps {
  ariaLabel?: string;
  layout?: 'flow' | 'grouped';
}

export interface ShennongQueryToolbarActionScope {
  active: boolean;
}

export interface ShennongQueryToolbarSlots {
  'compact-actions'?: (scope: ShennongQueryToolbarActionScope) => VNode[];
  filters?: () => VNode[];
  'primary-actions'?: (scope: ShennongQueryToolbarActionScope) => VNode[];
  'secondary-actions'?: (scope: ShennongQueryToolbarActionScope) => VNode[];
}
