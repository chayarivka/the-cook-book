import { expect, it } from "vitest";
import { add, decimal, scale } from "../src/shared/quantity.js";

it("reduces unequal denominators without rounding intermediate amounts", () => {
  const third = scale("1", 3, 1);
  const sixth = scale("0.5", 3, 1);
  expect(add(third, sixth)).toEqual({ numerator: 1n, denominator: 2n });
  expect(decimal(add(add(third, third), third))).toBe("1");
});

it("preserves exact integers beyond Number precision", () => {
  const total = scale("99999999.9999", 1, 2147483647);
  expect(decimal(total)).toBe("214748364699785251.6353");
});

it("rounds half up once even if each contribution would round to zero", () => {
  const small = scale("0.0001", 4, 1);
  expect(decimal(small)).toBe("0");
  expect(decimal(add(small, small))).toBe("0.0001");
});
