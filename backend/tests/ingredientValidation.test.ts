import { expect, it } from "vitest";
import { ingredientName, ingredientQuery } from "../src/validators/ingredients.js";

it("cleans both inputs and counts 120 Unicode code points", () => {
  const name = "🍐".repeat(113) + " קמח Ab";
  const raw = "  " + name.replace(" ", "  \u00a0 ") + " ";
  expect(ingredientName.parse(raw)).toBe(name);
  expect(ingredientQuery.parse({ q: raw })).toEqual({ q: name });
  expect(ingredientName.safeParse(name + "X").success).toBe(false);
});

it.each(["", "   "])("allows blank %j only for lookup", q => {
  expect(ingredientQuery.parse({ q })).toEqual({ q: "" });
  expect(ingredientName.safeParse(q).success).toBe(false);
});

it.each([null, 42, ["a"], "\ud800", "a\tb", "a\n", "\0", "\u007f", "א".repeat(121)])(
  "rejects invalid name and query %j", q => {
    expect(ingredientName.safeParse(q).success).toBe(false);
    expect(ingredientQuery.safeParse({ q }).success).toBe(false);
  },
);
