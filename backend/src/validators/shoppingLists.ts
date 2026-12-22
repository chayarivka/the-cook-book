import { z } from "zod";
import { displayName } from "./displayName.js";
import { ingredientName } from "./ingredients.js";
import { measurement } from "./measurement.js";
import { previewInput } from "./shoppingPreview.js";

const name = displayName(120);
const manual = measurement.safeExtend({ name: ingredientName });
const items = z.array(manual.safeExtend({ isPurchased: z.boolean().default(false) })).max(5000);
export const version = z.strictObject({ updatedAt: z.iso.datetime({ precision: 3 }).transform(s => new Date(s)) });
export const createList = z.strictObject({ name, items: items.default([]), recipes: previewInput.shape.recipes.optional() });
export const putList = version.extend({ name, items: items.optional() });
export const addRecipes = version.extend(previewInput.shape);
export const addItem = version.extend({ item: manual });
export const patchItem = version.extend({
  quantity: measurement.shape.quantity.optional(),
  isPurchased: z.boolean().optional(),
}).refine(input => input.quantity !== undefined || input.isPurchased !== undefined);

export type CreateList = z.infer<typeof createList>;
export type PutList = z.infer<typeof putList>;
export type PatchItem = z.infer<typeof patchItem>;
