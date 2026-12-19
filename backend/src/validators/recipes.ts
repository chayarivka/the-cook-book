import { z } from "zod";
import { Difficulty, FoodType } from "../generated/prisma/client.js";
import { displayName } from "./displayName.js";
import { ingredientName } from "./ingredients.js";
import { measurement } from "./measurement.js";
import { positiveInt } from "./resourceId.js";

function multiline(max: number) {
  return z.string().transform(text => text.replace(/\r\n?/g, "\n"))
    .refine(text => !/[\p{Cc}\p{Cs}]/u.test(text.replaceAll("\n", "")))
    .transform(text => text.trim())
    .refine(text => text.length > 0 && Array.from(text).length <= max);
}

// Check length before Zod builds per-row errors for an oversized array.
function rows<T extends z.ZodType>(schema: T) {
  return z.custom<unknown[]>(v => Array.isArray(v) && v.length >= 1 && v.length <= 100)
    .pipe(z.array(schema));
}

const line = measurement.safeExtend({ name: ingredientName });
const step = z.strictObject({ instruction: multiline(3000) });

export const recipeInput = z.strictObject({
  name: displayName(150),
  description: multiline(1000),
  categoryId: positiveInt,
  preparationTime: positiveInt,
  servings: positiveInt,
  difficulty: z.enum(Difficulty),
  foodType: z.enum(FoodType),
  ingredients: rows(line),
  steps: rows(step),
});

export type RecipeInput = z.infer<typeof recipeInput>;

// Only schema keys and array positions can leave the server. Never send Zod messages or keys.
const allowed = new Set([...Object.keys(recipeInput.shape), ...Object.keys(line.shape), ...Object.keys(step.shape)]);

export function recipeIssues(error: z.ZodError) {
  return error.issues.slice(0, 20).map(issue => {
    const path = issue.path.filter(key => typeof key === "number" || (typeof key === "string" && allowed.has(key)));
    const field = path.at(-1);
    const code = issue.code === "unrecognized_keys" ? "unexpected_fields"
      : typeof field === "string" ? "invalid_" + field : "invalid_input";
    return { path, code };
  });
}
