import type { DecimalOperand, DecimalOperation } from './types';

import Decimal from 'decimal.js';

import { validateDecimalInput } from './input';

// defaults prevents a consumer's pre-import Decimal.set from leaking into this clone.
const IsolatedDecimal = Decimal.clone({
  defaults: true,
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
  minE: -9e15,
  maxE: 9e15,
});

export function calculateDecimal(
  operation: DecimalOperation,
  left: DecimalOperand,
  right: DecimalOperand,
  decimalPlaces: number,
): number {
  validateDecimalInput(operation, left, right, decimalPlaces);
  const leftOperand = new IsolatedDecimal(left);
  const rightOperand = new IsolatedDecimal(right);
  // Conversion is a range check only; calculations keep the original operands.
  if (
    !Number.isFinite(leftOperand.toNumber()) ||
    !Number.isFinite(rightOperand.toNumber())
  ) {
    throw new RangeError('Decimal operand is outside the finite number range');
  }
  if (operation === 'divide' && rightOperand.isZero()) {
    throw new RangeError('Decimal divisor must not be zero');
  }
  let result: Decimal;
  switch (operation) {
    case 'multiply':
      result = leftOperand.times(rightOperand);
      break;
    case 'subtract':
      result = leftOperand.minus(rightOperand);
      break;
    case 'divide':
      result = leftOperand.dividedBy(rightOperand);
      break;
  }
  const rounded = result.toDecimalPlaces(decimalPlaces).toNumber();
  if (!Number.isFinite(rounded)) {
    throw new RangeError('Decimal result is outside the finite number range');
  }
  return rounded;
}
