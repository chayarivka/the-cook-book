import { positive } from './positive';

export interface Quantity {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

// Input quantities are the original decimal strings from recipe details.
export function scaleQuantity(quantity: string, original: number, selected: number): Quantity {
  if (!positive(String(original)) || !positive(String(selected))) throw new RangeError('Invalid servings');
  const [whole, decimals = ''] = quantity.split('.');
  const numerator = BigInt(whole + decimals) * BigInt(selected);
  const denominator = 10n ** BigInt(decimals.length) * BigInt(original);
  let a = numerator, b = denominator;
  while (b) [a, b] = [b, a % b];
  return { numerator: numerator / a, denominator: denominator / a };
}

export function formatQuantity({ numerator, denominator }: Quantity): string {
  const scale = 10000n;
  const scaled = numerator * scale;
  const exact = scaled % denominator === 0n;
  if (!exact && denominator <= 16n) {
    const whole = numerator / denominator;
    return (whole ? whole + ' ' : '') + (numerator % denominator) + '/' + denominator;
  }
  if (scaled < denominator) return '<0.0001';
  const rounded = (scaled + denominator / 2n) / denominator;
  const digits = String(rounded % scale).padStart(4, '0').replace(/0+$/, '');
  return (exact ? '' : '≈') + String(rounded / scale) + (digits ? '.' + digits : '');
}
