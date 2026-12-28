import type { ImageStorageService } from "./imageStorage.js";
import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import * as categories from "../repositories/categories.js";
import * as recipes from "../repositories/recipes.js";
import { ResourceNotFound } from "../repositories/ownership.js";
import type { RecipeInput, RecipeQuery } from "../validators/recipes.js";
import { AuthUnavailable, type Identity } from "./auth.js";
import { resolveIngredients } from "./ingredients.js";

const hebrew = new Intl.Collator("he", { sensitivity: "base" });

type Session = Identity["session"];
export class RecipeConflict extends Error {}

const categoryForeignKey = z.object({
  driverAdapterError: z.object({
    cause: z.object({ constraint: z.object({ index: z.literal("Recipe_userId_categoryId_fkey") }) }),
  }),
});

export async function mutate<T>(operation: Promise<T>) {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") throw new ResourceNotFound();
      if (error.code === "P2034" || (error.code === "P2003" && categoryForeignKey.safeParse(error.meta).success)) {
        throw new RecipeConflict();
      }
    }
    throw error;
  }
}

export async function saveRecipe(tx: Prisma.TransactionClient, session: Session, input: RecipeInput, id?: number) {
  const { ingredients, steps, ...metadata } = input;
  await categories.find(tx, session, metadata.categoryId);
  const parent = await recipes.saveParent(tx, session, id, metadata);
  const resolved = await resolveIngredients(tx, session, ingredients.map(line => line.name));
  if (id !== undefined) await recipes.clearChildren(tx, session, id);
  await recipes.insertChildren(tx, session, parent.id, input, resolved);
  return parent;
}

export function recipeService(db: PrismaClient | undefined, storage?: ImageStorageService) {
  function client() {
    if (!db) throw new AuthUnavailable();
    return db;
  }

  function save(session: Session, input: RecipeInput, id?: number) {
    return mutate(client().$transaction(async tx => {
      const parent = await saveRecipe(tx, session, input, id);
      return recipes.detail(tx, session, parent.id);
    }, { isolationLevel: "ReadCommitted" }));
  }

  // Prisma reads category and child relations separately. Keep each GET on one snapshot.
  function snapshot<T>(read: (tx: Prisma.TransactionClient) => Promise<T>) {
    return client().$transaction(read, { isolationLevel: "RepeatableRead" });
  }

  return {
    save,
    setFavorite: (session: Session, id: number, value: boolean) =>
      mutate(recipes.setFavorite(client(), session, id, value)),
    async list(session: Session, query: RecipeQuery) {
      const rows = await snapshot(tx => recipes.list(tx, session, query));
      // Stable sort preserves the recent/ID tie-breaker independently of database locale.
      return query.sort === "alphabetical" ? rows.sort((a, b) => hebrew.compare(a.name, b.name)) : rows;
    },
    get: (session: Session, id: number) => snapshot(tx => recipes.detail(tx, session, id)),
    async remove(session: Session, id: number) {
      const deleted = await mutate(recipes.remove(client(), session, id));
      await storage?.cleanup(deleted.imagePath);
    },
  };
}
