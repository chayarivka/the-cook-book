import { expect, it } from "vitest";
import { MeasurementUnit } from "../src/generated/prisma/client.js";
import { measurement } from "../src/validators/measurement.js";
import { recipeInput, recipeIssues } from "../src/validators/recipes.js";

const recipe = {
  name: "  לחם   ביתי ", description: "  הכנה\r\nBread ", categoryId: 1, servings: 2,
  difficulty: "Medium", foodType: "Pareve", preparationTime: 60,
  ingredients: [{ name: "קמח", unit: "Gram", quantity: "0.0001" }],
  steps: [{ instruction: "לערבב\rולאפות" }],
};

it.each(Object.values(MeasurementUnit))("enforces numeric or null quantity for %s", unit => {
  const special = unit === "ToTaste" || unit === "AsNeeded";
  for (const quantity of ["1", "0.0001", "99999999.9999", "1.2500", null]) {
    expect(measurement.safeParse({ unit, quantity }).success).toBe(special === (quantity === null));
  }
  expect(measurement.safeParse({ unit }).success).toBe(false);
});

it.each(["0", "0.0000", "-1", "+1", "1e3", "1,5", "NaN", "Infinity", " 1", "1 ", ".5", "1.",
  "01.5", "100000000", "1.23456", "0.00001", 1.5, true])("rejects %j before decimal conversion", quantity => {
  expect(measurement.safeParse({ unit: "Gram", quantity }).success).toBe(false);
});

it("preserves multiline text, cleans names and accepts Unicode boundaries", () => {
  const parsed = recipeInput.parse(recipe);
  expect(parsed.name).toBe("לחם ביתי");
  expect(parsed.description).toBe("הכנה\nBread");
  expect(parsed.steps[0].instruction).toBe("לערבב\nולאפות");
  const max = { ...recipe, name: "🍞".repeat(150), description: "🍞".repeat(1000),
    steps: [{ instruction: "🍞".repeat(3000) }] };
  expect(recipeInput.parse(max)).toEqual(max);
});

it.each(["categoryId", "servings", "preparationTime"])("requires positive int32 %s", key => {
  for (const value of [undefined, 0, -1, true, "1", 1.2, 2147483648]) {
    expect(recipeInput.safeParse({ ...recipe, [key]: value }).success).toBe(false);
  }
});

it("rejects malformed metadata, nested fields, line counts and server-owned fields", () => {
  for (const patch of [
    { name: " " }, { name: "x".repeat(151) }, { description: " \n " }, { description: "x".repeat(1001) },
    { description: "x\0" }, { description: "\ud800" }, { difficulty: "easy" }, { foodType: "Other" },
    { steps: [] }, { ingredients: [] }, { steps: undefined }, { ingredients: undefined },
    { steps: Array(101).fill(recipe.steps[0]) }, { ingredients: Array(101).fill(recipe.ingredients[0]) },
    ...[" ", "x".repeat(3001), "a\tb"].map(instruction => ({ steps: [{ instruction }] })),
    ...[{ name: "" }, { ingredientId: 1 }, { sortOrder: 1 }, { unit: "g" }, { recipeId: 1 }]
      .map(extra => ({ ingredients: [{ ...recipe.ingredients[0], ...extra }] })),
    ...[{ id: 1 }, { stepNumber: 1 }].map(extra => ({ steps: [{ ...recipe.steps[0], ...extra }] })),
    ...["userId", "id", "owner", "isFavorite", "imagePath", "updatedAt", "createdAt"].map(k => ({ [k]: 1 })),
  ]) expect(recipeInput.safeParse({ ...recipe, ...patch }).success).toBe(false);
});

it("limits issues to safe paths and codes", () => {
  const result = recipeInput.safeParse({ ...recipe, steps: Array(30).fill({ instruction: "", secret: "private" }) });
  if (result.success) throw new Error("Expected rejection");
  const issues = recipeIssues(result.error);
  expect(issues).toHaveLength(20);
  expect(issues[0]).toEqual({ path: ["steps", 0, "instruction"], code: "invalid_instruction" });
  expect(JSON.stringify(issues)).not.toMatch(/secret|private/);
});
