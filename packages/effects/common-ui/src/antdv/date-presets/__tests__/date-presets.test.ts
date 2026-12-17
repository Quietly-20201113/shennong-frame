import { describe, expect, it } from 'vitest';

import { createShennongDatePresets } from '../index';

describe('createShennongDatePresets', () => {
  it('creates stable inclusive business ranges without mutating input', () => {
    const now = new Date(2024, 2, 1, 12, 30, 15);
    const originalTime = now.getTime();
    const presets = createShennongDatePresets(now);
    const previousMonth = presets.find((item) => item.key === 'previous-month');
    const lastSevenDays = presets.find((item) => item.key === 'last-7-days');

    expect(now.getTime()).toBe(originalTime);
    expect(previousMonth?.value[0]).toEqual(new Date(2024, 1, 1));
    expect(previousMonth?.value[1].getDate()).toBe(29);
    expect(lastSevenDays?.value[0]).toEqual(new Date(2024, 1, 24));
    expect(lastSevenDays?.value[1].getHours()).toBe(23);
  });
});
