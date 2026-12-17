import type { DecimalOperand, DecimalOperation } from './types';

const MAX_OPERAND_LENGTH = 256;
const MAX_EXPLICIT_EXPONENT = 324;
const MAX_DECIMAL_PLACES = 20;
const DECIMAL_NOTATION = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/;
const OPERATIONS: readonly DecimalOperation[] = [
  'multiply',
  'subtract',
  'divide',
];

function validateOperand(operand: unknown): asserts operand is DecimalOperand {
  if (typeof operand === 'number') {
    if (!Number.isFinite(operand)) {
      throw new RangeError('Decimal operand must be finite');
    }
    return;
  }
  if (typeof operand !== 'string') {
    throw new TypeError('Decimal operand must be a number or decimal string');
  }
  if (operand.length > MAX_OPERAND_LENGTH) {
    throw new RangeError('Decimal operand exceeds the length limit');
  }
  const match = DECIMAL_NOTATION.exec(operand);
  // JavaScript's $ also matches before a final newline; require the whole input.
  if (!match || match[0] !== operand) {
    throw new TypeError('Decimal operand must use decimal notation');
  }
  if (match[1] && Math.abs(Number(match[1])) > MAX_EXPLICIT_EXPONENT) {
    throw new RangeError('Decimal operand exceeds the exponent limit');
  }
}

export function validateDecimalInput(
  operation: unknown,
  left: unknown,
  right: unknown,
  decimalPlaces: unknown,
): asserts operation is DecimalOperation {
  if (!OPERATIONS.includes(operation as DecimalOperation)) {
    throw new TypeError('Unsupported decimal operation');
  }
  if (
    typeof decimalPlaces !== 'number' ||
    !Number.isInteger(decimalPlaces) ||
    decimalPlaces < 0 ||
    decimalPlaces > MAX_DECIMAL_PLACES
  ) {
    throw new RangeError(
      'Decimal places must be an integer from zero to twenty',
    );
  }
  validateOperand(left);
  validateOperand(right);
}
