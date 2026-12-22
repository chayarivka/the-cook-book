import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { Prisma } from "../src/generated/prisma/client.js";
import * as repository from "../src/repositories/recipes.js";
import * as categories from "../src/repositories/categories.js";
import { csrfToken, issueSession } from "../src/services/session.js";
import { db } from "./testDatabase.js";
import { testAuth } from "./testAuth.js";

const app = createApp(db, 10, testAuth);
const url = "/api/recipes";
const origin = testAuth.origins[0];
const owners: number[] = [];

async function account() {
  const user = await db.user.create({
    data: { fullName: "Test", email: randomUUID(), passwordHash: "unused",
      categories: { create: { name: "ללא קטגוריה", isDefault: true } } },
    include: { categories: true },
  });
  owners.push(user.id);
  const { token, jti } = await issueSession(user.id, 0, testAuth.jwtKey);
  const headers = { Origin: origin, Cookie: testAuth.cookieName + "=" + token,
    "X-CSRF-Token": csrfToken(jti, testAuth.csrfKey) };
  return { userId: user.id, categoryId: user.categories[0].id, headers };
}
let a: Awaited<ReturnType<typeof account>>;
let b: typeof a;
beforeAll(async () => { a = await account(); b = await account(); });
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => {
  const where = { userId: { in: owners } };
  await db.recipe.deleteMany({ where });
  await db.shoppingList.deleteMany({ where });
  await db.ingredient.deleteMany({ where });
  await db.category.deleteMany({ where });
  await db.user.deleteMany({ where: { id: where.userId } });
});

function payload(name = "לחם") {
  return {
    name, description: "לחם ביתי", servings: 8, preparationTime: 45, categoryId: a.categoryId,
    foodType: "Pareve", difficulty: "Easy",
    ingredients: [
      { name: "Flour", quantity: "99999999.9999", unit: "Gram" },
      { name: "מלח", quantity: null, unit: "ToTaste" },
      { name: "flour", quantity: "1.2500", unit: "Cup" },
    ],
    steps: [{ instruction: "לערבב" }, { instruction: "לאפות" }],
  };
}
const post = (body = payload(), owner = a) => request(app).post(url).set(owner.headers).send(body);
const path = (id: number) => url + "/" + id;
const get = (id: number) => request(app).get(path(id)).set(a.headers);
const put = (id: number, body = payload()) => request(app).put(path(id)).set(a.headers).send(body);
const remove = (id: number) => request(app).delete(path(id)).set(a.headers);
const personal = (name: string) => db.category.create({ data: { name, userId: a.userId } });

it("lists owned summaries, returns exact detail fields and reuses canonical ingredients", async () => {
  const list = () => request(app).get(url).set(a.headers);
  await list().expect(200, []);
  const { body } = await post().expect(201).expect("Cache-Control", "no-store");
  const { ingredients, steps, ...summary } = body;
  const { categoryId, ingredients: lines, steps: instructions, ...metadata } = payload();
  expect(summary).toEqual({ ...metadata, isFavorite: false, hasImage: false, category: { id: categoryId, name: "ללא קטגוריה" },
    id: expect.any(Number), createdAt: expect.any(String), updatedAt: expect.any(String) });
  expect(steps).toEqual(instructions.map((s, i) => ({ ...s, stepNumber: i + 1 })));
  expect(ingredients).toEqual([
    { ...lines[0], ingredientId: expect.any(Number), sortOrder: 1 },
    { ...lines[1], ingredientId: expect.any(Number), sortOrder: 2 },
    { ...lines[2], ingredientId: ingredients[0].ingredientId, name: "Flour", quantity: "1.25", sortOrder: 3 },
  ]);
  await get(body.id).expect(200, body);
  const second = await post().expect(201);
  expect(second.headers.location).toBe(path(second.body.id));
  expect(second.body.ingredients).toEqual(ingredients);
  const result = await list().expect(200);
  expect(result.body.map((r: { id: number }) => r.id)).toEqual([second.body.id, body.id]);
  expect(result.body[1]).toEqual(summary);
  await list().query({ userId: b.userId }).expect(400);
});

it("checks sessions, origins and CSRF for every write and permits PUT preflight", async () => {
  await request(app).get(url).expect(401);
  await request(app).get(path(1)).expect(401);
  for (const method of ["post", "put", "delete"] as const) {
    const call = () => request(app)[method](method === "post" ? url : path(1));
    await call().set("Origin", origin).expect(401);
    await call().set(a.headers).unset("Origin").expect(403);
    await call().set(a.headers).set("Origin", "https://invalid.example").expect(403);
    await call().set(a.headers).unset("X-CSRF-Token").expect(403);
    await call().set(a.headers).set("X-CSRF-Token", b.headers["X-CSRF-Token"]).expect(403);
  }
  await request(app).options(path(1)).set("Origin", origin).set("Access-Control-Request-Method", "PUT")
    .expect(204).expect("Access-Control-Allow-Methods", /PUT/);
});

it("isolates recipes, categories and protected fields with no unauthorized changes", async () => {
  const { body } = await post().expect(201);
  const foreign = { ...payload(), categoryId: b.categoryId };
  await request(app).get(url).set(b.headers).expect(200, []);
  await request(app).get(path(body.id)).set(b.headers).expect(404, { error: "Not found" });
  await request(app).put(path(body.id)).set(b.headers).send(foreign).expect(404);
  await request(app).delete(path(body.id)).set(b.headers).expect(404);
  await post(foreign).expect(404);
  await put(body.id, foreign).expect(404);
  const bad = await request(app).put(path(body.id)).set(a.headers)
    .send({ ...payload(), imagePath: "private", userId: b.userId, isFavorite: true, arbitrary: "private" }).expect(400);
  expect(bad.text).not.toMatch(/arbitrary|private|imagePath|userId/);
  expect(await db.ingredient.count({ where: { userId: b.userId } })).toBe(0);
  await get(body.id).expect(200, body);
});

it("rejects malformed requests and excess precision without persistence", async () => {
  for (const id of ["01", "0", "-1", "2147483648"]) await request(app).get(url + "/" + id).set(a.headers).expect(400);
  await request(app).post(url).set(a.headers).type("text").send("test").expect(415);
  await request(app).post(url).set(a.headers).type("json").send("{").expect(400);
  const write = vi.spyOn(repository, "saveParent");
  for (const patch of [{ quantity: "1.23456" }, { unit: "Ounce" }, { unit: "AsNeeded" }]) {
    const input = payload();
    Object.assign(input.ingredients[0], patch);
    const { body } = await post(input).expect(400);
    expect(body.issues[0].path.slice(0, 2)).toEqual(["ingredients", 0]);
  }
  expect(write).not.toHaveBeenCalled();
});

it("accepts maximum UTF-8 content and rejects a body above 2 MiB", async () => {
  const input = payload("🍞".repeat(150));
  input.description = "🍞".repeat(1000);
  input.ingredients = Array(100).fill({ name: "🍞".repeat(120), quantity: "99999999.9999", unit: "Milliliter" });
  input.steps = Array(100).fill({ instruction: "🍞".repeat(3000) });
  const { body } = await post(input).expect(201);
  expect(body.steps[99].stepNumber).toBe(100);
  expect(body.ingredients[99].sortOrder).toBe(100);
  await request(app).post(url).set(a.headers).type("json").send(" ".repeat(2 ** 21) + "{}").expect(413);
});

it("replaces and renumbers children, preserving private state and exact decimals", async () => {
  const { body: old } = await post().expect(201);
  const where = { id: old.id };
  const data = { imagePath: "private-path", isFavorite: true };
  await db.recipe.update({ where, data });
  const input = payload("חדש");
  input.categoryId = (await personal("bread")).id;
  input.steps.reverse();
  input.ingredients = [{ name: "Yeast", unit: "Pinch", quantity: "0.0001" }];
  const { body } = await put(old.id, input).expect(200);
  expect(body.category.id).toBe(input.categoryId);
  expect(body.createdAt).toBe(old.createdAt);
  expect(body.steps).toEqual([{ instruction: "לאפות", stepNumber: 1 }, { instruction: "לערבב", stepNumber: 2 }]);
  expect(body.ingredients).toEqual([{ ...input.ingredients[0], ingredientId: expect.any(Number), sortOrder: 1 }]);
  expect(body).not.toHaveProperty("imagePath");
  expect(body.hasImage).toBe(true);
  expect(body.isFavorite).toBe(true);
  expect(await db.recipe.findUnique({ where })).toMatchObject(data);
  await get(old.id).expect(200, body);
});

it("cascades only owned children and retains catalog and other recipes", async () => {
  const { body } = await post().expect(201);
  const other = await post().expect(201);
  await remove(body.id).expect(204);
  const where = { recipeId: body.id };
  expect(await db.recipeIngredient.count({ where })).toBe(0);
  expect(await db.recipeStep.count({ where })).toBe(0);
  expect(await db.ingredient.findUnique({ where: { id: body.ingredients[0].ingredientId } })).toBeTruthy();
  await get(other.body.id).expect(200, other.body);
  await get(body.id).expect(404);
  await put(body.id).expect(404);
  await remove(body.id).expect(404);
});

it.each(["create", "update"])("rolls back %s after real child inserts without replaying a timeout", async mode => {
  const { body: before } = await post().expect(201);
  const input = payload("rollback-" + mode);
  input.categoryId = (await personal(input.name)).id;
  input.ingredients[0].name = input.name;
  input.steps.pop();
  const original = repository.insertChildren;
  const insert = vi.spyOn(repository, "insertChildren").mockImplementationOnce(async (...args) => {
    await original(...args);
    throw new Prisma.PrismaClientKnownRequestError("timeout", { code: "P1008", clientVersion: "test" });
  });
  await (mode === "create" ? post(input) : put(before.id, input)).expect(500, { error: "Internal server error" });
  expect(insert).toHaveBeenCalledTimes(1);
  const where = { userId: a.userId, name: input.name };
  expect(await db.recipe.count({ where })).toBe(0);
  expect(await db.ingredient.count({ where })).toBe(0);
  await get(before.id).expect(200, before);
});

it("maps only the confirmed category FK race after the ownership check", async () => {
  const category = await personal("race");
  const original = categories.find;
  vi.spyOn(categories, "find").mockImplementationOnce(async (...args) => {
    const found = await original(...args);
    await request(app).delete("/api/categories/" + category.id).set(a.headers).expect(204);
    return found;
  });
  await post({ ...payload(), categoryId: category.id }).expect(409, { error: "Recipe changed" });
  vi.spyOn(repository, "saveParent").mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError(
    "unrelated", { clientVersion: "test", code: "P2003" },
  ));
  await post().expect(500);
});

it("keeps one GET snapshot even when a PUT commits after the snapshot starts", async () => {
  const { body: old } = await post().expect(201);
  const original = repository.detail;
  vi.spyOn(repository, "detail").mockImplementationOnce(async (tx, session, id) => {
    const [snapshot] = await tx.$queryRaw<{ level: string }[]>`SELECT current_setting('transaction_isolation') AS level`;
    expect(snapshot.level).toBe("repeatable read");
    await put(id, { ...payload("edited"), ingredients: [payload().ingredients[1]], steps: [{ instruction: "new" }] }).expect(200);
    return original(tx, session, id);
  });
  await get(old.id).expect(200, old);
  expect((await get(old.id)).body.name).toBe("edited");
});

// Start the competing HTTP request while the first transaction still holds
// the parent row (PUT) or an uncommitted normalized ingredient key (POST).
it.each(["create", "update", "delete"])("observes a blocked concurrent %s", async mode => {
  const { body: old } = await post().expect(201);
  const first = payload("first");
  first.ingredients[0].name = "Race " + mode;
  const second = payload("second");
  second.ingredients = [{ name: first.ingredients[0].name.toUpperCase(), quantity: "2", unit: "Gram" }];
  second.steps = [{ instruction: "second" }];
  let pending!: Promise<request.Response>;
  const original = repository.insertChildren;
  vi.spyOn(repository, "insertChildren").mockImplementationOnce(async (...args) => {
    const [tx] = args;
    const [level] = await tx.$queryRaw<{ iso: string }[]>`SELECT current_setting('transaction_isolation') AS iso`;
    expect(level.iso).toBe("read committed");
    const next = mode === "create" ? post(second) : mode === "update" ? put(old.id, second) : remove(old.id);
    pending = next.then(response => response);
    await vi.waitFor(async () => {
      const [row] = await tx.$queryRaw<{ blocked: boolean }[]>`
        SELECT EXISTS (SELECT FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS blocked`;
      expect(row.blocked).toBe(true);
    }, { timeout: 2500 });
    await original(...args);
  });
  const initial = await (mode === "create" ? post(first).expect(201) : put(old.id, first).expect(200));
  const last = await pending;
  if (mode === "delete") {
    expect(last.status).toBe(204);
    await get(old.id).expect(404);
    return;
  }
  expect(last.status).toBe(mode === "create" ? 201 : 200);
  expect(last.body.name).toBe("second");
  expect(last.body.steps).toEqual([{ instruction: "second", stepNumber: 1 }]);
  expect(last.body.ingredients).toEqual([{ ...second.ingredients[0], name: first.ingredients[0].name,
    ingredientId: initial.body.ingredients[0].ingredientId, sortOrder: 1 }]);
  await get(last.body.id).expect(200, last.body);
});

it("rejects stale sessions before access and unsupported IDs in nested writes", async () => {
  const stale = await account();
  await db.user.update({ where: { id: stale.userId }, data: { sessionVersion: { increment: 1 } } });
  await request(app).get(url).set(stale.headers).expect(401);
  await request(app).post(url).set(stale.headers).send(payload()).expect(401);
  const input = payload();
  const { body } = await request(app).post(url).set(a.headers).send({
    ...input, ingredients: [{ ...input.ingredients[0], ingredientId: 99 }],
    steps: [{ ...input.steps[0], id: 42 }],
  }).expect(400);
  expect(body.issues).toEqual([
    { path: ["ingredients", 0], code: "unexpected_fields" },
    { path: ["steps", 0], code: "unexpected_fields" },
  ]);
});

it.each(["q=", "q=%00", "q=%ZZ", "q=%FF", "q=" + "a".repeat(151), "q=x&q=y", "categoryId=01", "categoryId=2147483648",
  "maxPreparationTime=0", "maxPreparationTime=1.5", "foodType=Fish", "sort=desc", "sort[]=time", "favorite=true",
])("rejects malformed collection parameter %s", async query => {
  await request(app).get(url + "?" + query).set(a.headers).expect(400);
});

it("matches literal substrings across fields without duplicates or cross-owner results", async () => {
  const owner = await account();
  const marker = "Cake%_\\";
  const saved = (await post({ ...payload(marker), categoryId: owner.categoryId, description: "Vanilla" }, owner).expect(201)).body;
  await post({ ...payload("CakeXYZ"), categoryId: owner.categoryId, ingredients: [payload().ingredients[1]] }, owner).expect(201);
  await request(app).post(url).set(b.headers).send({ ...payload(marker), categoryId: b.categoryId }).expect(201);
  for (const q of ["caKe%_", "%", "_", "\\", "NILL", "fLOuR"]) {
    const { body } = await request(app).get(url).set(owner.headers).query({ q }).expect(200);
    expect(body.map((row: { id: number }) => row.id)).toEqual([saved.id]);
    expect(body[0]).not.toHaveProperty("ingredients");
  }
  await request(app).get(url).set(owner.headers).query({ categoryId: b.categoryId }).expect(200, []);
});

it("combines inclusive time, category, food type and Hebrew search with deterministic ordering", async () => {
  const owner = await account();
  const save = async (name: string, overrides = {}) =>
    (await post({ ...payload(name), categoryId: owner.categoryId, ...overrides }, owner).expect(201)).body.id;
  const first = await save("ביצה");
  const second = await save("תפוח", { preparationTime: 25 });
  const third = await save("ביצה");
  await save("דג", { foodType: "Meat" });
  const other = await db.category.create({ data: { name: "אחר", userId: owner.userId } });
  await save("פרי", { categoryId: other.id });
  await save("עוגה", { preparationTime: 46 });
  await save("מרק", { ingredients: [payload().ingredients[0]] });
  const filters = { q: "מלח", foodType: "Pareve", categoryId: owner.categoryId, maxPreparationTime: 45 };
  for (const [sort, expected] of Object.entries({
    recent: [third, second, first], time: [second, third, first], alphabetical: [third, first, second],
  })) {
    const { body } = await request(app).get(url).set(owner.headers).query({ ...filters, sort }).expect(200);
    expect(body.map((r: { id: number }) => r.id)).toEqual(expected);
  }
  await request(app).get(url).set(owner.headers).query({ ...filters, maxPreparationTime: 24 }).expect(200, []);
});

const favoritePath = (id: number) => path(id) + "/favorite";

it("sets explicit favorite state, preserves content and composes favorites with every list filter", async () => {
  const owner = await account();
  const save = async (name: string, time: number) => (await post({
    ...payload(name), categoryId: owner.categoryId, preparationTime: time,
  }, owner).expect(201)).body;
  const first = await save("לחם", 45);
  const second = await save("לחמנייה", 15);
  await save("חלה", 20);
  const set = (id: number, isFavorite: boolean) => request(app).patch(favoritePath(id)).set(owner.headers)
    .send({ isFavorite }).expect(200, { id, isFavorite });
  await set(first.id, true);
  await set(first.id, true);
  await set(second.id, true);
  const read = await request(app).get(path(first.id)).set(owner.headers).expect(200);
  expect(read.body).toEqual({ ...first, updatedAt: expect.any(String), isFavorite: true });
  const query = { favoritesOnly: "true", q: "מלח", categoryId: owner.categoryId, foodType: "Pareve",
    maxPreparationTime: 45, sort: "time" };
  const list = (params = query) => request(app).get(url).set(owner.headers).query(params).expect(200);
  expect((await list()).body.map((row: { id: number }) => row.id)).toEqual([second.id, first.id]);
  expect((await list({ ...query, maxPreparationTime: 14 })).body).toEqual([]);
  expect((await list({ ...query, foodType: "Dairy" })).body).toEqual([]);
  await set(first.id, false);
  const remaining = (await list()).body;
  expect(remaining).toHaveLength(1);
  expect(remaining[0]).toMatchObject({ id: second.id, isFavorite: true });
  expect((await request(app).get(url).set(owner.headers)).body).toHaveLength(3);
});

it("protects favorite writes and returns indistinguishable missing and foreign responses", async () => {
  const { body } = await post().expect(201);
  const route = favoritePath(body.id);
  const input = { isFavorite: true };
  await request(app).patch(route).set("Origin", origin).send(input).expect(401);
  await request(app).patch(route).set(a.headers).unset("X-CSRF-Token").send(input).expect(403);
  await request(app).patch(route).set(a.headers).unset("Origin").send(input).expect(403);
  await request(app).patch(route).set(a.headers).set("Origin", "https://invalid.example").send(input).expect(403);
  const missing = await request(app).patch(favoritePath(2147483647)).set(b.headers).send(input).expect(404);
  await request(app).patch(route).set(b.headers).send(input).expect(404, missing.body);
  expect((await get(body.id)).body.isFavorite).toBe(false);
  await request(app).patch(route).set(a.headers).send(input).expect(200);
  await request(app).get(url).set(b.headers).query({ favoritesOnly: "true" }).expect(200, []);
});

it("accepts only a boolean favorite body and a valid ID", async () => {
  const { body } = await post().expect(201);
  const patch = () => request(app).patch(favoritePath(body.id)).set(a.headers);
  for (const value of [{}, { isFavorite: 1 }, { isFavorite: "true" }, { isFavorite: null },
    { isFavorite: true, userId: a.userId }, { isFavorite: true, name: "x" }, [true]]) {
    await patch().send(value).expect(400);
  }
  await patch().type("text").send("true").expect(415);
  await patch().type("json").send("{").expect(400);
  await request(app).patch(favoritePath(0)).set(a.headers).send({ isFavorite: true }).expect(400);
  expect((await get(body.id)).body.isFavorite).toBe(false);
});

it.each(["false", "1", "TRUE", "", "true&favoritesOnly=true"])("rejects favoritesOnly=%s", async value => {
  await request(app).get(url + "?favoritesOnly=" + value).set(a.headers).expect(400);
});

const dashboard = "/api/dashboard";
it("requires authentication for dashboard statistics", async () => {
  await request(app).get(dashboard).expect(401);
});

it("returns a private empty dashboard with the default category", async () => {
  const owner = await account();
  const { body } = await request(app).get(dashboard).set(owner.headers).expect("Cache-Control", "no-store").expect(200);
  expect(body).toEqual({
    recipeCount: 0, favoriteCount: 0, shoppingListCount: 0, recentRecipes: [],
    categories: [{ id: owner.categoryId, name: "ללא קטגוריה", isDefault: true }],
  });
});

it("counts only owned records and returns six newest safe summaries with stable ties", async () => {
  const owner = await account();
  const { userId, categoryId } = owner;
  await db.shoppingList.createMany({ data: [userId, b.userId].map(userId => ({ userId, name: "list" })) });
  const ids: number[] = [];
  for (let i = 0; i < 7; i++) {
    const { body } = await post({ ...payload(), categoryId }, owner).expect(201);
    ids.push(body.id);
  }
  await db.recipe.updateMany({ where: { userId }, data: { createdAt: new Date(0) } });
  await db.recipe.updateMany({ where: { id: { in: [ids[0], ids[6]] } }, data: { isFavorite: true } });
  await post({ ...payload(), categoryId: b.categoryId }, b).expect(201);
  const { body } = await request(app).get(dashboard).set(owner.headers).expect(200);
  expect(body).toMatchObject({ recipeCount: 7, favoriteCount: 2, shoppingListCount: 1, categories: [{ id: categoryId }] });
  const all = await request(app).get(url).set(owner.headers).expect(200);
  expect(body.recentRecipes).toEqual(all.body.slice(0, 6));
  expect(body.recentRecipes.map((r: { id: number }) => r.id)).toEqual(ids.reverse().slice(0, 6));
});

const previewUrl = "/api/shopping-lists/preview";
const preview = (recipes: unknown[]) => request(app).post(previewUrl).set(a.headers).send({ recipes });

it("protects previews with session, Origin, CSRF and JSON checks", async () => {
  await request(app).post(previewUrl).set("Origin", origin).send({}).expect(401);
  await request(app).post(previewUrl).set(a.headers).unset("Origin").send({}).expect(403);
  await request(app).post(previewUrl).set(a.headers).set("Origin", "https://foreign.test").send({}).expect(403);
  await request(app).post(previewUrl).set(a.headers).unset("X-CSRF-Token").send({}).expect(403);
  await request(app).post(previewUrl).set(a.headers).type("text").send("test").expect(415);
  await request(app).post(previewUrl).set(a.headers).type("json").send("{").expect(400);
});

it("rejects invalid selections, extra fields, duplicate IDs and oversized previews", async () => {
  const one = { recipeId: 1, servings: 1 };
  for (const value of [0, -1, 1.2, "1", null, 2147483648]) {
    await preview([{ ...one, recipeId: value }]).expect(400);
    await preview([{ ...one, servings: value }]).expect(400);
  }
  await preview([]).expect(400);
  await preview([one, { ...one, servings: 2 }]).expect(400);
  await preview([{ ...one, quantity: "1" }]).expect(400);
  await request(app).post(previewUrl).set(a.headers).send({ recipes: [one], userId: b.userId }).expect(400);
  const many = Array.from({ length: 51 }, (_, i) => ({ recipeId: 2147483647 - i, servings: 1 }));
  await preview(many).expect(400);
  await preview(many.slice(1)).expect(404);
});

it("rejects the entire preview identically for missing and foreign recipes", async () => {
  const owned = await post().expect(201);
  const foreign = await post({ ...payload(), categoryId: b.categoryId }, b).expect(201);
  const mixed = (recipeId: number) => preview([
    { recipeId: owned.body.id, servings: 10 }, { recipeId, servings: 1 },
  ]).expect(404);
  expect((await mixed(foreign.body.id)).body).toEqual((await mixed(2147483647)).body);
});

it("merges by canonical ID and unit in first occurrence order without saving", async () => {
  const gram = { name: "Cumin", quantity: "1", unit: "Gram" };
  const taste = { name: "Cumin", quantity: null, unit: "ToTaste" };
  const first = await post({ ...payload(), servings: 3, ingredients: [
    gram, { ...gram, name: "cumin" }, taste, { ...taste, unit: "AsNeeded" },
  ] }).expect(201);
  const second = await post({ ...payload(), servings: 3, ingredients: [
    { ...gram, unit: "Pinch" }, taste, gram, { ...gram, name: "Paprika" },
  ] }).expect(201);
  const [cumin, , , paprika] = second.body.ingredients;
  const requestRows = [second, first].map(r => ({ recipeId: r.body.id, servings: 1 }));
  const count = await db.shoppingList.count({ where: { userId: a.userId } });
  const { body } = await preview(requestRows).expect(200).expect("Cache-Control", "no-store");
  const base = { name: cumin.name, ingredientId: cumin.ingredientId };
  expect(body.items).toEqual([
    { ...base, unit: "Pinch", quantity: "0.3333" },
    { ...base, unit: "ToTaste", quantity: null },
    { ...base, unit: "Gram", quantity: "1" },
    { name: paprika.name, ingredientId: paprika.ingredientId, unit: "Gram", quantity: "0.3333" },
    { ...base, unit: "AsNeeded", quantity: null },
  ]);
  expect((await preview(requestRows).expect(200)).body).toEqual(body);
  expect(await db.shoppingList.count({ where: { userId: a.userId } })).toBe(count);
  expect((await get(first.body.id)).body).toEqual(first.body);
});

it("rejects underflow and exact overflow even when rounding would hide overflow", async () => {
  const line = { name: "Sugar", unit: "Gram", quantity: "0.0001" };
  const tiny = await post({ ...payload(), servings: 4, ingredients: [line] }).expect(201);
  const max = await post({ ...payload(), servings: 1, ingredients: [{ ...line, quantity: "99999999.9999" }] }).expect(201);
  const small = { recipeId: tiny.body.id, servings: 1 };
  const large = { recipeId: max.body.id, servings: 1 };
  await preview([small]).expect(422);
  await preview([large, small]).expect(422);
  expect((await preview([large]).expect(200)).body.items[0].quantity).toBe("99999999.9999");
  expect((await preview([{ ...small, servings: 2 }]).expect(200)).body.items[0].quantity).toBe("0.0001");
});

const lists = "/api/shopping-lists";
const sugar = { name: "Sugar", unit: "Gram", quantity: "1.25" };
const createList = (items = [sugar], owner = a) =>
  request(app).post(lists).set(owner.headers).send({ name: "Weekly", items }).expect(201);
const readList = (id: number) => request(app).get(lists + "/" + id).set(a.headers).expect(200);

it("creates independent snapshots, updates dashboard counts and cascades list deletion", async () => {
  const owner = await account();
  const recipe = await post({ ...payload(), categoryId: owner.categoryId }, owner).expect(201);
  const { body } = await request(app).post(lists).set(owner.headers).send({
    name: "  Weekend  ", recipes: [{ recipeId: recipe.body.id, servings: 8 }],
  }).expect(201);
  expect(body.name).toBe("Weekend");
  expect(body.items).toHaveLength(3);
  const endpoint = lists + "/" + body.id;
  const count = async () => (await request(app).get(dashboard).set(owner.headers)).body.shoppingListCount;
  expect(await count()).toBe(1);
  await request(app).put(path(recipe.body.id)).set(owner.headers).send({
    ...payload(), categoryId: owner.categoryId, ingredients: [sugar],
  }).expect(200);
  await request(app).delete(path(recipe.body.id)).set(owner.headers).expect(204);
  expect((await request(app).get(endpoint).set(owner.headers).expect(200)).body).toEqual(body);
  expect((await request(app).get(lists).set(owner.headers)).body).toMatchObject([{ id: body.id, name: body.name }]);
  await request(app).delete(endpoint).set(owner.headers).send({ updatedAt: body.updatedAt }).expect(204);
  expect(await count()).toBe(0);
  expect(await db.shoppingListItem.count({ where: { shoppingListId: body.id } })).toBe(0);
});

it("merges normalized manual lines only within units and preserves first spelling and order", async () => {
  const taste = { name: "sugar", quantity: null, unit: "ToTaste" };
  const { body } = await request(app).post(lists).set(a.headers).send({ name: "Food", items: [
    sugar, { ...sugar, name: " SUGAR " }, { ...sugar, unit: "Cup" }, taste, taste, { ...taste, unit: "AsNeeded" },
  ] }).expect(201);
  expect(body.items).toMatchObject([
    { ...sugar, quantity: "2.5" }, { ...sugar, unit: "Cup" }, taste, { ...taste, unit: "AsNeeded" },
  ]);
});

it("preserves purchased on ordinary edits, clears it on additions and advances every version", async () => {
  const { body } = await createList();
  const endpoint = lists + "/" + body.id + "/items";
  const item = endpoint + "/" + body.items[0].id;
  const bought = await request(app).patch(item).set(a.headers).send({ updatedAt: body.updatedAt, isPurchased: true }).expect(200);
  const edited = await request(app).patch(item).set(a.headers).send({ updatedAt: bought.body.updatedAt, quantity: "2" }).expect(200);
  expect(edited.body.items[0]).toMatchObject({ quantity: "2", isPurchased: true });
  const added = await request(app).post(endpoint).set(a.headers).send({
    updatedAt: edited.body.updatedAt, item: { ...sugar, name: "SUGAR" },
  }).expect(200);
  expect(added.body.items).toMatchObject([{ id: body.items[0].id, name: "Sugar", quantity: "3.25", isPurchased: false }]);
  const deleted = await request(app).delete(item).set(a.headers).send({ updatedAt: added.body.updatedAt }).expect(200);
  expect(deleted.body.items).toEqual([]);
  let previous = body.updatedAt;
  for (const result of [bought, edited, added, deleted]) {
    expect(Date.parse(result.body.updatedAt)).toBeGreaterThan(Date.parse(previous));
    previous = result.body.updatedAt;
  }
});

it("adds recipes to saved quantities without intermediate rounding or losing the item ID", async () => {
  const { body } = await createList();
  const tiny = await post({ ...payload(), servings: 4, ingredients: [{ ...sugar, quantity: "0.0001" }] }).expect(201);
  const endpoint = lists + "/" + body.id;
  const atLimit = await createList([{ ...sugar, quantity: "99999999.9999" }]);
  const recipes = [{ recipeId: tiny.body.id, servings: 1 }];
  await request(app).post(lists + "/" + atLimit.body.id + "/recipes").set(a.headers)
    .send({ updatedAt: atLimit.body.updatedAt, recipes }).expect(422);
  expect((await readList(atLimit.body.id)).body).toEqual(atLimit.body);
  await request(app).post(endpoint + "/recipes").set(a.headers).send({
    updatedAt: body.updatedAt, recipes,
  }).expect(422);
  expect((await readList(body.id)).body).toEqual(body);
  const result = await request(app).post(endpoint + "/recipes").set(a.headers).send({
    updatedAt: body.updatedAt, recipes: [{ recipeId: tiny.body.id, servings: 2 }],
  }).expect(200);
  expect(result.body.items).toEqual([{ ...body.items[0], quantity: "1.2501" }]);
  const max = await post({ ...payload(), ingredients: [{ ...sugar, quantity: "99999999.9999" }] }).expect(201);
  await request(app).post(endpoint + "/recipes").set(a.headers).send({
    updatedAt: result.body.updatedAt, recipes: [{ recipeId: max.body.id, servings: 8 }],
  }).expect(422);
  expect((await readList(body.id)).body).toEqual(result.body);
});

it("renames without changing items, rolls back failed replacement and accepts explicit clearing", async () => {
  const { body } = await createList();
  const replace = (input: object) => request(app).put(lists + "/" + body.id).set(a.headers).send(input);
  const renamed = await replace({ name: "Other", updatedAt: body.updatedAt }).expect(200);
  expect(renamed.body.items).toEqual(body.items);
  const next = { name: "Next", updatedAt: renamed.body.updatedAt };
  await replace({ ...next, items: [sugar, { ...sugar, quantity: "99999999" }] }).expect(422);
  expect((await readList(body.id)).body).toEqual(renamed.body);
  const replaced = await replace({ ...next, items: [{ ...sugar, isPurchased: true }] }).expect(200);
  expect(replaced.body.items).toMatchObject([{ ...sugar, isPurchased: true }]);
  const cleared = await replace({ ...next, updatedAt: replaced.body.updatedAt, items: [] }).expect(200);
  expect(cleared.body.items).toEqual([]);
});

it("rejects foreign parents, cross-list item IDs and foreign recipe additions without changes", async () => {
  const { body } = await createList();
  const other = await createList([sugar], b);
  const endpoint = lists + "/" + body.id;
  const version = { updatedAt: body.updatedAt };
  await request(app).get(endpoint).set(b.headers).expect(404);
  await request(app).delete(endpoint).set(b.headers).send(version).expect(404);
  await request(app).patch(endpoint + "/items/" + body.items[0].id).set(b.headers)
    .send({ ...version, isPurchased: true }).expect(404);
  for (const target of [other, await createList()]) {
    await request(app).delete(endpoint + "/items/" + target.body.items[0].id).set(a.headers).send(version).expect(404);
  }
  const foreign = await post({ ...payload(), categoryId: b.categoryId }, b).expect(201);
  await request(app).post(endpoint + "/recipes").set(a.headers)
    .send({ ...version, recipes: [{ recipeId: foreign.body.id, servings: 2 }] }).expect(404);
  expect((await readList(body.id)).body).toEqual(body);
});

it("checks authentication, Origin, CSRF, strict list and item bodies and measurement pairs", async () => {
  await request(app).get(lists).expect(401);
  await request(app).post(lists).set(a.headers).unset("Origin").send({ name: "X" }).expect(403);
  await request(app).post(lists).set(a.headers).unset("X-CSRF-Token").send({ name: "X" }).expect(403);
  for (const data of [{ name: " " }, { name: "a".repeat(121) }, { name: "x", userId: 1 },
    { name: "x", items: [{ ...sugar, unit: "AsNeeded" }] }, { name: "x", recipes: [] }]) {
    await request(app).post(lists).set(a.headers).send(data).expect(400);
  }
  const { body } = await createList();
  const endpoint = lists + "/" + body.id;
  await request(app).put(endpoint).set(a.headers).send({ name: "X" }).expect(400);
  for (const patch of [{}, { quantity: null }, { quantity: "0" }, { quantity: "1.23456" }, { isPurchased: "true" },
    { unit: "Cup" }, { updatedAt: "bad" }]) {
    await request(app).patch(endpoint + "/items/" + body.items[0].id).set(a.headers)
      .send({ updatedAt: body.updatedAt, ...patch }).expect(400);
  }
  expect((await readList(body.id)).body).toEqual(body);
});

it("allows one concurrent writer and rejects stale deletion even with a future parent timestamp", async () => {
  const { body } = await createList();
  const endpoint = lists + "/" + body.id;
  const updatedAt = "2090-01-01T00:00:00.000Z";
  await db.shoppingList.update({ where: { id: body.id }, data: { updatedAt } });
  const responses = await Promise.all(["1", "2"].map(quantity =>
    request(app).patch(endpoint + "/items/" + body.items[0].id).set(a.headers).send({ updatedAt, quantity })));
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  const winner = responses.find(r => r.status === 200)!.body;
  expect(winner.updatedAt).toBe("2090-01-01T00:00:00.001Z");
  await request(app).delete(endpoint).set(a.headers).send({ updatedAt }).expect(409);
  expect((await readList(body.id)).body).toEqual(winner);
});

it("rejects a sub-precision recipe addition without reopening a purchased item or advancing the list", async () => {
  const { body } = await request(app).post(lists).set(a.headers)
    .send({ name: "Purchased", items: [{ ...sugar, isPurchased: true }] }).expect(201);
  const tiny = await post({ ...payload(), servings: 4, ingredients: [{ ...sugar, quantity: "0.0001" }] }).expect(201);
  const result = await request(app).post(lists + "/" + body.id + "/recipes").set(a.headers)
    .send({ updatedAt: body.updatedAt, recipes: [{ recipeId: tiny.body.id, servings: 1 }] });
  expect.soft((await readList(body.id)).body).toEqual(body);
  expect(result.status).toBe(422);
});
