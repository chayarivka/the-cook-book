import { randomUUID } from "node:crypto";
import express, { type Response } from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { authenticate, requireCsrf, requireOrigin } from "../src/middlewares/auth.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { ownership, requireOwned, ResourceNotFound } from "../src/repositories/ownership.js";
import { authService, type Identity } from "../src/services/auth.js";
import { csrfToken, issueSession, lifetime } from "../src/services/session.js";
import { db } from "./testDatabase.js";
import { testAuth } from "./testAuth.js";

const service = authService(db, 10, testAuth.jwtKey);
const app = express();
app.use(requireOrigin(testAuth), authenticate(service, testAuth));
const select = { id: true };

app.get("/lists/:id", async (req, res: Response<unknown, Identity>) => {
  const where = ownership(res.locals.session).owned(Number(req.params.id));
  res.json(requireOwned(await db.shoppingList.findUnique({ where, select })));
});

app.post("/lists/:parent/:id", requireCsrf(testAuth), express.json(),
  async (req, res: Response<unknown, Identity>) => {
    const where = ownership(res.locals.session).inList(Number(req.params.parent), Number(req.params.id));
    res.json(requireOwned(await db.shoppingListItem.findUnique({ where, select })));
  });
app.get("/recipes/:parent/:id", async (req, res: Response<unknown, Identity>) => {
  const where = ownership(res.locals.session).inRecipe(Number(req.params.parent), Number(req.params.id));
  res.json(requireOwned(await db.recipeStep.findUnique({ where, select })));
});
app.use(errorHandler);

const users: number[] = [];
async function account() {
  const user = await db.user.create({
    data: { email: randomUUID() + "@example.test", fullName: "Test", passwordHash: randomUUID() },
    select,
  });
  users.push(user.id);
  const list = await db.shoppingList.create({
    data: { userId: user.id, name: "Private", items: {
      create: { ingredientName: "Rice", unit: "AsNeeded" },
    } },
    include: { items: true },
  });
  const { token, jti } = await issueSession(user.id, 0, testAuth.jwtKey);
  return {
    userId: user.id, list: list.id, item: list.items[0].id,
    cookie: testAuth.cookieName + "=" + token,
    csrf: csrfToken(jti, testAuth.csrfKey),
  };
}

let a: Awaited<ReturnType<typeof account>>;
let b: typeof a;
let other: number;
beforeAll(async () => {
  a = await account();
  b = await account();
  other = (await db.shoppingList.create({ data: { userId: a.userId, name: "Other" } })).id;
});
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => {
  await db.recipe.deleteMany({ where: { userId: { in: users } } });
  await db.category.deleteMany({ where: { userId: { in: users } } });
  await db.shoppingList.deleteMany({ where: { userId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});

const read = (id: number) => request(app).get("/lists/" + id);
const nested = (parent: number, item: number) =>
  request(app).post(`/lists/${parent}/${item}`).set("Cookie", a.cookie);
const origin = testAuth.origins[0];
const authorized = (parent: number, item: number) =>
  nested(parent, item).set("Origin", origin).set("X-CSRF-Token", a.csrf);

it("allows both owners to access their own list", async () => {
  for (const owner of [a, b]) {
    await read(owner.list).set("Cookie", owner.cookie).expect(200, { id: owner.list });
  }
});

it("hides foreign lists exactly like missing lists despite forged userId", async () => {
  const missing = await read(2147483647).set("Cookie", a.cookie).expect(404);
  await read(b.list).query({ userId: b.userId }).set("Cookie", a.cookie).expect(404, missing.body);
  await read(a.list).set("Cookie", b.cookie).expect(404, missing.body);
});

it("requires both the requested parent and its owner for nested access", async () => {
  await authorized(a.list, a.item).expect(200, { id: a.item });
  await authorized(other, a.item).expect(404);
  await authorized(a.list, b.item).expect(404);
  await authorized(b.list, b.item).send({ userId: b.userId }).expect(404, { error: "Not found" });
});

it("scopes steps through their recipe even though steps have no userId", async () => {
  const userId = a.userId;
  const category = await db.category.create({ data: { userId, name: "Test" } });
  const recipe = await db.recipe.create({
    data: {
      userId, categoryId: category.id, name: "Rice", description: "Test", preparationTime: 10,
      servings: 1, difficulty: "Easy", foodType: "Pareve",
      steps: { create: { stepNumber: 1, instruction: "Cook" } },
    },
    include: { steps: true },
  });
  const id = recipe.steps[0].id;
  const path = `/recipes/${recipe.id}/${id}`;
  await request(app).get(path).set("Cookie", a.cookie).expect(200, { id });
  await request(app).get(path).set("Cookie", b.cookie).expect(404);
  await request(app).get(`/recipes/${recipe.id + 1}/${id}`).set("Cookie", a.cookie).expect(404);
});

it("requires a trusted origin and the current session's CSRF token", async () => {
  await nested(a.list, a.item).set("Origin", origin).expect(403);
  await nested(a.list, a.item).set("Origin", origin).set("X-CSRF-Token", b.csrf).expect(403);
  await nested(a.list, a.item).set("X-CSRF-Token", a.csrf).expect(403);
  await authorized(a.list, a.item).set("Origin", "https://example.invalid").expect(403);
});

it("rejects absent and expired sessions", async () => {
  await read(a.list).expect(401);
  vi.setSystemTime(Date.now() + (lifetime + 1) * 1000);
  try {
    await read(a.list).set("Cookie", a.cookie).expect(401);
  } finally {
    vi.useRealTimers();
  }
});

it("rejects a revoked session", async () => {
  const { token, jti } = await issueSession(a.userId, 0, testAuth.jwtKey);
  await service.logout(jti, new Date(Date.now() + lifetime * 1000));
  try {
    await read(a.list).set("Cookie", testAuth.cookieName + "=" + token).expect(401);
  } finally {
    await db.revokedToken.delete({ where: { jti } });
  }
});

it("fails closed on revocation and resource query failures", async () => {
  vi.spyOn(db.revokedToken, "findUnique").mockRejectedValueOnce(new Error("private"));
  await read(a.list).set("Cookie", a.cookie).expect(503, { error: "Authentication unavailable" });
  vi.spyOn(db.shoppingList, "findUnique").mockRejectedValueOnce(new Error("private"));
  await read(a.list).set("Cookie", a.cookie).expect(500, { error: "Internal server error" });
});

it("does not build an unscoped query when a filter is missing at runtime", () => {
  const session = { sessionVersion: 0, userId: a.userId, jti: randomUUID(), expiresAt: new Date() };
  // @ts-expect-error Simulate an incomplete session from untyped code.
  expect(() => ownership({ ...session, userId: undefined }).owned(b.list)).toThrow(ResourceNotFound);
  // @ts-expect-error Prisma would otherwise omit the parent ID.
  expect(() => ownership(session).inList(undefined, a.item)).toThrow(ResourceNotFound);
});
