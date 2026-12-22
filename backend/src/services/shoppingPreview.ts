import type { MeasurementUnit, Prisma, PrismaClient } from "../generated/prisma/client.js";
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

// Both preview and snapshot merges keep the first line and combine exact amounts.
// The caller supplies an ingredient ID or a database-normalized snapshot name.
export function accumulate<T extends Pick<Total, "unit" | "quantity">>(
  totals: Map<string, T>, identity: string | number, line: T,
): T | undefined {
  const key = line.unit + ":" + identity;
  const previous = totals.get(key);
  if (!previous) totals.set(key, line);
  else if (previous.quantity && line.quantity) previous.quantity = add(previous.quantity, line.quantity);
  return previous;
}

export class QuantityOutOfRange extends Error {}

export function finalAmount(total: Quantity | null) {
  if (!total) return null;
  // Check the exact upper bound of Decimal(12,4) before rounding.
  if (total.numerator * decimalScale > 999999999999n * total.denominator) throw new QuantityOutOfRange();
  const amount = decimal(total);
  if (amount === "0") throw new QuantityOutOfRange();
  return amount;
}

export async function shoppingPreview(db: PrismaClient | undefined, session: Identity["session"], selections: Selection[]) {
  if (!db) throw new AuthUnavailable();
  const totals = await db.$transaction(tx => recipeTotals(tx, session, selections), { isolationLevel: "RepeatableRead" });
  return totals.map(item => ({ ...item, quantity: finalAmount(item.quantity) }));
}

export async function recipeTotals(tx: Prisma.TransactionClient, session: Identity["session"], selections: Selection[]) {
  const ids = selections.map(row => row.recipeId);
  const rows = await forPreview(tx, session, ids);
  if (rows.length !== ids.length) throw new ResourceNotFound();
  const recipes = new Map(rows.map(row => [row.id, row]));
  const totals = new Map<string, Total>();
  // Preserve first occurrence in request order, independent of database row order.
  for (const { recipeId, servings } of selections) {
    const recipe = recipes.get(recipeId)!;
    for (const { ingredientId, ingredient, unit, quantity } of recipe.ingredients) {
      accumulate(totals, ingredientId, {
        ingredientId, name: ingredient.name, unit,
        quantity: quantity === null ? null : scale(quantity.toFixed(), recipe.servings, servings),
      });
    }
  }
  return [...totals.values()];
}
