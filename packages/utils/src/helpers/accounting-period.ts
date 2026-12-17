const CONTROL_PERIOD_PATTERN = /^(\d{4})(\d{2})$/;
const BUSINESS_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;

export interface AccountingPeriod {
  month: number;
  year: number;
}

export interface BusinessDateParts extends AccountingPeriod {
  day: number;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseAccountingPeriod(
  value: unknown,
): AccountingPeriod | undefined {
  const match = CONTROL_PERIOD_PATTERN.exec(String(value ?? ''));
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return undefined;
  return { month, year };
}

export function parseBusinessDate(
  value: unknown,
): BusinessDateParts | undefined {
  const match = BUSINESS_DATE_PATTERN.exec(String(value ?? ''));
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return undefined;
  }
  return { day, month, year };
}

export function isDateInClosedAccountingPeriod(
  businessDate: unknown,
  controlPeriod: unknown,
): boolean {
  const date = parseBusinessDate(businessDate);
  const period = parseAccountingPeriod(controlPeriod);
  if (!date || !period) return false;

  const dateMonth = date.year * 12 + date.month;
  const closedMonth = period.year * 12 + period.month;
  return dateMonth <= closedMonth;
}

export function hasDateInClosedAccountingPeriod(
  businessDates: unknown[],
  controlPeriod: unknown,
): boolean {
  return businessDates.some((businessDate) =>
    isDateInClosedAccountingPeriod(businessDate, controlPeriod),
  );
}
