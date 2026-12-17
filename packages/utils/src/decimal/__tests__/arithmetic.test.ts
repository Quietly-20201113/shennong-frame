import { describe, expect, it } from 'vitest';

import { calculateDecimal } from '../index';

describe('neutral decimal arithmetic', () => {
  it.each([
    [1.005, 1.01],
    [2.675, 2.68],
    [-1.005, -1.01],
    [-2.675, -2.68],
  ] as const)('rounds %s half away from zero', (value, expected) => {
    expect(calculateDecimal('multiply', value, 1, 2)).toBe(expected);
  });

  it('uses each separately rounded number as the next operand', () => {
    const total = calculateDecimal('multiply', '1.00005', 1, 4);
    const difference = calculateDecimal('subtract', total, 1, 4);
    expect(total).toBe(1.0001);
    expect(difference).toBe(0.0001);
    expect(calculateDecimal('divide', difference, total, 4)).toBe(0.0001);
  });

  it('does not round long operands or convert them to numbers first', () => {
    expect(
      calculateDecimal(
        'subtract',
        '123456789012345678901',
        '123456789012345678900',
        0,
      ),
    ).toBe(1);
  });

  it('preserves subnormal strings until the final number conversion', () => {
    expect(calculateDecimal('divide', '1e-324', '1e-324', 20)).toBe(1);
    expect(Object.is(calculateDecimal('multiply', '-1e-324', 1, 20), -0)).toBe(
      true,
    );
    expect(calculateDecimal('multiply', '1e-324', 1, 20)).toBe(0);
  });

  it.each(['.5', '0.5', '+.5', '5e-1', '5E-01'])(
    'accepts decimal notation %s',
    (value) => {
      expect(calculateDecimal('multiply', value, 1, 2)).toBe(0.5);
    },
  );

  it('accepts a trailing decimal point and exact length boundary', () => {
    expect(calculateDecimal('multiply', '1.', 1, 0)).toBe(1);
    expect(calculateDecimal('multiply', '0'.repeat(255) + '1', 1, 0)).toBe(1);
  });

  it('rounds at zero and twenty decimal places', () => {
    expect(calculateDecimal('multiply', '-2.5', 1, 0)).toBe(-3);
    expect(calculateDecimal('divide', 1, 3, 20)).toBe(0.3333333333333333);
  });

  it('uses twenty significant digits before decimal-place rounding', () => {
    expect(calculateDecimal('multiply', '1.0049999999999999999999', 1, 2)).toBe(
      1.01,
    );
  });

  it.each([0, -0, '0', '-0', '0e324', '0e-324'])(
    'rejects a zero divisor %s',
    (divisor) => {
      expect(() => calculateDecimal('divide', 1, divisor, 2)).toThrow(
        RangeError,
      );
    },
  );

  it('rejects non-finite input conversion and result overflow', () => {
    expect(() => calculateDecimal('multiply', '1e309', 0, 0)).toThrow(
      RangeError,
    );
    expect(() => calculateDecimal('multiply', Number.MAX_VALUE, 2, 0)).toThrow(
      RangeError,
    );
  });
});
