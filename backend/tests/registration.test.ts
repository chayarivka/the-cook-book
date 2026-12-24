import { testAuth } from "./testAuth.js";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import request from "supertest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import * as repository from "../src/repositories/registration.js";
import { db } from "./testDatabase.js";

let app: ReturnType<typeof createApp>;
beforeEach(() => { app = createApp(db, 10, testAuth); });
const endpoint = "/api/auth/register";
const emails: string[] = [];

function registration() {
  const email = randomUUID() + "@example.test";
  emails.push(email);
  return { fullName: "  נועה כהן  ", email, password: randomUUID() };
}

function post(body: object) {
  return request(app).post(endpoint).set("Origin", testAuth.origins[0]).send(body);
}

// HTTP requests commit independently, including concurrent requests.
// Remove only records belonging to this case's randomly generated addresses.
afterEach(async () => {
  vi.restoreAllMocks();
  if (!emails.length) return;
  const email = { in: emails.splice(0) };
  await db.$transaction([
    db.category.deleteMany({ where: { user: { email } } }),
    db.user.deleteMany({ where: { email } }),
  ]);
});

it("creates a normalized account with a safe response, hashed password and private categories", async () => {
  const input = registration();
  const result = await post({ ...input, email: "  " + input.email.toUpperCase() + "\t" }).expect(201);
  expect(result.headers["set-cookie"]).toBeUndefined();
  expect(result.body).toEqual({ id: expect.any(Number) });
  const user = await db.user.findUniqueOrThrow({
    where: { id: result.body.id }, include: { categories: true, recipes: true },
  });
  expect(user.email).toBe(input.email);
  expect(user.fullName).toBe("נועה כהן");
  expect(await bcrypt.compare(input.password, user.passwordHash)).toBe(true);
  expect(bcrypt.getRounds(user.passwordHash)).toBe(10);
  expect(user.recipes).toHaveLength(0);
  expect(user.categories.filter(c => c.isDefault).map(c => c.name)).toEqual(["ללא קטגוריה"]);
  expect(user.categories.map(c => c.name).sort()).toEqual(
    ["ללא קטגוריה", "סלטים", "מרקים", "מנות עיקריות", "קינוחים"].sort(),
  );
});

it("rejects normalized duplicates without returning another user's data", async () => {
  const first = registration();
  await post(first).expect(201);
  const response = await post({ ...registration(), email: first.email.toUpperCase() }).expect(409);
  expect(response.body).toEqual({ error: "Email already registered" });
});

it("commits only one account and category set in a race", async () => {
  const input = registration();
  const responses = await Promise.all([post(input), post({ ...input, email: input.email.toUpperCase() })]);
  expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
  const users = await db.user.findMany({ where: { email: input.email }, select: { categories: true } });
  expect(users).toHaveLength(1);
  expect(users[0].categories).toHaveLength(5);
});

it("keeps each user's categories separate and excludes other users from responses", async () => {
  const first = await post(registration()).expect(201);
  const second = await post(registration()).expect(201);
  expect(second.body).toEqual({ id: expect.any(Number) });
  expect(second.body.id).not.toBe(first.body.id);
  for (const userId of [first.body.id, second.body.id]) {
    expect(await db.category.count({ where: { userId } })).toBe(5);
    expect(await db.category.count({ where: { userId, isDefault: true } })).toBe(1);
  }
});

it("rolls back the account and categories on a real category constraint violation", async () => {
  const input = registration();
  let createdId: number | undefined;
  vi.spyOn(repository, "insertCategories").mockImplementationOnce(async (tx, userId) => {
    createdId = userId;
    await tx.category.create({ data: { userId, name: "Soup" } });
    await tx.category.create({ data: { userId, name: " SOUP " } });
  });
  await post(input).expect(500, { error: "Internal server error" });
  expect(createdId).toBeTypeOf("number");
  expect(await db.user.count({ where: { email: input.email } })).toBe(0);
  expect(await db.category.count({ where: { userId: createdId } })).toBe(0);
});

it.each([
  { fullName: undefined }, { fullName: "  " }, { fullName: "a".repeat(101) },
  { email: undefined }, { email: "not an address" }, { email: "a".repeat(250) + "@example.test" },
  { password: undefined }, { password: "short" }, { password: " ".repeat(20) },
  { password: "א".repeat(37) }, { password: "a".repeat(73) }, { role: "admin" },
])("rejects invalid registration %# without echoing input", async invalid => {
  const input = { ...registration(), ...invalid };
  const response = await post(input).expect(400);
  expect(response.body.error).toBe("Invalid registration");
  expect(Object.keys(response.body.fields)).toHaveLength(1);
  if (input.password) expect(response.text).not.toContain(input.password);
  expect(await db.user.count({ where: { email: emails[0] } })).toBe(0);
});

it("handles malformed JSON safely", async () => {
  await request(app).post(endpoint).set("Origin", testAuth.origins[0]).type("json").send('{"password":')
    .expect(400, { error: "Invalid request body" });
});

it("counts successful and invalid registrations per IP independently of login", async () => {
  expect(app.get("trust proxy")).toBe(false);
  const input = registration();
  await post(input).expect(201);
  for (let i = 1; i < 20; i++) await post({}).expect(400);
  const blocked = registration();
  const response = await post(blocked).set("X-Forwarded-For", "192.0.2.1")
    .expect(429, { error: "Too many registration attempts" });
  expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(response.headers["retry-after"])).toBeLessThanOrEqual(900);
  expect(await db.user.count({ where: { email: blocked.email } })).toBe(0);
  await request(app).post("/api/auth/login").set("Origin", testAuth.origins[0])
    .send({ email: input.email, password: input.password }).expect(200);
});
