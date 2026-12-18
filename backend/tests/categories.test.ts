import { Prisma } from "../src/generated/prisma/client.js";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { csrfToken, issueSession } from "../src/services/session.js";
import { register } from "../src/services/registration.js";
import * as repository from "../src/repositories/categories.js";
import { db } from "./testDatabase.js";
import { testAuth } from "./testAuth.js";

const app = createApp(db, 10, testAuth);
const url = "/api/categories";
const origin = testAuth.origins[0];
const ids: number[] = [];

async function account() {
  const { id } = await register(db, 10, {
    fullName: "Test", email: randomUUID() + "@example.test", password: randomUUID(),
  });
  ids.push(id);
  const { token, jti } = await issueSession(id, 0, testAuth.jwtKey);
  const cookie = testAuth.cookieName + "=" + token;
  const headers = { Cookie: cookie, Origin: origin, "X-CSRF-Token": csrfToken(jti, testAuth.csrfKey) };
  const fallback = await db.category.findFirstOrThrow({ where: { userId: id, isDefault: true } });
  return { id, headers, fallback };
}
let a: Awaited<ReturnType<typeof account>>;
let b: typeof a;
beforeAll(async () => { a = await account(); b = await account(); });
afterAll(async () => {
  const where = { userId: { in: ids } };
  await db.recipeStep.deleteMany({ where: { recipe: where } });
  await db.recipeIngredient.deleteMany({ where: { recipe: where } });
  await db.recipe.deleteMany({ where });
  await db.ingredient.deleteMany({ where });
  await db.category.deleteMany({ where });
  await db.user.deleteMany({ where: { id: where.userId } });
});

const create = (name: string, owner = a) => request(app).post(url).set(owner.headers).send({ name });
const rename = (id: number, name: string) => request(app).patch(url + "/" + id).set(a.headers).send({ name });
const remove = (id: number, owner = a) => request(app).delete(url + "/" + id).set(owner.headers);

it("allows DELETE preflight only from permitted origins", async () => {
  await request(app).options(url + "/1").set("Origin", origin).set("Access-Control-Request-Method", "DELETE")
    .expect(204).expect("Access-Control-Allow-Methods", /DELETE/);
  await request(app).options(url).set("Origin", "https://invalid.example").expect(403);
});

it.each(["get", "post", "patch", "delete"] as const)("requires authentication on %s", async method => {
  const path = method === "get" || method === "post" ? url : url + "/1";
  await request(app)[method](path).set("Origin", origin).expect(401);
  if (method === "get") return;
  const write = () => request(app)[method](path).set("Cookie", a.headers.Cookie);
  await write().expect(403);
  await write().set("Origin", origin).expect(403);
  await write().set("Origin", origin).set("X-CSRF-Token", b.headers["X-CSRF-Token"]).expect(403);
});

it("lists only owned categories, default first, without private fields", async () => {
  await create("סודי", b).expect(201);
  const { body } = await request(app).get(url).set("Cookie", a.headers.Cookie).expect(200);
  expect(body).toHaveLength(5);
  expect(body[0]).toEqual({ id: a.fallback.id, name: "ללא קטגוריה", isDefault: true });
  expect(body.map((row: {name: string}) => row.name)).not.toContain("סודי");
});

it("rejects attempts to set ownership or default status", async () => {
  for (const field of [{ userId: b.id }, { isDefault: true }]) {
    await request(app).post(url).set(a.headers).send({ name: "Private", ...field }).expect(400);
    await request(app).patch(url + "/" + a.fallback.id).set(a.headers).send({ name: "X", ...field }).expect(400);
  }
  await request(app).delete(url + "/1e2").set(a.headers).expect(400);
});

it("treats missing and foreign categories alike, even foreign defaults", async () => {
  const { body } = await create("Other", b);
  for (const id of [body.id, b.fallback.id, 2147483647]) {
    await rename(id, "Changed").expect(404, { error: "Not found" });
    await remove(id).expect(404, { error: "Not found" });
  }
  expect(await db.category.findUnique({ where: { id: body.id } })).toMatchObject({ name: "Other" });
});

it("protects the default by flag and reserves its normalized name", async () => {
  await rename(a.fallback.id, "Test").expect(409, { error: "Protected category" });
  await remove(a.fallback.id).expect(409, { error: "Protected category" });
  await create(" ללא  קטגוריה ").expect(409, { error: "Category already exists" });
});

it("uses the normalized expression index for both writes and permits another owner", async () => {
  const { body } = await create("  Hot\u00a0  Food ").expect(201);
  expect(body).toEqual({ id: expect.any(Number), name: "Hot Food", isDefault: false });
  await create("hot food").expect(409, { error: "Category already exists" });
  await create("HOT FOOD", b).expect(201);
  await rename(body.id, "HOT FOOD").expect(200, { ...body, name: "HOT FOOD" });
  await rename(body.id, "מרקים").expect(409, { error: "Category already exists" });
  await remove(body.id).expect(204);
});

it("serializes conflicting creates, renames and deletes", async () => {
  const results = await Promise.all([create("Race"), create(" race ")]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  const id = results.find(r => r.status === 201)!.body.id;
  const other = await create("Second");
  const renamed = await Promise.all([rename(id, "Same"), rename(other.body.id, "SAME")]);
  expect(renamed.map(r => r.status).sort()).toEqual([200, 409]);
  const deleted = await Promise.all([remove(id), remove(id)]);
  expect(deleted.map(r => r.status).sort()).toEqual([204, 404]);
});

function recipe(userId: number, categoryId: number) {
  return db.recipe.create({ data: {
    userId, categoryId, name: "Rice", description: "Fixture", preparationTime: 10, servings: 2,
    difficulty: "Easy", foodType: "Pareve", isFavorite: true,
    steps: { create: { stepNumber: 1, instruction: "Mix" } },
  } });
}

it("moves only affected recipes, preserving favorites, steps and ingredient rows", async () => {
  const { body } = await create("Move");
  const first = await recipe(a.id, body.id);
  const second = await recipe(a.id, body.id);
  const existing = await recipe(a.id, a.fallback.id);
  const foreign = await recipe(b.id, b.fallback.id);
  const ingredient = await db.ingredient.create({ data: { userId: a.id, name: "Rice" } });
  const line = await db.recipeIngredient.create({ data: {
    userId: a.id, recipeId: first.id, ingredientId: ingredient.id, unit: "Gram", quantity: 10, sortOrder: 1,
  } });
  await remove(body.id).expect(204);
  for (const id of [first.id, second.id, existing.id]) {
    expect(await db.recipe.findUnique({ where: { id }, include: { steps: true } }))
      .toMatchObject({ categoryId: a.fallback.id, isFavorite: true, steps: [{ instruction: "Mix" }] });
  }
  expect(await db.recipeIngredient.findUnique({ where: { id: line.id } })).toEqual(line);
  expect(await db.recipe.findUnique({ where: { id: foreign.id } })).toEqual(foreign);
  expect(await db.category.findUnique({ where: { id: body.id } })).toBeNull();
});

it("rolls back real recipe updates if the last delete fails, without replay", async () => {
  const { body } = await create("Rollback");
  const { id } = await recipe(a.id, body.id);
  let moved: number | undefined;
  const spy = vi.spyOn(repository, "remove").mockImplementation(async tx => {
    moved = (await tx.recipe.findUniqueOrThrow({ where: { id } })).categoryId;
    throw new Error("Injected failure");
  });
  try {
    await remove(body.id).expect(500, { error: "Internal server error" });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(moved).toBe(a.fallback.id);
  } finally { spy.mockRestore(); }
  expect((await db.recipe.findUniqueOrThrow({ where: { id } })).categoryId).toBe(body.id);
  expect(await db.category.findUnique({ where: { id: body.id } })).toBeTruthy();
});

it("fails closed when the owner lacks a default", async () => {
  const owner = await account();
  const { body } = await create("Orphan", owner);
  const row = await recipe(owner.id, body.id);
  await db.category.delete({ where: { id: owner.fallback.id } });
  await remove(body.id, owner).expect(503);
  expect(await db.recipe.findUnique({ where: { id: row.id } })).toEqual(row);
});

it("edits and removes a regular registration category without affecting unrelated recipes", async () => {
  const owner = await account();
  const rows = await db.category.findMany({ where: { userId: owner.id, isDefault: false } });
  const other = await recipe(owner.id, rows[1].id);
  const path = url + "/" + rows[0].id;
  await request(app).patch(path).set(owner.headers).send({ name: "מאפים" }).expect(200);
  await remove(rows[0].id, owner).expect(204);
  expect(await db.recipe.findUnique({ where: { id: other.id } })).toEqual(other);
});

it.each([" ", "a\n", "🍐".repeat(81)])("rejects malformed names on both writes: %j", async name => {
  await create(name).expect(400);
  await rename(a.fallback.id, name).expect(400);
});

it.each([
  { code: "P2034", failures: 1, attempts: 2, status: 204 },
  { code: "P2034", failures: 3, attempts: 3, status: 409 },
  { code: "P1008", failures: 1, attempts: 1, status: 500 },
])("handles $code after $failures failures with $attempts attempts", async ({ code, failures, attempts, status }) => {
  const { body } = await create(randomUUID()).expect(201);
  const spy = vi.spyOn(repository, "remove");
  try {
    for (let i = 0; i < failures; i++) {
      spy.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Injected", { code, clientVersion: "test" }));
    }
    await remove(body.id).expect(status);
    expect(spy).toHaveBeenCalledTimes(attempts);
    expect(await db.category.count({ where: { id: body.id } })).toBe(status === 204 ? 0 : 1);
  } finally { spy.mockRestore(); }
});

it("preserves a concurrent recipe assignment between the move and delete", async () => {
  const { body } = await create("Concurrent").expect(201);
  const first = await recipe(a.id, body.id);
  let inserted = 0;
  const original = repository.remove;
  const spy = vi.spyOn(repository, "remove").mockImplementationOnce(async (...args) => {
    inserted = (await recipe(a.id, body.id)).id;
    return original(...args);
  });
  try {
    const { status } = await remove(body.id);
    expect([204, 409]).toContain(status);
    const categoryId = status === 204 ? a.fallback.id : body.id;
    expect(await db.recipe.count({ where: { id: { in: [first.id, inserted] }, categoryId } })).toBe(2);
  } finally { spy.mockRestore(); }
});
