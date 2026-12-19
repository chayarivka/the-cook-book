import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { revoke } from "../src/repositories/auth.js";
import * as repository from "../src/repositories/ingredients.js";
import { resolveIngredients } from "../src/services/ingredients.js";
import { issueSession, verifySession } from "../src/services/session.js";
import { db } from "./testDatabase.js";
import { testAuth } from "./testAuth.js";

const app = createApp(db, 10, testAuth);
const url = "/api/ingredients";
const isolationLevel = "ReadCommitted";
const ids: number[] = [];

async function account() {
  const { id } = await db.user.create({ data: { fullName: "Test", email: randomUUID(), passwordHash: "unused" } });
  ids.push(id);
  const { token } = await issueSession(id, 0, testAuth.jwtKey);
  const session = (await verifySession(token, testAuth.jwtKey))!;
  const read = (q?: string) => request(app).get(url).set("Cookie", testAuth.cookieName + "=" + token).query({ q });
  const save = (...names: string[]) => db.$transaction(tx => resolveIngredients(tx, session, names), { isolationLevel });
  return { session, read, save };
}

let a: Awaited<ReturnType<typeof account>>;
let b: typeof a;
beforeAll(async () => { a = await account(); b = await account(); });
afterAll(async () => {
  await db.ingredient.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
});

it("checks authentication, revocation and origin before serving suggestions", async () => {
  await request(app).get(url).expect(401);
  await request(app).get(url).set("Cookie", testAuth.cookieName + "=bad").expect(401);
  await a.read("a").set("Origin", "https://invalid.example").expect(403);
  const { session, read } = await account();
  await revoke(db, session.jti, session.expiresAt);
  try { await read("a").expect(401); }
  finally { await db.revokedToken.deleteMany({ where: { jti: session.jti } }); }
});

it("rejects repeated, oversized, invalid and owner-supplied queries", async () => {
  for (const extra of ["q=b", { userId: b.session.userId }, { limit: 100 }]) {
    await a.read("a").query(extra).expect(400, { error: "Invalid ingredient query" });
  }
  await a.read("x".repeat(121)).expect(400);
  await a.read("a\tb").expect(400);
});

it("skips blank searches and ranks exact, prefix and substring matches privately", async () => {
  const [suffix, prefix, exact] = await a.save("אבקת שוקולד", "שוקולד לבן", "שוקולד");
  const lookup = vi.spyOn(repository, "search");
  try {
    for (const q of [undefined, "", "  "]) await a.read(q).expect(200, []);
    expect(lookup).not.toHaveBeenCalled();
    await a.read(" שוקולד ").expect("Cache-Control", "no-store").expect(200, [exact, prefix, suffix]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(Object.keys(exact).sort()).toEqual(["id", "name"]);
    await b.read("שוקולד").expect(200, []);
  } finally { lookup.mockRestore(); }
});

it("limits results deterministically and treats punctuation literally without creating rows", async () => {
  const where = { userId: a.session.userId };
  const rows = await a.save(...Array.from({ length: 12 }, (_, i) => "קמח Type " + (20 + i)));
  await a.read("קמח   TYPE").expect(200, rows.slice(0, 10));
  const symbols = ["%", "_", "\\", "'"];
  const special = await a.save(...symbols.map(c => "חלב 3" + c));
  const before = await db.ingredient.count({ where });
  for (const [i, c] of symbols.entries()) await a.read(c).expect(200, [special[i]]);
  await a.read("absent").expect(200, []);
  expect(await db.ingredient.count({ where })).toBe(before);
});

it("preserves repeated positions, first spelling and separate owner identities", async () => {
  const [x, y, z] = await a.save(" Olive   Oil ", "מלח", "olive oil");
  expect(x).toEqual({ id: expect.any(Number), name: "Olive Oil" });
  expect(y.name).toBe("מלח");
  expect(z).toEqual(x);
  const [own, other] = await Promise.all([a.save("OLIVE OIL"), b.save("OLIVE OIL")]);
  expect(own).toEqual([x]);
  expect(other[0].id).not.toBe(x.id);
  await b.read("olive").expect(200, other);
});

it("validates the entire batch before writing and never retries an uncertain write", async () => {
  const write = vi.spyOn(repository, "resolve");
  try {
    expect(await a.save()).toEqual([]);
    await expect(a.save("valid", " ")).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
    write.mockRejectedValueOnce(new Error("timeout"));
    await expect(a.save("test")).rejects.toThrow("timeout");
    expect(write).toHaveBeenCalledTimes(1);
    write.mockResolvedValueOnce([]);
    await expect(a.save("test")).rejects.toThrow("Incomplete");
  } finally { write.mockRestore(); }
});

it("rolls new records back with the caller while keeping existing ones", async () => {
  const existing = await a.save("rice");
  await expect(db.$transaction(async tx => {
    const rows = await resolveIngredients(tx, a.session, ["Rice", "oats"]);
    expect(rows[0]).toEqual(existing[0]);
    expect(rows[1].name).toBe("oats");
    throw new Error("abort caller");
  }, { isolationLevel })).rejects.toThrow("abort caller");
  await a.read("oats").expect(200, []);
  await a.read("rice").expect(200, existing);
});

it("observes a real blocked insert then resolves the committed spelling in reverse input order", async () => {
  let waiter!: ReturnType<typeof a.save>;
  const winner = await db.$transaction(async tx => {
    const rows = await resolveIngredients(tx, a.session, ["Brown Sugar", "Butter"]);
    waiter = a.save("BUTTER", "brown   sugar");
    await vi.waitFor(async () => {
      const [result] = await tx.$queryRaw<{ blocked: boolean }[]>`
        SELECT EXISTS (SELECT FROM pg_stat_activity
          WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS blocked`;
      expect(result.blocked).toBe(true);
    }, { timeout: 2500 });
    return rows;
  }, { isolationLevel });
  expect(await waiter).toEqual([winner[1], winner[0]]);
  expect(await db.ingredient.count({ where: { userId: a.session.userId, id: { in: winner.map(r => r.id) } } })).toBe(2);
});
