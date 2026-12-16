import type { Identity } from "../services/auth.js";

export class ResourceNotFound extends Error {}

export function requireOwned<T>(record: T | null): T {
  if (record === null) throw new ResourceNotFound();
  return record;
}

// Accept only the session supplied by authenticate. Never spread request data into where.
export function ownership({ userId }: Identity["session"]) {
  // Prisma can omit undefined filters. Fail closed before constructing a partial query.
  function requiredId(id: number) {
    if (!Number.isSafeInteger(id)) throw new ResourceNotFound();
    return id;
  }
  const owned = (id: number) => ({ id: requiredId(id), userId: requiredId(userId) });
  return {
    owned,
    // Both recipe steps and recipe ingredients belong to a recipe.
    inRecipe: (recipeId: number, id: number) => ({ id: requiredId(id), recipe: owned(recipeId) }),
    inList: (listId: number, id: number) => ({ id: requiredId(id), shoppingList: owned(listId) }),
  };
}
