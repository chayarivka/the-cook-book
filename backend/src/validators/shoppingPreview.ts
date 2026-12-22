import { z } from "zod";
import { positiveInt } from "./resourceId.js";

const selection = z.strictObject({ recipeId: positiveInt, servings: positiveInt });
export const previewInput = z.strictObject({
  recipes: z.array(selection).min(1).max(50)
    .refine(rows => new Set(rows.map(row => row.recipeId)).size === rows.length),
});
export type Selection = z.infer<typeof selection>;
