import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import type { Prisma } from "../src/generated/prisma/client.js";
import { db } from "./testDatabase.js";

async function fixture(tx: Prisma.TransactionClient) {
  const email = randomUUID() + "@example.test";
  const account = (email: string) => tx.user.create({
    data: { email, fullName: "Test", passwordHash: "fixture" },
  });
  const { id: userId } = await account(email);
  const other = await account("other-" + email);
  const category = { userId, name: "Hot Food", isDefault: true };
  const { id: categoryId } = await tx.category.create({ data: category });
  const ingredient = { userId, name: "קמח מלא" };
  const { id: ingredientId } = await tx.ingredient.create({ data: ingredient });
  const recipe = {
    userId, categoryId, name: "Bread", description: "Whole wheat",
    preparationTime: 30, servings: 2, difficulty: "Easy", foodType: "Pareve",
  } as const;
  const { id: recipeId } = await tx.recipe.create({ data: recipe });
  const line = { userId, recipeId, ingredientId, unit: "Gram", quantity: "1.2345", sortOrder: 1 } as const;
  const step = { recipeId, stepNumber: 1, instruction: "Mix" };
  const { id: shoppingListId } = await tx.shoppingList.create({ data: { userId, name: "Weekly" } });
  const item = { shoppingListId, ingredientName: ingredient.name, unit: "Gram", quantity: "1.2345" } as const;
  return { tx, account, email, other, category, ingredient, recipe, line, step, item };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

// Each case runs against real constraints and leaves no test records.
function check(name: string, action: (f: Fixture) => Promise<unknown>, failure?: string) {
  it(name, async () => {
    const rollback = new Error("rollback");
    await expect(db.$transaction(async tx => {
      const data = await fixture(tx);
      if (failure) {
        // The pg adapter reports CHECK violations via PostgreSQL SQLSTATE 23514.
        const expected = /^P[0-9]{4}$/.test(failure)
          ? { code: failure }
          : { code: "P2039", message: expect.stringMatching(new RegExp(`23514.*"${failure}"`)) };
        await expect(action(data)).rejects.toMatchObject(expected);
      } else {
        await action(data);
      }
      throw rollback;
    })).rejects.toBe(rollback);
  });
}

check("normalized email", f => f.account(" " + f.email.toUpperCase() + " "), "P2002");
check("normalized category", f => f.tx.category.create({
  data: { userId: f.recipe.userId, name: " HOT  food " },
}), "P2002");
check("normalized ingredient", f => f.tx.ingredient.create({
  data: { ...f.ingredient, name: " קמח\t מלא " },
}), "P2002");
check("one default per owner", f => f.tx.category.create({
  data: { ...f.category, name: "Second" },
}), "P2002");
check("different users can reuse names and defaults", async f => {
  await f.tx.category.create({ data: { ...f.category, userId: f.other.id } });
  await f.tx.ingredient.create({ data: { ...f.ingredient, userId: f.other.id } });
});
check("reject cross-owner category", f => f.tx.recipe.create({
  data: { ...f.recipe, userId: f.other.id },
}), "P2003");
check("reject cross-owner ingredient", async f => {
  const other = await f.tx.ingredient.create({ data: { ...f.ingredient, userId: f.other.id } });
  await f.tx.recipeIngredient.create({ data: { ...f.line, ingredientId: other.id } });
}, "P2003");
check("reject cross-owner recipe", async f => {
  const other = await f.tx.ingredient.create({ data: { ...f.ingredient, userId: f.other.id } });
  await f.tx.recipeIngredient.create({ data: { ...f.line, ingredientId: other.id, userId: other.userId } });
}, "P2003");
check("unique step", f => f.tx.recipeStep.createMany({ data: [f.step, f.step] }), "P2002");
check("unique order", f => f.tx.recipeIngredient.createMany({ data: [f.line, f.line] }), "P2002");
check("positive order", f => f.tx.recipeIngredient.create({ data: { ...f.line, sortOrder: 0 } }), "order_positive");
check("positive step", f => f.tx.recipeStep.create({ data: { ...f.step, stepNumber: 0 } }), "step_positive");
for (const field of ["preparationTime", "servings"]) {
  check("positive " + field, f => f.tx.recipe.create({ data: { ...f.recipe, [field]: 0 } }), "recipe_positive");
}
for (const quantity of [0, -1, null]) {
  check("recipe rejects " + quantity, f => f.tx.recipeIngredient.create({ data: { ...f.line, quantity } }), "ingredient_quantity");
  check("list rejects " + quantity, f => f.tx.shoppingListItem.create({ data: { ...f.item, quantity } }), "item_quantity");
}
for (const unit of ["ToTaste", "AsNeeded"] as const) {
  check(unit + " forbids amounts", f => f.tx.recipeIngredient.create({ data: { ...f.line, unit } }), "ingredient_quantity");
  check(unit + " accepts null", f => f.tx.shoppingListItem.create({ data: { ...f.item, unit, quantity: null } }));
}
check("restrict user deletion", f => f.tx.user.delete({ where: { id: f.recipe.userId } }), "P2003");
check("restrict category deletion", f => f.tx.category.delete({ where: { id: f.recipe.categoryId } }), "P2003");
check("restrict ingredient deletion", async f => {
  await f.tx.recipeIngredient.create({ data: f.line });
  await f.tx.ingredient.delete({ where: { id: f.line.ingredientId } });
}, "P2003");
check("cascade children and preserve independent snapshots", async ({ tx, line, step, item }) => {
  const row = await tx.recipeIngredient.create({ data: line });
  expect(row.quantity?.toString()).toBe(line.quantity);
  await tx.recipeStep.create({ data: step });
  const { id } = await tx.shoppingListItem.create({ data: item });
  await tx.recipe.delete({ where: { id: line.recipeId } });
  const where = { recipeId: line.recipeId };
  expect(await tx.recipeStep.count({ where })).toBe(0);
  expect(await tx.recipeIngredient.count({ where })).toBe(0);
  await tx.ingredient.delete({ where: { id: line.ingredientId } });
  const snapshot = await tx.shoppingListItem.findUniqueOrThrow({ where: { id } });
  expect(snapshot.ingredientName).toBe(item.ingredientName);
  expect(snapshot.quantity?.toString()).toBe(item.quantity);
  await tx.shoppingList.delete({ where: { id: item.shoppingListId } });
  expect(await tx.shoppingListItem.findUnique({ where: { id } })).toBeNull();
});

check("blank account name", f => f.tx.user.update({
  where: { id: f.other.id }, data: { fullName: "  " },
}), "user_required");
check("blank category", f => f.tx.category.create({
  data: { userId: f.other.id, name: " " },
}), "category_required");
check("blank ingredient", f => f.tx.ingredient.create({
  data: { ...f.ingredient, name: "\t" },
}), "ingredient_required");
check("blank description", f => f.tx.recipe.create({
  data: { ...f.recipe, description: " " },
}), "recipe_required");
check("blank instruction", f => f.tx.recipeStep.create({
  data: { ...f.step, instruction: " " },
}), "instruction_required");
check("blank list", f => f.tx.shoppingList.create({
  data: { userId: f.other.id, name: " " },
}), "list_required");
check("blank item", f => f.tx.shoppingListItem.create({
  data: { ...f.item, ingredientName: " " },
}), "item_required");

it("migrates existing users and defaults new sessions to version zero", async () => {
  const migration = await readFile(new URL(
    "../prisma/migrations/20261217000000_session_version/migration.sql", import.meta.url,
  ), "utf8");
  await db.$transaction(async tx => {
    // Shadow User on this connection only. Never alter the shared test table.
    await tx.$executeRaw`CREATE TEMP TABLE "User" (id INTEGER PRIMARY KEY) ON COMMIT DROP`;
    await tx.$executeRaw`INSERT INTO pg_temp."User" VALUES (1)`;
    await tx.$executeRawUnsafe(migration);
    await tx.$executeRaw`INSERT INTO pg_temp."User" (id) VALUES (2)`;
    const rows = await tx.$queryRaw`SELECT id, "sessionVersion" FROM pg_temp."User" ORDER BY id`;
    expect(rows).toEqual([{ id: 1, sessionVersion: 0 }, { id: 2, sessionVersion: 0 }]);
  });
});
