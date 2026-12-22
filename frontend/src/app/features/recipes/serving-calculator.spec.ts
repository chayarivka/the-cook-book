import { expect, it } from 'vitest';
import { formatQuantity, scaleQuantity } from './serving-calculator';

it('retains exact reduced quantities independently of display precision', () => {
  expect(scaleQuantity('1.25', 3, 2)).toEqual({ numerator: 5n, denominator: 6n });
  expect(scaleQuantity('0.0001', 2, 1)).toEqual({ numerator: 1n, denominator: 20000n });
  expect(scaleQuantity('99999999.9999', 1, 2147483647).numerator).toBe(999999999999n * 2147483647n);
});

it.each([
  ['1.25', 2, 4, '2.5'], ['0.1', 2, 1, '0.05'], ['2', 3, 1, '2/3'],
  ['4', 3, 1, '1 1/3'], ['1', 17, 1, '≈0.0588'], ['1', 19, 1, '≈0.0526'],
  ['0.0001', 2147483647, 1, '<0.0001'], ['0.0001', 1, 1, '0.0001'],
  ['1.9999', 2, 1, '≈1'],
] as const)('formats %s from %i to %i servings', (amount, original, selected, expected) => {
  expect(formatQuantity(scaleQuantity(amount, original, selected))).toBe(expected);
});

it.each([0, -1, 1.5, NaN, Infinity, 2147483648])('rejects invalid serving counts (%s)', value => {
  expect(() => scaleQuantity('1', value, 1)).toThrow(RangeError);
  expect(() => scaleQuantity('1', 1, value)).toThrow(RangeError);
});
