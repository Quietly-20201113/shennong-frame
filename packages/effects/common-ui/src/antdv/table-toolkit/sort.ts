import type { ShennongAntSorterLike, ShennongServerSort } from './types';

export function normalizeShennongTableSort(
  sorter: ShennongAntSorterLike | ShennongAntSorterLike[],
): ShennongServerSort | undefined {
  const activeSorter = (Array.isArray(sorter) ? sorter : [sorter]).find(
    (item) => item.order === 'ascend' || item.order === 'descend',
  );
  const field = activeSorter?.columnKey ?? activeSorter?.field;

  if (field === undefined || field === null || !activeSorter?.order) {
    return undefined;
  }

  return {
    field: Array.isArray(field)
      ? field.map((item) => String(item)).join('.')
      : String(field),
    order: activeSorter.order === 'ascend' ? 'asc' : 'desc',
  };
}
