import { describe, expect, it } from 'vitest';

import {
  hasDateInClosedAccountingPeriod,
  isDateInClosedAccountingPeriod,
  parseAccountingPeriod,
  parseBusinessDate,
} from '../accounting-period';

describe('accounting period helpers', () => {
  it('parses valid periods and business dates', () => {
    expect(parseAccountingPeriod('202609')).toEqual({ month: 9, year: 2026 });
    expect(parseBusinessDate('2028-02-29 12:00:00')).toEqual({
      day: 29,
      month: 2,
      year: 2028,
    });
  });

  it('rejects invalid periods and calendar dates', () => {
    expect(parseAccountingPeriod('202613')).toBeUndefined();
    expect(parseBusinessDate('2027-02-29')).toBeUndefined();
    expect(parseBusinessDate('invalid')).toBeUndefined();
  });

  it('compares calendar months without local timezone effects', () => {
    expect(isDateInClosedAccountingPeriod('2026-09-30', '202609')).toBe(true);
    expect(isDateInClosedAccountingPeriod('2026-10-01', '202609')).toBe(false);
    expect(
      hasDateInClosedAccountingPeriod(['2026-10-01', '2026-08-31'], '202609'),
    ).toBe(true);
  });
});
