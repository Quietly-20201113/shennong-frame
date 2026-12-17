const XLSX_NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const XLSX_UTC_DATE_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/;
const DATE_FRACTION_DIGITS = 3;

export function parseXlsxNumber(text: string) {
  if (!XLSX_NUMBER_PATTERN.test(text) || !Number.isFinite(Number(text)))
    throw new TypeError('Invalid numeric cell');
  return Number(text);
}

export function parseXlsxUtcDate(text: string) {
  const match = XLSX_UTC_DATE_PATTERN.exec(text);
  if (!match) throw new TypeError('Unsupported explicit XLSX date');
  const date = new Date(text);
  const canonical = `${match[1]}T${match[2]}.${(match[3] ?? '').padEnd(DATE_FRACTION_DIGITS, '0')}Z`;
  // Date parsing normalizes impossible calendar days; round-trip rejects that loss.
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() < 1 ||
    date.toISOString() !== canonical
  )
    throw new TypeError('Invalid explicit XLSX date');
  return date;
}
