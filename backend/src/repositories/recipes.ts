import type { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import type { RecipeInput } from "../validators/recipes.js";
import { ownership, requireOwned } from "./ownership.js";

type Client = Prisma.TransactionClient;
type Session = Identity["session"];
const summary = {
  id: true, name: true, description: true, preparationTime: true, servings: true,
  difficulty: true, foodType: true, createdAt: true, updatedAt: true,
  category: { select: { id: true, name: true } },
} as const;

export function list(db: Client, { userId }: Session) {
  return db.recipe.findMany({
    where: { userId }, select: summary, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function detail(db: Client, session: Session, id: number) {
  return requireOwned(await db.recipe.findUnique({
    where: ownership(session).owned(id),
    select: {
      ...summary,
      ingredients: {
        orderBy: { sortOrder: "asc" },
        select: {
          ingredientId: true, quantity: true, unit: true, sortOrder: true,
          ingredient: { select: { name: true } },
        },
      },
      steps: {
        orderBy: { stepNumber: "asc" }, select: { stepNumber: true, instruction: true },
      },
    },
  }));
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
  return db.recipe.delete({ where: ownership(session).owned(id), select: { id: true } });
}
