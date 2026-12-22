import type { MeasurementUnit, PrismaClient } from "../generated/prisma/client.js";
import { ResourceNotFound } from "../repositories/ownership.js";
import { forPreview } from "../repositories/recipes.js";
import { add, decimal, decimalScale, scale, type Quantity } from "../shared/quantity.js";
import type { Selection } from "../validators/shoppingPreview.js";
import { AuthUnavailable, type Identity } from "./auth.js";

interface Total {
  ingredientId: number;
  name: string;
  unit: MeasurementUnit;
  quantity: Quantity | null;
}

export class QuantityOutOfRange extends Error {}

function finalAmount(total: Quantity | null) {
  if (!total) return null;
  // Check the exact upper bound of Decimal(12,4) before rounding.
  if (total.numerator * decimalScale > 999999999999n * total.denominator) throw new QuantityOutOfRange();
  const amount = decimal(total);
  if (amount === "0") throw new QuantityOutOfRange();
  return amount;
}

export async function shoppingPreview(db: PrismaClient | undefined, session: Identity["session"], selections: Selection[]) {
  if (!db) throw new AuthUnavailable();
  const ids = selections.map(row => row.recipeId);
  const rows = await db.$transaction(tx => forPreview(tx, session, ids), { isolationLevel: "RepeatableRead" });
  if (rows.length !== ids.length) throw new ResourceNotFound();
  const recipes = new Map(rows.map(row => [row.id, row]));
  const totals = new Map<string, Total>();
  // Preserve first occurrence in request order, independent of database row order.
  for (const { recipeId, servings } of selections) {
    const recipe = recipes.get(recipeId)!;
    for (const { ingredientId, ingredient, unit, quantity } of recipe.ingredients) {
      const key = ingredientId + ":" + unit;
      const value = quantity === null ? null : scale(quantity.toFixed(), recipe.servings, servings);
      const previous = totals.get(key);
      if (!previous) totals.set(key, { ingredientId, name: ingredient.name, unit, quantity: value });
      else if (previous.quantity && value) previous.quantity = add(previous.quantity, value);
    }
  }
  return Array.from(totals.values(), item => ({ ...item, quantity: finalAmount(item.quantity) }));
}
