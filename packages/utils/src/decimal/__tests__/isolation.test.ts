import Decimal from 'decimal.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

const initialConfiguration = {
  precision: Decimal.precision,
  rounding: Decimal.rounding,
  minE: Decimal.minE,
  maxE: Decimal.maxE,
};

afterEach(() => {
  Decimal.set(initialConfiguration);
  vi.resetModules();
});

describe('decimal configuration isolation', () => {
  it('does not inherit pre-import settings or change the external constructor', async () => {
    Decimal.set({
      precision: 1,
      rounding: Decimal.ROUND_DOWN,
      minE: -1,
      maxE: 1,
    });
    vi.resetModules();
    const { calculateDecimal } = await import('../index');
    expect(calculateDecimal('multiply', 1.005, 1, 2)).toBe(1.01);
    expect(calculateDecimal('divide', '1e-324', '1e-324', 20)).toBe(1);
    expect(Decimal.precision).toBe(1);
    expect(Decimal.rounding).toBe(Decimal.ROUND_DOWN);
    expect(Decimal.minE).toBe(-1);
    expect(Decimal.maxE).toBe(1);
  });

  it('does not inherit post-import settings', async () => {
    const { calculateDecimal } = await import('../index');
    Decimal.set({ precision: 1, rounding: Decimal.ROUND_DOWN });
    expect(calculateDecimal('multiply', 2.675, 1, 2)).toBe(2.68);
    expect(calculateDecimal('multiply', -1.005, 1, 2)).toBe(-1.01);
    expect(Decimal.precision).toBe(1);
    expect(Decimal.rounding).toBe(Decimal.ROUND_DOWN);
  });
});
