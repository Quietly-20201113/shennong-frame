import type {
  ShennongColumnSettingItem,
  ShennongTableColumnMeta,
} from './types';

export interface ShennongColumnPreferenceStorage {
  getItem(key: string): null | string;
  setItem(key: string, value: string): void;
}

export function getPermittedTableColumns<
  Column extends ShennongColumnSettingItem,
>(columns: Column[]) {
  return columns.filter((column) => column.isPermitted !== false);
}

export function getDefaultVisibleColumnKeys<
  Column extends ShennongColumnSettingItem,
>(columns: Column[]) {
  return getPermittedTableColumns(columns)
    .filter((column) => column.required || column.defaultVisible !== false)
    .map((column) => column.key);
}

export function normalizeVisibleColumnKeys<
  Column extends ShennongColumnSettingItem,
>(columns: Column[], visibleKeys: string[]) {
  const permittedColumns = getPermittedTableColumns(columns);
  const permittedKeys = new Set(permittedColumns.map((column) => column.key));
  const normalizedKeys = visibleKeys.filter((key) => permittedKeys.has(key));

  for (const column of permittedColumns) {
    if (column.required && !normalizedKeys.includes(column.key)) {
      normalizedKeys.push(column.key);
    }
  }

  return normalizedKeys;
}

export function resolveVisibleTableColumns<RecordType>(
  columns: ShennongTableColumnMeta<RecordType>[],
  visibleKeys: string[],
) {
  const normalizedKeys = new Set(
    normalizeVisibleColumnKeys(columns, visibleKeys),
  );
  return getPermittedTableColumns(columns)
    .filter((column) => normalizedKeys.has(column.key))
    .map((column) => column.column);
}

export function readColumnPreference(
  storage: ShennongColumnPreferenceStorage,
  storageKey: string,
) {
  try {
    const storedValue = storage.getItem(storageKey);
    const parsedValue: unknown = storedValue ? JSON.parse(storedValue) : [];
    return Array.isArray(parsedValue)
      ? parsedValue.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function writeColumnPreference(
  storage: ShennongColumnPreferenceStorage,
  storageKey: string,
  visibleKeys: string[],
) {
  storage.setItem(storageKey, JSON.stringify(visibleKeys));
}
