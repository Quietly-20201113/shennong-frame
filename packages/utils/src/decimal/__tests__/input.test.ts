import { describe, expect, it } from 'vitest';

import { validateDecimalInput } from '../input';

describe('decimal construction preflight', () => {
  it.each([
    '',
    ' ',
    '1 ',
    ' 1',
    '1\n',
    '1\r\n',
    '\t1',
    '0x10',
    '0b10',
    '1_000',
    'NaN',
    'Infinity',
    '--1',
    '.',
    '1e',
    '1e+',
    null,
    undefined,
    false,
    {},
    [],
    new Number(1),
    NaN,
    Infinity,
    -Infinity,
  ])('rejects invalid operand %j', (operand) => {
    expect(() => validateDecimalInput('multiply', operand, 1, 2)).toThrow();
    expect(() => validateDecimalInput('multiply', 1, operand, 2)).toThrow();
  });

  it.each([
    '1'.repeat(257),
    '1e325',
    '1e-325',
    '1e-400',
    '1e' + '9'.repeat(250),
  ])('rejects over-budget operands', (operand) => {
    expect(() => validateDecimalInput('multiply', operand, 1, 2)).toThrow(
      RangeError,
    );
  });

  it.each([-1, 21, 1.5, NaN, Infinity, '2', null, undefined])(
    'rejects invalid rounding places %j',
    (places) => {
      expect(() => validateDecimalInput('multiply', 1, 1, places)).toThrow(
        RangeError,
      );
    },
  );

  it.each(['add', '', null, undefined, {}, 'MULTIPLY'])(
    'rejects unsupported operation %j',
    (operation) => {
      expect(() => validateDecimalInput(operation, 1, 1, 2)).toThrow(TypeError);
    },
  );

  it.each([
    '.5',
    '1.',
    '+1.25E+02',
    '-1e-324',
    '0e324',
    '0'.repeat(255) + '1',
    0,
    -0,
  ])('accepts legal boundary %j', (operand) => {
    expect(() =>
      validateDecimalInput('divide', operand, operand, 20),
    ).not.toThrow();
  });
});
