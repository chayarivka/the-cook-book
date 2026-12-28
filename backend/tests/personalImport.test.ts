import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "../src/config/database.js";
import { applyPlan, inspect, localTarget, photoBytes, preparePhotos } from "../src/scripts/importRecipes.js";
import { samples } from "../src/scripts/personalData.js";
import { ImageStorageService } from "../src/services/imageStorage.js";

const address = "postgresql://fixture:fixture@127.0.0.1:5432/cookbook";
it("accepts only explicit local development settings", () => {
  const env = { NODE_ENV: "development", DATABASE_URL: address };
  expect(localTarget(env).url).toBe(address);
  for (const patch of [{ NODE_ENV: "production" }, { NODE_ENV: "test" }, { PGHOST: "remote" },
    { DATABASE_URL: address + "_test" }, { DATABASE_URL: address + "?host=remote" },
    { DATABASE_URL: address.replace("127.0.0.1", "example.org") }, { IMAGE_STORAGE_DIR: "/tmp/other" }]) {
    expect(() => localTarget({ ...env, ...patch })).toThrow();
  }
});

it("rejects altered or invalid image bytes", async () => {
  const bad = Buffer.from("invalid");
  const photo = { type: "image/png", sha256: createHash("sha256").update(bad).digest("hex") } as const;
  await expect(photoBytes(photo, Buffer.from("changed"))).rejects.toThrow("Unverified");
  await expect(photoBytes(photo, bad)).rejects.toThrow("Invalid image");
});

// Dedicated ephemeral PostgreSQL cluster only. Never fall back to application URLs.
const socket = process.env.IMPORT_TEST_SOCKET;
describe.skipIf(!socket)("isolated local import", () => {
  let db: ReturnType<typeof createDatabase>;
  let root: string;
  beforeAll(async () => {
    if (!socket || !/^\/tmp\/book-tests-[a-zA-Z0-9]{8}$/.test(socket)) throw new Error("Unsafe test destination");
    db = createDatabase("postgresql://agent@localhost:56439/cookbook?host=" + encodeURIComponent(socket));
    const [server] = await db.$queryRaw<{ data_directory: string }[]>`SHOW data_directory`;
    if (server.data_directory !== socket + "/data") throw new Error("Wrong cluster");
    root = await mkdtemp(socket + "/storage-");
  });
  afterAll(async () => { await db?.$disconnect(); });

  const account = () => db.user.create({ data: { email: randomUUID() + "@example.test", fullName: "Test", passwordHash: "fixture" } });
  const preview = (email: string) => db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return inspect(tx, email, root);
  });
  let photos: Awaited<ReturnType<typeof preparePhotos>>;
  beforeAll(async () => {
    photos = await preparePhotos(samples.map(row => row.name));
    expect(photos.size).toBe(10);
    expect(new Set(Array.from(photos.values(), bytes => createHash("sha256").update(bytes).digest("hex"))).size).toBe(10);
  }, 15000);
  it("previews without files, reuses categories, isolates owners and preserves renamed recipes", async () => {
    const a = await account(), b = await account();
    await db.category.create({ data: { userId: a.id, name: "סלטים" } });
    const before = await readdir(root);
    const plan = await preview(a.email);
    expect(await readdir(root)).toEqual(before);
    expect(await db.recipe.count({ where: { userId: a.id } })).toBe(0);
    expect(await applyPlan(db, plan, root, photos)).toBe(10);
    const rows = await db.recipe.findMany({ where: { userId: a.id } });
    expect(new Set(rows.map(r => r.imagePath)).size).toBe(10);
    for (const row of rows) {
      expect(row.imagePath).toMatch(/^[a-f0-9-]+\.webp$/);
      expect((await readFile(root + "/" + row.imagePath)).equals(photos.get(row.name)!)).toBe(true);
    }
    const saved = rows.find(row => row.name === samples[0].name)!;
    const after = await readdir(root);
    expect(await db.category.count({ where: { userId: a.id } })).toBe(5);
    await db.recipe.update({ where: { id: saved.id }, data: { name: "עריכה אישית" } });
    expect(await applyPlan(db, await preview(a.email), root, photos)).toBe(0);
    expect(await readdir(root)).toEqual(after);
    expect((await preview(b.email)).rows.every(r => !r.skip)).toBe(true);
    expect(await db.recipe.count({ where: { userId: b.id } })).toBe(0);
    expect(await db.recipe.findUnique({ where: { id: saved.id } })).toMatchObject({ name: "עריכה אישית", imagePath: saved.imagePath });
  });
  it("rejects account changes and normalized duplicate races", async () => {
    const a = await account();
    const category = await db.category.create({ data: { userId: a.id, name: samples[0].category } });
    const first = await preview(a.email);
    await db.user.update({ where: { id: a.id }, data: { fullName: "Changed" } });
    await expect(applyPlan(db, first, root, new Map())).rejects.toThrow("Preview changed");
    const next = await preview(a.email);
    await db.recipe.create({ data: { userId: a.id, categoryId: category.id, name: " " + samples[0].name + " ",
      description: "existing", foodType: "Pareve", difficulty: "Easy", preparationTime: 1, servings: 1 } });
    await expect(applyPlan(db, next, root, new Map())).rejects.toThrow("Preview changed");
    expect((await preview(a.email)).rows[0].skip).toBe(true);
  });
  it("recognizes a rolled-back journal and refuses a damaged one", async () => {
    const a = await account();
    const plan = await preview(a.email);
    await expect(db.$transaction(async tx => {
      const [{ xid }] = await tx.$queryRaw<{ xid: string }[]>`SELECT pg_current_xact_id()::text AS xid`;
      await writeFile(plan.file, JSON.stringify({ scope: plan.scope, xid, ids: [2147483647] }));
      throw new Error("interrupted");
    })).rejects.toThrow("interrupted");
    expect(await preview(a.email)).toEqual(plan);
    await writeFile(plan.file, "{");
    await expect(preview(a.email)).rejects.toThrow();
  });
  it("allows only one concurrent batch for the same preview", async () => {
    const a = await account();
    const plan = await preview(a.email);
    const results = await Promise.allSettled([applyPlan(db, plan, root, new Map()), applyPlan(db, plan, root, new Map())]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.recipe.count({ where: { userId: a.id } })).toBe(10);
  });
  it("rolls back the batch and cleans staged images on storage failure", async () => {
    const a = await account();
    const before = await readdir(root);
    const write = ImageStorageService.prototype.store;
    let attempts = 0;
    const store = vi.spyOn(ImageStorageService.prototype, "store")
      .mockImplementation(async function (this: ImageStorageService, bytes) {
        if (++attempts === 10) throw new Error("offline");
        return write.call(this, bytes);
      });
    try {
      await expect(applyPlan(db, await preview(a.email), root, photos)).rejects.toThrow("offline");
    } finally { store.mockRestore(); }
    expect(await readdir(root)).toEqual(before);
    expect(await db.category.count({ where: { userId: a.id } })).toBe(0);
    expect(await applyPlan(db, await preview(a.email), root, photos)).toBe(10);
  });
});
