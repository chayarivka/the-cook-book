import type { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";

export async function statistics(tx: Prisma.TransactionClient, { userId }: Identity["session"]) {
  const groups = await tx.recipe.groupBy({ by: ["isFavorite"], where: { userId }, _count: true });
  return {
    recipeCount: groups.reduce((sum, group) => sum + group._count, 0),
    favoriteCount: groups.find(group => group.isFavorite)?._count ?? 0,
    shoppingListCount: await tx.shoppingList.count({ where: { userId } }),
  };
}
