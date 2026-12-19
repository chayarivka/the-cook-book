import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import * as ingredients from "../repositories/ingredients.js";
import { ingredientName } from "../validators/ingredients.js";
import { AuthUnavailable, type Identity } from "./auth.js";

type Session = Identity["session"];
const batch = ingredientName.array();

export function searchIngredients(db: PrismaClient | undefined, session: Session, query: string) {
  if (!db) throw new AuthUnavailable();
  return query ? ingredients.search(db, session, query) : [];
}

export async function resolveIngredients(tx: Prisma.TransactionClient, session: Session, names: readonly string[]) {
  const cleaned = batch.parse(names);
  if (!cleaned.length) return [];
  const rows = await ingredients.resolve(tx, session, cleaned);
  if (rows.length !== cleaned.length) throw new Error("Incomplete ingredient resolution");
  return rows;
}
