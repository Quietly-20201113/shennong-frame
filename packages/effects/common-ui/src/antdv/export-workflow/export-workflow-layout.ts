const COMPACT_FIELD_LIMIT = 12;
const MEDIUM_FIELD_LIMIT = 24;
const COMPACT_WIDTH = 520;
const MEDIUM_WIDTH = 760;
const WIDE_WIDTH = 1000;
const TWO_COLUMNS = 2;
const THREE_COLUMNS = 3;
const MAX_COLUMNS = 4;

export function resolveExportWorkflowLayout(fieldCount: number) {
  const columnLimit = Math.max(fieldCount, 1);
  return {
    fieldColumns: {
      '--sn-export-columns-two': Math.min(columnLimit, TWO_COLUMNS),
      '--sn-export-columns-three': Math.min(columnLimit, THREE_COLUMNS),
      '--sn-export-columns-four': Math.min(columnLimit, MAX_COLUMNS),
    },
    width: fieldCount <= COMPACT_FIELD_LIMIT
      ? COMPACT_WIDTH : fieldCount <= MEDIUM_FIELD_LIMIT ? MEDIUM_WIDTH : WIDE_WIDTH,
  };
}
