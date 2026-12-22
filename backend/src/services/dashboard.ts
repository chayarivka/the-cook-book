import type { PrismaClient } from "../generated/prisma/client.js";
import * as categories from "../repositories/categories.js";
import * as recipes from "../repositories/recipes.js";
import { statistics } from "../repositories/dashboard.js";
import { AuthUnavailable, type Identity } from "./auth.js";

export function dashboard(db: PrismaClient | undefined, session: Identity["session"]) {
  if (!db) throw new AuthUnavailable();
  return db.$transaction(async tx => ({
    ...await statistics(tx, session),
    categories: await categories.list(tx, session),
    recentRecipes: await recipes.list(tx, session, { sort: "recent" }, 6),
  }), { isolationLevel: "RepeatableRead" });
}
