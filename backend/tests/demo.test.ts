import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { afterEach, expect, it, vi } from "vitest";
import { seedDemo } from "../src/scripts/seedDemo.js";
import { dashboard } from "../src/services/dashboard.js";
import { register } from "../src/services/registration.js";
import * as snapshots from "../src/services/shoppingLists.js";
import { db } from "./testDatabase.js";
import { testDatabaseUrl } from "./testDatabaseUrl.js";

const emails: string[] = [];
function config() {
  const email = randomUUID() + "@example.test";
  emails.push(email);
  return {
    NODE_ENV: "test", DATABASE_URL: testDatabaseUrl(process.env), BCRYPT_COST: "10",
    DEMO_EMAIL: email, DEMO_PASSWORD: randomUUID(),
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  const email = { in: emails.splice(0) };
  const where = { user: { email } };
  await db.$transaction([
    db.recipe.deleteMany({ where }), db.shoppingList.deleteMany({ where }),
    db.ingredient.deleteMany({ where }), db.category.deleteMany({ where }),
    db.user.deleteMany({ where: { email } }),
  ]);
});

it("creates one complete cookbook concurrently and preserves edits on rerun", async () => {
  const env = config();
  const results = await Promise.all([seedDemo(env), seedDemo(env)]);
  expect(results.sort()).toEqual(["created", "unchanged"]);
  const user = await db.user.findFirstOrThrow({ where: { email: env.DEMO_EMAIL } });
  expect(await bcrypt.compare(env.DEMO_PASSWORD, user.passwordHash)).toBe(true);
  const session = { userId: user.id, sessionVersion: 0, jti: randomUUID(), expiresAt: new Date() };
  const stats = await dashboard(db, session);
  expect(stats).toMatchObject({ recipeCount: 12, favoriteCount: 4, shoppingListCount: 2 });
  expect(stats.categories).toHaveLength(5);
  const lists = await db.shoppingList.findMany({ where: { userId: user.id }, include: { items: true } });
  for (const list of lists) expect(list.items.filter(i => i.isPurchased)).toHaveLength(1);
  const items = lists.flatMap(list => list.items);
  expect(items.find(i => i.ingredientName === "שוקי עוף")?.quantity?.toFixed()).toBe("12");
  expect(items.find(i => i.ingredientName === "חלב")?.quantity?.toFixed()).toBe("280");
  const id = stats.recentRecipes[0].id;
  await db.recipe.update({ where: { id }, data: { name: "עריכה אישית" } });
  await db.shoppingList.delete({ where: { id: lists[0].id } });
  expect(await seedDemo({ ...env, DEMO_EMAIL: env.DEMO_EMAIL.toUpperCase() })).toBe("unchanged");
  expect(await db.recipe.findUnique({ where: { id } })).toMatchObject({ name: "עריכה אישית" });
  expect(await dashboard(db, session)).toMatchObject({ recipeCount: 12, shoppingListCount: 1 });
});

it("never adopts an existing account or changes its password or content", async () => {
  const env = config();
  const password = randomUUID();
  const { id } = await register(db, 10, { email: env.DEMO_EMAIL, fullName: "בדיקה", password });
  expect(await seedDemo(env)).toBe("unchanged");
  expect(await seedDemo(config())).toBe("created");
  const original = await db.user.findUniqueOrThrow({ where: { id }, include: { _count: true } });
  expect(await bcrypt.compare(password, original.passwordHash)).toBe(true);
  expect(original._count).toEqual({ categories: 5, recipes: 0, ingredients: 0, shoppingLists: 0 });
});

it("rolls back the account and all children when the second snapshot fails", async () => {
  const env = config();
  const original = snapshots.createSnapshot;
  const create = vi.spyOn(snapshots, "createSnapshot")
    .mockImplementationOnce(original)
    .mockRejectedValueOnce(new Error("snapshot failed"));
  await expect(seedDemo(env)).rejects.toThrow("snapshot failed");
  expect(create).toHaveBeenCalledTimes(2);
  expect(await db.user.count({ where: { email: env.DEMO_EMAIL } })).toBe(0);
});

it("rejects production, ambiguous destinations and invalid credentials before writing", async () => {
  const env = config();
  for (const invalid of [
    { NODE_ENV: "production" }, { NODE_ENV: undefined }, { DATABASE_URL: env.DATABASE_URL + "?host=example.org" },
    { DATABASE_URL: process.env.DATABASE_URL }, { DEMO_EMAIL: undefined }, { DEMO_PASSWORD: undefined },
    { DEMO_PASSWORD: "" },
  ]) {
    await expect(seedDemo({ ...env, ...invalid })).rejects.toThrow(/Expected a local|Invalid demo/);
  }
  expect(await db.user.count({ where: { email: env.DEMO_EMAIL } })).toBe(0);
});
