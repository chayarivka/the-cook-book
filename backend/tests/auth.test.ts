import * as users from "../src/repositories/users.js";
import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { decodeJwt, SignJWT } from "jose";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { readAuthConfig } from "../src/config/auth.js";
import * as repository from "../src/repositories/auth.js";
import { testAuth } from "./testAuth.js";
import { db } from "./testDatabase.js";

const origin = testAuth.origins[0];
const email = randomUUID() + "@example.test";
const password = randomUUID() + randomUUID();
const wrong = randomUUID();
const fullName = "Test User";
const revoked: string[] = [];
let id: number;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  const user = await db.user.create({
    data: { fullName, email, passwordHash: await bcrypt.hash(password, 10) },
    select: { id: true },
  });
  id = user.id;
});
beforeEach(() => { app = createApp(db, 10, testAuth); });
afterEach(() => { vi.restoreAllMocks(); });
afterAll(async () => {
  if (!id) return;
  await db.revokedToken.deleteMany({ where: { jti: { in: revoked } } });
  await db.user.delete({ where: { id } });
});

function login(address = email, secret = password, from = origin) {
  return request(app).post("/api/auth/login").set("Origin", from)
    .send({ email: address, password: secret });
}

async function session(from = origin) {
  const response = await login(email, password, from).expect(200);
  const header = response.headers["set-cookie"][0] as string;
  const cookie = header.split(";")[0];
  const token = cookie.split("=")[1];
  return { header, cookie, token, csrf: response.headers["x-csrf-token"] as string };
}

function me(cookie: string) {
  return request(app).get("/api/auth/me").set("Cookie", cookie);
}

function logout(cookie: string, csrf: string, from = origin) {
  return request(app).post("/api/auth/logout").set("Cookie", cookie)
    .set("Origin", from).set("X-CSRF-Token", csrf);
}

it("normalizes login, returns public fields only and refreshes identity from PostgreSQL", async () => {
  const result = await login(" " + email.toUpperCase() + " ").expect(200);
  expect(result.body).toEqual({ id, fullName, email });
  expect(result.headers["cache-control"]).toBe("no-store");
  const cookie = result.headers["set-cookie"][0].split(";")[0];
  await db.user.update({ where: { id }, data: { fullName: "Updated" } });
  try {
    const current = await me(cookie).expect(200, { id, fullName: "Updated", email });
    expect(current.headers["x-csrf-token"] === result.headers["x-csrf-token"]).toBe(true);
    expect(current.headers["cache-control"]).toBe("no-store");
  } finally {
    await db.user.update({ where: { id }, data: { fullName } });
  }
});

it("gives identical failures without cookies or sensitive logs", async () => {
  const logs = ["log", "warn", "error", "info", "debug"] as const;
  const spies = logs.map(method => vi.spyOn(console, method).mockImplementation(() => {}));
  const { token, csrf } = await session();
  for (const response of [await login(email, wrong), await login("missing-" + email)]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Invalid email or password" });
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.headers["x-csrf-token"]).toBeUndefined();
  }
  await me("cookbook_session=" + token + "bad").expect(401);
  const output = JSON.stringify(spies.map(s => s.mock.calls));
  expect([token, csrf, password, wrong, email, "$2b$"].some(value => output.includes(value))).toBe(false);
});

it.each([false, true])("sets and clears host-only cookies, production=%s", async production => {
  const from = production ? "https://app.example.test" : origin;
  if (production) {
    app = createApp(db, 10, readAuthConfig({
      NODE_ENV: "production", ALLOWED_ORIGINS: from,
      JWT_SECRET: testAuth.jwtKey.toString("base64"), CSRF_SECRET: testAuth.csrfKey.toString("base64"),
    }));
  }
  const { header, cookie, token, csrf } = await session(from);
  const restored = await me(cookie).set("Origin", from).expect(200);
  expect(restored.headers["access-control-allow-origin"]).toBe(from);
  expect(restored.headers["access-control-allow-credentials"]).toBe("true");
  expect(restored.headers["access-control-expose-headers"]).toContain("X-CSRF-Token");
  expect(restored.headers["x-csrf-token"] === csrf).toBe(true);
  expect(restored.headers["strict-transport-security"]).toBe(production ? "max-age=31536000" : undefined);
  const claims = decodeJwt(token);
  expect(claims.exp! - claims.iat!).toBe(7200);
  expect(Object.keys(claims).sort()).toEqual(["aud", "exp", "iat", "iss", "jti", "sessionVersion", "sub"]);
  revoked.push(claims.jti!);
  const response = await logout(cookie, csrf, from).expect(204);
  const cleared = response.headers["set-cookie"][0];
  expect(header.includes("Max-Age=7200")).toBe(true);
  expect(cleared).toContain("Expires=Thu, 01 Jan 1970");
  for (const value of [header, cleared]) {
    expect(value.startsWith(production ? "__Host-cookbook_session=" : "cookbook_session=")).toBe(true);
    const attrs = value.split("; ").slice(1);
    expect(attrs).toEqual(expect.arrayContaining(["Path=/", "HttpOnly", "SameSite=Lax"]));
    expect(attrs.includes("Secure")).toBe(production);
    expect(value.includes("Domain=")).toBe(false);
  }
});

it("requires origin for writes, allows same-origin GET without Origin and restricts preflight", async () => {
  for (const path of ["login", "register", "logout"]) {
    await request(app).post("/api/auth/" + path).send({}).expect(403);
  }
  await login(email, password, "https://untrusted.example").expect(403);
  const denied = await request(app).options("/api/auth/logout").set("Origin", "https://untrusted.example")
    .set("Access-Control-Request-Method", "POST").expect(403);
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  expect(denied.headers["access-control-allow-credentials"]).toBeUndefined();
  const preflight = await request(app).options("/api/auth/logout").set("Origin", origin)
    .set("Access-Control-Request-Method", "POST").expect(204);
  expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
  expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
  expect(preflight.headers["access-control-allow-headers"]).toContain("X-CSRF-Token");
  await request(app).get("/api/auth/me").expect(401, { error: "Unauthorized" });
});

it("rejects absent, wrong, cross-session and cross-origin CSRF without revocation", async () => {
  const a = await session();
  const b = await session();
  await request(app).post("/api/auth/logout").set("Origin", origin).set("Cookie", a.cookie).expect(403);
  await logout(a.cookie, "invalid").expect(403);
  await logout(a.cookie, b.csrf).expect(403);
  await logout(a.cookie, a.csrf, "null").expect(403);
  await me(a.cookie).expect(200);
});

it("persists revocation across app instances and leaves other sessions active", async () => {
  const [a, b] = await Promise.all([session(), session()]);
  const jti = decodeJwt(a.token).jti!;
  revoked.push(jti);
  await logout(a.cookie, a.csrf).expect(204);
  expect(await db.revokedToken.count({ where: { jti } })).toBe(1);
  app = createApp(db, 10, testAuth);
  await me(a.cookie).expect(401, { error: "Unauthorized" });
  await me(b.cookie).expect(200);
});

it("does not report logout or clear cookies on failed persistence", async () => {
  const a = await session();
  vi.spyOn(repository, "revoke").mockRejectedValueOnce(new Error("private diagnostic"));
  const result = await logout(a.cookie, a.csrf).expect(503, { error: "Authentication unavailable" });
  expect(result.headers["set-cookie"]).toBeUndefined();
  await me(a.cookie).expect(200);
});

it("denies login, identity and logout without a database client", async () => {
  const a = await session();
  app = createApp(undefined, 10, testAuth);
  await login().expect(503);
  await me(a.cookie).expect(503);
  await logout(a.cookie, a.csrf).expect(503);
});

it("fails closed when revocation cannot be checked", async () => {
  const a = await session();
  vi.spyOn(repository, "activeUser").mockRejectedValueOnce(new Error("private diagnostic"));
  await me(a.cookie).expect(503);
});

it("rejects expired, forged, malformed, modified and incorrectly scoped tokens", async () => {
  const { token } = await session();
  const claims = decodeJwt(token);
  const sign = (changes: object, alg = "HS256", key = testAuth.jwtKey) =>
    new SignJWT({ ...claims, ...changes }).setProtectedHeader({ alg, typ: "JWT" }).sign(key);
  const now = Math.floor(Date.now() / 1000);
  for (const bad of [
    "malformed", token + "=", token + "abcd", await sign({ iat: now - 7201, exp: now - 1 }),
    await sign({}, "HS256", randomBytes(32)), await sign({}, "HS384"),
    await sign({ iss: "other" }), await sign({ aud: "other" }), await sign({ sub: "0" }),
    await sign({ sessionVersion: undefined }), await sign({ sessionVersion: "0" }), await sign({ sessionVersion: -1 }),
    await sign({ jti: undefined }), await sign({ exp: now + 86400 }),
    await sign({ iat: now + 60, exp: now + 7260 }),
  ]) {
    const result = await me(testAuth.cookieName + "=" + bad).expect(401, { error: "Unauthorized" });
    expect(result.headers["set-cookie"][0]).toContain("Expires=Thu, 01 Jan 1970");
  }
});

it("limits concurrent failures across equivalent email spellings", async () => {
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) =>
    login(i % 2 ? email : " " + email.toUpperCase() + " ", wrong)));
  expect(results.map(r => r.status).sort()).toEqual([401, 401, 401, 401, 401, 429]);
  expect(results.find(r => r.status === 429)?.headers["retry-after"]).toBeDefined();
});

it("counts failures across accounts and ignores untrusted forwarding headers", async () => {
  for (let i = 1; i <= 21; i++) {
    await login(i + email, wrong).set("X-Forwarded-For", "192.0.2." + i)
      .expect(i <= 20 ? 401 : 429);
  }
}, 15000);

it("does not count completed successes as failures", async () => {
  for (let i = 0; i < 6; i++) await login().expect(200);
});

it("counts short password attempts against the same normalized account", async () => {
  for (let i = 0; i < 5; i++) await login(email, "short").expect(401);
  await login(" " + email.toUpperCase() + " ").expect(429);
});

it("does not accept a password with a truncated bcrypt suffix", async () => {
  await login(email, password + "x").expect(401);
});

it("rejects authenticated writes without Origin even with a valid CSRF token", async () => {
  const a = await session();
  await request(app).post("/api/auth/logout").set("Cookie", a.cookie)
    .set("X-CSRF-Token", a.csrf).expect(403);
  await me(a.cookie).expect(200);
});

type ClientSession = Awaited<ReturnType<typeof session>>;
const profile = "/api/users/me";
const passwordPath = profile + "/password";
function patch(client: ClientSession, path = profile) {
  return request(app).patch(path).set("Origin", origin).set("Cookie", client.cookie)
    .set("X-CSRF-Token", client.csrf);
}

it("limits profile writes to the authenticated user and preserves both sessions on rename", async () => {
  const a = await session();
  const b = await session();
  const other = await db.user.create({
    data: { email: randomUUID() + "@example.test", passwordHash: await bcrypt.hash(password, 10), fullName },
    select: { id: true, email: true },
  });
  try {
    const foreign = await login(other.email).expect(200);
    const cookie = foreign.headers["set-cookie"][0].split(";")[0];
    await patch(a).send({ userId: other.id, fullName: "Changed" }).expect(400);
    await patch(a).send({ email: other.email, fullName: "Changed" }).expect(400);
    await patch(a, passwordPath).send({ userId: other.id, currentPassword: password, newPassword: wrong }).expect(400);
    await patch(a).send({ fullName: " \t " }).expect(400);
    const expected = { id, email, fullName: "רות" };
    await patch(a).send({ fullName: " רות " }).expect(200, expected);
    for (const client of [a, b]) await me(client.cookie).expect(200, expected);
    await me(cookie).expect(200, { ...other, fullName });
  } finally {
    await db.user.delete({ where: { id: other.id } });
    await db.user.update({ where: { id }, data: { fullName } });
  }
});

it("requires authentication, CSRF and Origin on both profile endpoints", async () => {
  const a = await session();
  for (const path of [profile, passwordPath]) {
    await request(app).patch(path).set("Origin", origin).expect(401);
    await request(app).patch(path).set("Origin", origin).set("Cookie", a.cookie).expect(403);
    await patch(a, path).set("Origin", "https://untrusted.invalid").expect(403);
    await patch(a, path).unset("Origin").expect(403);
  }
});

it("rejects bad current credentials and invalid replacements without ending the session", async () => {
  const a = await session();
  await patch(a, passwordPath).send({ currentPassword: wrong, newPassword: randomUUID() })
    .expect(400, { error: "Incorrect current password" });
  for (const newPassword of ["short", "א".repeat(37), " ".repeat(16), wrong + "\0"]) {
    await patch(a, passwordPath).send({ currentPassword: password, newPassword }).expect(400);
  }
  await me(a.cookie).expect(200);
  await login().expect(200);
});

it("counts password failures across sessions of the same user", async () => {
  const clients = [await session(), await session()];
  for (let i = 0; i < 6; i++) {
    await patch(clients[i % 2], passwordPath).send({ currentPassword: wrong, newPassword: randomUUID() })
      .expect(i < 5 ? 400 : 429);
  }
});

it("keeps the password and sessions intact when persistence fails", async () => {
  const a = await session();
  vi.spyOn(users, "replacePassword").mockRejectedValueOnce(new Error("internal diagnostic"));
  const result = await patch(a, passwordPath).send({ currentPassword: password, newPassword: wrong })
    .expect(503, { error: "Authentication unavailable" });
  expect(result.headers["set-cookie"]).toBeUndefined();
  await me(a.cookie).expect(200);
  await login().expect(200);
});

it("commits only one simultaneous password change and rejects all older sessions", async () => {
  const clients = [await session(), await session()];
  const original = await db.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true, sessionVersion: true } });
  const replacements = [randomUUID(), randomUUID()];
  try {
    const results = await Promise.all(clients.map((client, i) => patch(client, passwordPath)
      .send({ currentPassword: password, newPassword: replacements[i] })));
    const winner = results.findIndex(r => r.status === 204);
    expect(winner).toBeGreaterThanOrEqual(0);
    expect([401, 409]).toContain(results[1 - winner].status);
    expect(results[winner].text).toBe("");
    expect(results[winner].headers["set-cookie"][0]).toContain("Expires=Thu, 01 Jan 1970");
    for (const client of clients) {
      await me(client.cookie).expect(401);
      await patch(client).expect(401);
      await patch(client, passwordPath).expect(401);
      await logout(client.cookie, client.csrf).expect(401);
      const jti = decodeJwt(client.token).jti!;
      expect(await db.revokedToken.count({ where: { jti } })).toBe(0);
    }
    await login().expect(401);
    await login(email, replacements[1 - winner]).expect(401);
    const fresh = await login(email, replacements[winner]).expect(200, { id, email, fullName });
    await me(fresh.headers["set-cookie"][0].split(";")[0]).expect(200);
    const current = await db.user.findUniqueOrThrow({ where: { id }, select: { sessionVersion: true } });
    expect(current.sessionVersion).toBe(original.sessionVersion + 1);
  } finally {
    await db.user.update({ where: { id }, data: original });
  }
});

it("blocks a rename authenticated before a concurrent password change committed", async () => {
  const a = await session();
  const b = await session();
  const original = await db.user.findUniqueOrThrow({
    where: { id }, select: { fullName: true, passwordHash: true, sessionVersion: true },
  });
  const rename = users.rename;
  vi.spyOn(users, "rename").mockImplementationOnce(async (...args) => {
    await patch(b, passwordPath).send({ currentPassword: password, newPassword: randomUUID() }).expect(204);
    return rename(...args);
  });
  try {
    await patch(a).send({ fullName: "Stale" }).expect(409, { error: "Session changed" });
    const current = await db.user.findUniqueOrThrow({
      where: { id }, select: { fullName: true, sessionVersion: true },
    });
    expect(current).toEqual({ fullName, sessionVersion: original.sessionVersion + 1 });
    await me(a.cookie).expect(401);
  } finally {
    await db.user.update({ where: { id }, data: original });
  }
});
