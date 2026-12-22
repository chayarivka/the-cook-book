import { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import type { RecipeInput, RecipeQuery } from "../validators/recipes.js";
import { ownership, requireOwned } from "./ownership.js";

type Client = Prisma.TransactionClient;
type Session = Identity["session"];
const summary = {
  imagePath: true, isFavorite: true,
  id: true, name: true, description: true, preparationTime: true, servings: true,
  difficulty: true, foodType: true, createdAt: true, updatedAt: true,
  category: { select: { id: true, name: true } },
} as const;

export function list(db: Client, { userId }: Session, query: RecipeQuery, take?: number) {
  const { q, categoryId, foodType, maxPreparationTime, sort } = query;
  const where: Prisma.RecipeWhereInput = { userId, categoryId, foodType };
  if (query.favoritesOnly) where.isFavorite = true;
  if (maxPreparationTime) where.preparationTime = { lte: maxPreparationTime };
  if (q) {
    // Prisma contains uses ILIKE. Escape pattern metacharacters as well as the escape character.
    const match = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
    where.OR = [
      { name: match }, { description: match },
      { ingredients: { some: { ingredient: { name: match } } } },
    ];
  }
  const orderBy: Prisma.RecipeOrderByWithRelationInput[] = [{ createdAt: "desc" }, { id: "desc" }];
  if (sort === "time") orderBy.unshift({ preparationTime: "asc" });
  return db.recipe.findMany({
    where, select: summary, orderBy, take,
  });
}

const orderedIngredients = {
  orderBy: { sortOrder: "asc" },
  select: {
    ingredientId: true, quantity: true, unit: true, sortOrder: true,
    ingredient: { select: { name: true } },
  },
} as const;

export function forPreview(db: Client, session: Session, ids: number[]) {
  return db.recipe.findMany({
    where: { OR: ids.map(ownership(session).owned) },
    select: { id: true, servings: true, ingredients: orderedIngredients },
  });
}

export async function detail(db: Client, session: Session, id: number) {
  return requireOwned(await db.recipe.findUnique({
    where: ownership(session).owned(id),
    select: {
      ...summary,
      ingredients: orderedIngredients,
      steps: {
        orderBy: { stepNumber: "asc" }, select: { stepNumber: true, instruction: true },
      },
    },
  }));
}

export function setFavorite(db: Client, session: Session, id: number, isFavorite: boolean) {
  return db.recipe.update({
    where: ownership(session).owned(id), data: { isFavorite }, select: { id: true, isFavorite: true },
  });
}

export function saveParent(tx: Client, session: Session, id: number | undefined,
  data: Omit<RecipeInput, "ingredients" | "steps">) {
  const select = { id: true };
  // Always update the parent first. PostgreSQL holds its row lock through child replacement.
  return id === undefined
    ? tx.recipe.create({ data: { ...data, userId: session.userId }, select })
    : tx.recipe.update({ where: ownership(session).owned(id), data, select });
}

export async function clearChildren(tx: Client, session: Session, recipeId: number) {
  await tx.recipeIngredient.deleteMany({ where: { recipeId, userId: session.userId } });
  await tx.recipeStep.deleteMany({ where: { recipe: ownership(session).owned(recipeId) } });
}

export async function insertChildren(tx: Client, session: Session, recipeId: number,
  input: RecipeInput, resolved: readonly { id: number }[]) {
  await tx.recipeIngredient.createMany({
    data: input.ingredients.map(({ unit, quantity }, index) => ({
      userId: session.userId, recipeId, ingredientId: resolved[index].id, unit, quantity, sortOrder: index + 1,
    })),
  });
  await tx.recipeStep.createMany({
    data: input.steps.map(({ instruction }, index) => ({ recipeId, instruction, stepNumber: index + 1 })),
  });
}

export function remove(db: Client, session: Session, id: number) {
  return db.recipe.delete({ where: ownership(session).owned(id), select: { imagePath: true } });
}

// Capture the superseded key under the same row lock as T16 parent updates.
export async function image(db: Client, session: Session, id: number, lock = false) {
  const owned = ownership(session).owned(id);
  const [row] = await db.$queryRaw<{ imagePath: string | null }[]>`
    SELECT "imagePath" FROM "Recipe" WHERE id = ${owned.id} AND "userId" = ${owned.userId}
    ${lock ? Prisma.sql`FOR UPDATE` : Prisma.empty}`;
  return requireOwned(row ?? null).imagePath;
}

export function assignImage(tx: Client, session: Session, id: number, imagePath: string | null) {
  return tx.recipe.update({ where: ownership(session).owned(id), data: { imagePath }, select: { id: true } });
}
