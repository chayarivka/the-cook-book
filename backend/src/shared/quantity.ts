// Pure arithmetic shared by the browser and API. Callers validate servings
// and supply the original decimal string, never a rounded display value.
export interface Quantity {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

function reduce(numerator: bigint, denominator: bigint): Quantity {
  let a = numerator, b = denominator;
  while (b) [a, b] = [b, a % b];
  return { numerator: numerator / a, denominator: denominator / a };
}

export function scale(quantity: string, original: number, selected: number): Quantity {
  const [whole, decimals = ""] = quantity.split(".");
  return reduce(BigInt(whole + decimals) * BigInt(selected), 10n ** BigInt(decimals.length) * BigInt(original));
}

export function add(a: Quantity, b: Quantity): Quantity {
  return reduce(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
}

export const decimalScale = 10000n;

export function decimal({ numerator, denominator }: Quantity): string {
  const rounded = (numerator * decimalScale + denominator / 2n) / denominator;
  const digits = String(rounded % decimalScale).padStart(4, "0").replace(/0+$/, "");
  return String(rounded / decimalScale) + (digits ? "." + digits : "");
}
