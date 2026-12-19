import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImageStorageService } from "../src/services/imageStorage.js";

vi.mock("node:crypto", { spy: true });
let dir: string;
let root: string;
let store: ImageStorageService;
const bytes = Buffer.from("test bytes");
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "storage-"));
  root = join(dir, "recipes");
  store = await ImageStorageService.create(root);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

it("publishes distinct complete immutable files and closes handles", async () => {
  const names = await Promise.all([store.store(bytes), store.store(bytes)]);
  expect(new Set(names).size).toBe(2);
  expect(await readdir(root)).toEqual(names.sort());
  const opened = await store.open(names[0]);
  try { expect(await opened?.handle.readFile()).toEqual(bytes); }
  finally { await opened?.handle.close(); }
  await store.remove(names[0]);
  await store.remove(names[0]);
  expect(await store.open(names[0])).toBeNull();
});

it("never replaces a collision or leaves its staging entry", async () => {
  const name = await store.store(bytes);
  vi.mocked(randomUUID).mockReturnValueOnce(name.slice(0, -5) as ReturnType<typeof randomUUID>);
  await expect(store.store(Buffer.from("other"))).rejects.toMatchObject({ status: 503 });
  expect(await readdir(root)).toEqual([name]);
  expect(await readFile(join(root, name))).toEqual(bytes);
});

it("rejects unsafe identifiers, linked files, directories and linked ancestors", async () => {
  const target = join(dir, "outside");
  await writeFile(target, bytes);
  const link = randomUUID() + ".webp";
  const folder = randomUUID() + ".webp";
  await symlink(target, join(root, link));
  await mkdir(join(root, folder));
  for (const name of ["../outside", target, "C:\\outside", "bad.webp", "%2f", link, folder]) {
    await expect(store.open(name)).rejects.toMatchObject({ status: 503 });
    await expect(store.remove(name)).rejects.toMatchObject({ status: 503 });
  }
  expect(await readFile(target)).toEqual(bytes);
  await symlink(root, join(dir, "linked"));
  await expect(ImageStorageService.create(join(dir, "linked", "sub"))).rejects.toThrow();
});

it("retains active, recent and unknown files and recovers old staging files", async () => {
  const kept = await store.store(bytes);
  const recent = await store.store(bytes);
  const temp = randomUUID() + ".webp.part";
  await writeFile(join(root, temp), bytes);
  await writeFile(join(root, "other"), bytes);
  for (const name of [temp, kept, "other"]) await utimes(join(root, name), 1, 1);
  const refs = new Set([kept, randomUUID() + ".webp"]);
  expect(await store.reconcile(refs, false)).toEqual({ eligible: 1, removed: 0, failed: 0, missing: 1 });
  expect((await store.reconcile(refs, true)).removed).toBe(1);
  expect((await readdir(root)).sort()).toEqual([kept, recent, "other"].sort());
});

it("removes the staging file after a failed flush", async () => {
  const fs = await import("node:fs/promises");
  const file = await fs.open(join(dir, "probe"), "wx");
  const prototype = Object.getPrototypeOf(file);
  await file.close();
  vi.spyOn(prototype, "sync").mockRejectedValueOnce(new Error("sync failed"));
  await expect(store.store(bytes)).rejects.toMatchObject({ status: 503 });
  expect(await readdir(root)).toEqual([]);
});
