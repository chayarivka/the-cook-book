import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, utimes } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import * as recipes from "../src/repositories/recipes.js";
import { reconcileImages } from "../src/scripts/reconcileImages.js";
import { imageBytes, processImage } from "../src/services/imageProcessing.js";
import { ImageStorageService, unavailable } from "../src/services/imageStorage.js";
import { csrfToken, issueSession } from "../src/services/session.js";
import { testAuth } from "./testAuth.js";
import { db } from "./testDatabase.js";

const origin = testAuth.origins[0];
const ids: number[] = [];
async function account() {
  const { id } = await db.user.create({ data: { fullName: "Image", email: randomUUID(), passwordHash: "unused" } });
  ids.push(id);
  const { token, jti } = await issueSession(id, 0, testAuth.jwtKey);
  return { Origin: origin, Cookie: testAuth.cookieName + "=" + token, "X-CSRF-Token": csrfToken(jti, testAuth.csrfKey) };
}

const picture = (background: string) => sharp({ create: { width: 64, height: 32, channels: 3, background } }).jpeg().toBuffer();
let first: Buffer, second: Buffer;
let owner: Awaited<ReturnType<typeof account>>, foreign: typeof owner;
let dir: string, recipe: string, url: string, id: number;
let store: ImageStorageService;
let app: ReturnType<typeof createApp>;
const input = { name: "Bread", description: "recipe", difficulty: "Easy", foodType: "Pareve",
  categoryId: 0, preparationTime: 5, servings: 1, ingredients: [{ name: "Salt", unit: "ToTaste", quantity: null }],
  steps: [{ instruction: "Mix" }] };

beforeAll(async () => {
  owner = await account();
  foreign = await account();
  input.categoryId = (await db.category.create({ data: { userId: ids[0], name: "test" } })).id;
  first = await picture("red");
  second = await picture("blue");
});
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "recipe-images-"));
  store = await ImageStorageService.create(dir);
  app = createApp(db, 10, testAuth, store);
  const result = await request(app).post("/api/recipes").set(owner).send(input).expect(201);
  id = result.body.id;
  recipe = "/api/recipes/" + id;
  url = recipe + "/image";
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.recipe.deleteMany({ where: { id, userId: ids[0] } });
  await rm(dir, { recursive: true, force: true });
});
afterAll(async () => {
  const where = { userId: { in: ids } };
  await db.ingredient.deleteMany({ where });
  await db.category.deleteMany({ where });
  await db.user.deleteMany({ where: { id: where.userId } });
});

const put = (data = first, target = app) => request(target).put(url).set(owner).type("image/jpeg").send(data);
const get = () => request(app).get(url).set(owner);
const remove = () => request(app).delete(url).set(owner);
const current = async () => (await db.recipe.findUniqueOrThrow({ where: { id } })).imagePath!;
const apply = ["--apply", "--offline-maintenance"];

it("serves only complete private normalized bytes and cleans replacement and removal", async () => {
  await get().expect(404);
  await put().expect(204);
  const old = await current();
  const opened = vi.spyOn(store, "open");
  const response = await get().expect(200).expect("Content-Type", "image/webp")
    .expect("Cache-Control", "private, no-store").expect("X-Content-Type-Options", "nosniff");
  expect(response.body).toEqual(await processImage(first, "image/jpeg"));
  const file = await opened.mock.results[0].value;
  await vi.waitFor(() => expect(file.handle.fd).toBe(-1));
  for (const path of [recipe, "/api/recipes"]) {
    const result = await request(app).get(path).set(owner).expect(200);
    expect(result.text).toContain('"hasImage":true');
    expect(result.text).not.toContain(old);
  }
  await request(app).get("/uploads/recipes/" + old).expect(404);
  await put(second).expect(204);
  expect(await current()).not.toBe(old);
  expect(await readdir(dir)).toEqual([await current()]);
  expect((await get()).body).toEqual(await processImage(second, "image/jpeg"));
  await remove().expect(204);
  await remove().expect(204);
  expect(await current()).toBeNull();
  expect(await readdir(dir)).toEqual([]);
  await get().expect(404);
});

it("checks owner and session before upload parsing, retrieval and removal", async () => {
  await put().expect(204);
  const name = await current();
  for (const method of ["get", "put", "delete"] as const) {
    const call = () => request(app)[method](url);
    await call().set("Origin", origin).expect(401);
    await call().set(foreign).expect(404, { error: "Not found" });
    if (method === "get") continue;
    await call().set(owner).unset("Origin").expect(403);
    await call().set(owner).set("Origin", "https://invalid.example").expect(403);
    await call().set(owner).unset("X-CSRF-Token").expect(403);
    await call().set(owner).set("X-CSRF-Token", foreign["X-CSRF-Token"]).expect(403);
  }
  await request(app).get("/api/recipes/01/image").set(owner).expect(400);
  await request(app).get("/api/recipes/2147483647/image").set(owner).expect(404);
  expect(await current()).toBe(name);
  expect(await readdir(dir)).toEqual([name]);
});

it("keeps the old image after invalid, oversized, compressed or failed writes", async () => {
  await put().expect(204);
  const old = await current();
  await put(Buffer.alloc(0)).expect(400);
  await put(Buffer.from("not an image")).expect(400);
  await put(Buffer.alloc(imageBytes + 1)).expect(413);
  await put().set("Content-Encoding", "gzip").expect(415);
  await request(app).put(url).set(owner).type("image/svg+xml").send("<svg/>").expect(415);
  vi.spyOn(store, "store").mockRejectedValueOnce(unavailable());
  await put(second).expect(503);
  expect(await current()).toBe(old);
  expect(await readdir(dir)).toEqual([old]);
});

it("removes only the unassigned candidate after a confirmed transaction rollback", async () => {
  await put().expect(204);
  const old = await current();
  const original = recipes.assignImage;
  vi.spyOn(recipes, "assignImage").mockImplementationOnce(((...args: Parameters<typeof original>) => {
    return original(...args).then(() => { throw new Error("rollback"); });
  }) as typeof original);
  await put(second).expect(500, { error: "Internal server error" });
  expect(await current()).toBe(old);
  expect(await readdir(dir)).toEqual([old]);
});

it("retains both files on lost commit acknowledgement and never replays", async () => {
  await put().expect(204);
  const old = await current();
  const lost = vi.fn(async (fn, options) => {
    await db.$transaction(fn, options);
    throw new Error("lost acknowledgement");
  });
  const connection = new Proxy(db, { get: (target, prop) => prop === "$transaction" ? lost : Reflect.get(target, prop) });
  const target = createApp(connection, 10, testAuth, store);
  await put(second, target).expect(204);
  expect(lost).toHaveBeenCalledTimes(1);
  const name = await current();
  expect(name).not.toBe(old);
  expect((await readdir(dir)).sort()).toEqual([old, name].sort());
  expect((await get()).body).toEqual(await processImage(second, "image/jpeg"));
});

it("preserves successful responses on failed cleanup and reconciles only stale orphans", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await put().expect(204);
  const old = await current();
  const unlink = vi.spyOn(store, "remove").mockRejectedValueOnce(new Error("private detail"));
  await put(second).expect(204);
  const active = await current();
  for (const name of [old, active]) await utimes(join(dir, name), 1, 1);
  await expect(reconcileImages(db, store, ["--apply"])).rejects.toThrow();
  expect((await reconcileImages(db, store, [])).eligible).toBe(1);
  const failed = new Proxy(db, { get: (target, prop) => prop === "$transaction"
    ? () => Promise.reject(new Error("offline")) : Reflect.get(target, prop) });
  await expect(reconcileImages(failed, store, apply)).rejects.toThrow();
  expect(await readdir(dir)).toHaveLength(2);
  expect((await reconcileImages(db, store, apply)).removed).toBe(1);
  expect(await readdir(dir)).toEqual([active]);
  unlink.mockRejectedValueOnce(new Error("private detail"));
  await request(app).delete(recipe).set(owner).expect(204);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private detail");
  expect((await reconcileImages(db, store, apply)).removed).toBe(1);
});

it("never follows a corrupt reference and reports a missing managed file safely", async () => {
  await put().expect(204);
  const key = await current();
  await store.remove(key);
  await get().expect(503, { error: "Image storage unavailable" });
  await db.recipe.update({ where: { id }, data: { imagePath: "../private" } });
  await get().expect(503, { error: "Image storage unavailable" });
});

it("deletes the associated file only after the recipe delete succeeds", async () => {
  await put().expect(204);
  const old = await current();
  await request(app).delete(recipe).set(foreign).expect(404);
  expect(await readdir(dir)).toEqual([old]);
  await request(app).delete(recipe).set(owner).expect(204);
  expect(await readdir(dir)).toEqual([]);
  expect(await db.recipeStep.count({ where: { recipeId: id } })).toBe(0);
  expect(await db.recipeIngredient.count({ where: { recipeId: id } })).toBe(0);
  expect(await db.ingredient.count({ where: { userId: ids[0] } })).toBe(1);
});

it.each(["replace", "remove", "delete", "metadata"])("serializes a real blocked %s behind replacement", async mode => {
  await put().expect(204);
  const original = recipes.image;
  let pending!: Promise<request.Response>;
  let started = false;
  vi.spyOn(recipes, "image").mockImplementation(async (tx, session, recipeId, lock) => {
    const key = await original(tx, session, recipeId, lock);
    if (lock && !started) {
      started = true;
      const next = mode === "replace" ? put() : mode === "remove" ? remove()
        : mode === "delete" ? request(app).delete(recipe).set(owner)
        : request(app).put(recipe).set(owner).send({ ...input, name: "updated" });
      pending = next.then(result => result);
      await vi.waitFor(async () => {
        const [row] = await tx.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS blocked`;
        expect(row.blocked).toBe(true);
      }, { timeout: 2500 });
      expect(await readFile(join(dir, key!))).toEqual(await processImage(first, "image/jpeg"));
    }
    return key;
  });
  await put(second).expect(204);
  const last = await pending;
  expect(last.status).toBe(mode === "metadata" ? 200 : 204);
  if (mode === "replace" || mode === "metadata") {
    if (mode === "metadata") expect(last.body.name).toBe("updated");
    expect(await readdir(dir)).toEqual([await current()]);
    expect((await get()).body).toEqual(await processImage(mode === "replace" ? first : second, "image/jpeg"));
  } else {
    expect(await readdir(dir)).toEqual([]);
    await get().expect(404);
  }
});

it("cleans an unassigned upload if recipe deletion wins before assignment", async () => {
  const publish = store.store.bind(store);
  vi.spyOn(store, "store").mockImplementationOnce(async bytes => {
    const name = await publish(bytes);
    await request(app).delete(recipe).set(owner).expect(204);
    return name;
  });
  await put().expect(404);
  expect(await readdir(dir)).toEqual([]);
});

it("rechecks a replacement that wins between reading the key and opening the file", async () => {
  await put().expect(204);
  const open = store.open.bind(store);
  vi.spyOn(store, "open").mockImplementationOnce(async name => {
    await put(second).expect(204);
    return open(name);
  });
  expect((await get().expect(200)).body).toEqual(await processImage(second, "image/jpeg"));
});

it("fails closed before reconciliation if the database scan returns an incomplete page", async () => {
  const orphan = await store.store(first);
  await utimes(join(dir, orphan), 1, 1);
  const incomplete = new Proxy(db, { get: (target, prop) => prop === "$transaction"
    ? (run: (tx: unknown) => unknown) => run({ recipe: { count: () => 1, findMany: () => [] } })
    : Reflect.get(target, prop) });
  await expect(reconcileImages(incomplete, store, apply)).rejects.toThrow(/Incomplete/);
  expect(await readdir(dir)).toEqual([orphan]);
});

it("limits buffering to two actual uploads and releases both slots after socket aborts", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing test port");
  const requests: http.IncomingMessage[] = [];
  server.on("request", req => requests.push(req));
  const clients = [1, 2].map(() => {
    const client = http.request({ host: "127.0.0.1", port: address.port, method: "PUT", path: url,
      headers: { ...owner, "Content-Type": "image/jpeg", "Content-Length": first.length } });
    client.on("error", () => {});
    client.write(first.subarray(0, 16));
    return client;
  });
  try {
    await vi.waitFor(() => expect(requests.filter(req => req.readableFlowing)).toHaveLength(2));
    await put().expect(503, { error: "Image processing busy" });
  } finally {
    clients.forEach(client => client.destroy());
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  await vi.waitFor(() => expect(requests.every(req => req.aborted)).toBe(true));
  expect(await readdir(dir)).toEqual([]);
  expect(await current()).toBeNull();
  const publish = store.store.bind(store);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const blocked = vi.spyOn(store, "store").mockImplementation(async bytes => {
    await gate;
    return publish(bytes);
  });
  const uploads = Promise.all([put(), put(second)]);
  try { await vi.waitFor(() => expect(blocked).toHaveBeenCalledTimes(2)); }
  finally { release(); }
  expect((await uploads).map(r => r.status)).toEqual([204, 204]);
});

it("leaves a pending orphan on uncertain commit with no confirmation and no replay", async () => {
  await put().expect(204);
  const previous = await current();
  const lost = vi.fn(async (run, options) => db.$transaction(async tx => {
    await run(tx);
    throw new Error("unconfirmed");
  }, options));
  const connection = new Proxy(db, { get: (target, prop) => prop === "$transaction" ? lost : Reflect.get(target, prop) });
  await put(second, createApp(connection, 10, testAuth, store)).expect(503);
  expect(lost).toHaveBeenCalledTimes(1);
  expect(await current()).toBe(previous);
  expect(await readdir(dir)).toHaveLength(2);
});

it("closes the opened handle on a disconnected download", async () => {
  await put().expect(204);
  const open = store.open.bind(store);
  let handle: Awaited<ReturnType<typeof open>> = null;
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing test port");
  try {
    const client = http.get({ host: "127.0.0.1", port: address.port, path: url, headers: owner });
    client.on("error", () => {});
    vi.spyOn(store, "open").mockImplementationOnce(async name => {
      handle = await open(name);
      client.destroy();
      return handle;
    });
    await vi.waitFor(() => expect(handle?.handle.fd).toBe(-1));
  } finally { server.close(); }
});

it.each(["published", "committed"])("cleans the correct file when the client disconnects at %s", async phase => {
  await put().expect(204);
  const old = await current();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing test port");
  const closed = new Promise<void>(resolve => server.once("request", (_req, res) => res.once("close", resolve)));
  const publish = store.store.bind(store);
  const cleanup = store.cleanup.bind(store);
  const client = http.request({ host: "127.0.0.1", port: address.port, path: url, method: "PUT",
    headers: { ...owner, "Content-Type": "image/jpeg" } });
  client.on("error", () => {});
  vi.spyOn(store, "store").mockImplementationOnce(async bytes => {
    const key = await publish(bytes);
    if (phase === "published") {
      client.destroy();
      await closed;
    }
    return key;
  });
  let done = false;
  vi.spyOn(store, "cleanup").mockImplementationOnce(async name => {
    if (phase === "committed") {
      client.destroy();
      await closed;
    }
    await cleanup(name);
    done = true;
  });
  try {
    client.end(second);
    await vi.waitFor(() => expect(done).toBe(true), { timeout: 3000 });
    const active = await current();
    expect(active === old).toBe(phase === "published");
    expect(await readdir(dir)).toEqual([active]);
  } finally {
    client.destroy();
    server.close();
  }
});
