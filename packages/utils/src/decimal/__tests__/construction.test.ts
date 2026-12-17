import { describe, expect, it, vi } from 'vitest';

const { constructOperand } = vi.hoisted(() => ({ constructOperand: vi.fn() }));
vi.mock('decimal.js', () => ({
  default: {
    ROUND_HALF_UP: 4,
    clone: () =>
      class {
        constructor(value: unknown) {
          constructOperand(value);
        }
      },
  },
}));

import { calculateDecimal } from '../index';

describe('invalid input never constructs third-party operands', () => {
  it.each([
    '1'.repeat(257),
    '1e325',
    '1e-400',
    '1\n',
    '0x10',
    '1_000',
    '',
    null,
    NaN,
    Infinity,
  ])('rejects %j before engine operand construction', (operand) => {
    constructOperand.mockClear();
    expect(() =>
      calculateDecimal('multiply', operand as string, 1, 2),
    ).toThrow();
    expect(constructOperand).not.toHaveBeenCalled();
    expect(() =>
      calculateDecimal('multiply', 1, operand as string, 2),
    ).toThrow();
    expect(constructOperand).not.toHaveBeenCalled();
  });

  it.each([-1, 21, 1.5, NaN])(
    'rejects invalid places %j before constructing operands',
    (places) => {
      constructOperand.mockClear();
      expect(() => calculateDecimal('multiply', 1, 1, places)).toThrow();
      expect(constructOperand).not.toHaveBeenCalled();
    },
  );

  it('rejects invalid operation before constructing operands', () => {
    constructOperand.mockClear();
    expect(() => calculateDecimal('add' as 'multiply', 1, 1, 2)).toThrow();
    expect(constructOperand).not.toHaveBeenCalled();
  });
});
