export type CsvScalar = string | number | boolean | null | undefined;

const CSV_BOM = '\uFEFF';
const CSV_ROW_SEPARATOR = '\r\n';
const NEGATIVE_NUMBER_PATTERN = /^-(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;
const LEADING_CONTROL_PATTERN = /^[\u0000-\u0020]*[\u0000-\u001F]/;
const FORMULA_PREFIX_PATTERN = /^[=+@-]/;

function quoteCsvCell(value: CsvScalar): string {
  const text = String(value ?? '');
  const trimmed = text.trimStart();
  // 表格软件会忽略前导空白；仅明确的负数文本允许保留数字语义。
  const isFormula = FORMULA_PREFIX_PATTERN.test(trimmed)
    && !NEGATIVE_NUMBER_PATTERN.test(trimmed);
  const isUnsafeText = typeof value === 'string'
    && (isFormula || LEADING_CONTROL_PATTERN.test(text));
  const safeText = isUnsafeText ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

/** 序列化应用提供的表头与标量行；不执行下载或解释业务字段。 */
export function serializeCsv(rows: readonly (readonly CsvScalar[])[]): string {
  return CSV_BOM + rows
    .map((row) => row.map(quoteCsvCell).join(','))
    .join(CSV_ROW_SEPARATOR);
}
