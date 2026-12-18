import { expect, it } from "vitest";
import { categoryInput, categoryId } from "../src/validators/categories.js";

it("cleans whitespace and measures Unicode code points, preserving display case", () => {
  const name = "🍐".repeat(76) + " Abא";
  expect(categoryInput.parse({ name: "  " + "🍐".repeat(76) + " \u00a0 Abא " })).toEqual({ name });
  expect(categoryInput.safeParse({ name: name + "X" }).success).toBe(false);
});

it.each(["", "  ", null, true, 5, "X\tY", "\nX", "X\0", "\ud800", "X\u007f"])(
  "rejects an invalid name %j", name => expect(categoryInput.safeParse({ name }).success).toBe(false),
);
it.each(["0", "-1", "1e2", "1.0", "01", "+1", "2147483648"])(
  "rejects malformed category id %s", id => expect(categoryId.safeParse(id).success).toBe(false),
);
