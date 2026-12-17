import type { ComputedRef, InjectionKey } from 'vue';
import type { ShennongFormGridProps } from './types';

export const FORM_GRID_COLUMNS: InjectionKey<ComputedRef<number>> = Symbol('form-grid-columns');
export const DEFAULT_FORM_GRID = { columnGap: 16, maxColumns: 2, minFieldWidth: 320, rowGap: 0 };

export function resolveFormGridColumns(width: number, options: Required<Pick<ShennongFormGridProps, 'columnGap' | 'maxColumns' | 'minFieldWidth' | 'rowGap'>>) {
  if (!Number.isFinite(width) || width < 0) throw new RangeError('Form container width must be finite and non-negative');
  if (!Number.isFinite(options.minFieldWidth) || options.minFieldWidth <= 0) throw new RangeError('minFieldWidth must be positive');
  if (!Number.isInteger(options.maxColumns) || options.maxColumns < 1) throw new RangeError('maxColumns must be a positive integer');
  for (const gap of [options.columnGap, options.rowGap]) {
    if (!Number.isFinite(gap) || gap < 0) throw new RangeError('Form gaps must be finite and non-negative');
  }
  return Math.max(1, Math.min(options.maxColumns, Math.floor((width + options.columnGap) / (options.minFieldWidth + options.columnGap))));
}

export function resolveFormGridSpan(span: number | 'full', columns: number) {
  if (span === 'full') return columns;
  if (!Number.isInteger(span) || span < 1) throw new RangeError('Form field span must be a positive integer or full');
  return Math.min(span, columns);
}
