import { decimal, decimalScale, scale, type Quantity } from '../../../../../backend/src/shared/quantity';
import { positive } from './positive';

export function scaleQuantity(quantity: string, original: number, selected: number): Quantity {
  if (!positive(String(original)) || !positive(String(selected))) throw new RangeError('Invalid servings');
  return scale(quantity, original, selected);
}

export function formatQuantity(quantity: Quantity): string {
  const { numerator, denominator } = quantity;
  const scaled = numerator * decimalScale;
  const exact = scaled % denominator === 0n;
  if (!exact && denominator <= 16n) {
    const whole = numerator / denominator;
    return (whole ? whole + ' ' : '') + (numerator % denominator) + '/' + denominator;
  }
  if (scaled < denominator) return '<0.0001';
  return (exact ? '' : '≈') + decimal(quantity);
}
