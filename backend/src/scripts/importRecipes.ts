import dotenv from "dotenv";
import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { createDatabase } from "../config/database.js";
import { readConfig } from "../config/env.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { publicFields } from "../repositories/auth.js";
import * as categories from "../repositories/categories.js";
import { assignImage } from "../repositories/recipes.js";
import { processImage, type ImageType } from "../services/imageProcessing.js";
import { ImageStorageService } from "../services/imageStorage.js";
import { saveRecipe } from "../services/recipes.js";
import { categoryInput } from "../validators/categories.js";
import { recipeInput } from "../validators/recipes.js";
import { registrationSchema } from "../validators/registration.js";
import { samples } from "./personalData.js";

type Tx = Prisma.TransactionClient;
// Owner-supplied AI illustrations. Pin each reviewed source before private processing.
const imageFiles = new Map([
  ["סלט קינואה וירקות", { file: "quinoa-salad.webp", sha256: "a5f09f3d2b966a8f58cf10a325467e160519f4965da875e1e3ade026450c50a4" }],
  ["סלט כרוב ברוטב לימון", { file: "cabbage-salad.webp", sha256: "f1b4df8930001324bc99bc314833250db982258d045fd23fef11bc4fff724646" }],
  ["מרק ירקות כתום", { file: "orange-soup.webp", sha256: "4a28517f184768bf10de2731471b032097b3f3a2680dadb26d1523e439eb3495" }],
  ["עוף בתנור עם תפוחי אדמה", { file: "roasted-chicken.webp", sha256: "64c04dcdd9bc9bf9c0e72606bfe31af1feee42bcf044b5539dbf29645ed70c80" }],
  ["קציצות בקר ברוטב עגבניות", { file: "beef-meatballs.webp", sha256: "8ea3ab08639906593cd2fd19b3f10dfc29e474f0504a7ba6da61012600d277c0" }],
  ["פסטה ברוטב שמנת ופטריות", { file: "mushroom-pasta.webp", sha256: "4e2203af14ec3122ea5a623a98d1c8d553a92e962fb0831e6463adfeb17ce384" }],
  ["פשטידת גבינות", { file: "cheese-casserole.webp", sha256: "a33cec5140478483e8b908c090be96c5c88f4dc1f0032b6b0b0279fc699bc6cc" }],
  ["חלה ביתית", { file: "challah.webp", sha256: "e7b9273884c3f199d3f34d28deba1a9ea4acd491d290c7322ba9352829d3b1f6" }],
  ["עוגת שוקולד פרווה", { file: "chocolate-cake.webp", sha256: "3cad5d35320e877fd8e3487686bc23202ec57eb9bbca3c60dbb2e72347219825" }],
  ["עוגת גבינה אפויה", { file: "cheesecake.webp", sha256: "398d3efbb41ce36b568273b2eb869aea0f5c3fe6eff95a2d2d1c6ef05acf9b6e" }],
]);

export async function preparePhotos(names: string[]) {
  const directory = path.resolve(import.meta.dirname, "../../sample-photos");
  const photos = new Map<string, Buffer>();
  for (const name of names) {
    const source = imageFiles.get(name);
    if (source) {
      const bytes = await readFile(path.join(directory, source.file));
      photos.set(name, await photoBytes({ sha256: source.sha256, type: "image/webp" }, bytes));
    }
  }
  return photos;
}

export function localTarget(env: NodeJS.ProcessEnv) {
  const url = URL.parse(env.DATABASE_URL ?? "");
  if (env.NODE_ENV !== "development" || !url || !["postgres:", "postgresql:"].includes(url.protocol)
    || url.host !== "127.0.0.1:5432" || url.pathname !== "/cookbook" || url.search || url.hash
    || !url.username || !url.password || Object.keys(env).some(k => /^PG(HOST|PORT|DATABASE|SERVICE|OPTIONS)/i.test(k))) {
    throw new Error("Local development only");
  }
  const root = readConfig(env).imageDir;
  if (root !== path.resolve(import.meta.dirname, "../../uploads/recipes")) throw new Error("Unexpected storage");
  return { url: url.href, root };
}

export async function photoBytes(photo: { type: ImageType; sha256: string }, bytes: Buffer) {
  if (createHash("sha256").update(bytes).digest("hex") !== photo.sha256) throw new Error("Unverified photo");
  return processImage(bytes, photo.type);
}

function validate(row: typeof samples[number], categoryId: number) {
  const { category, steps, ...fields } = row;
  return recipeInput.parse({ ...fields, categoryId, steps: steps.map(instruction => ({ instruction })) });
}

const journal = z.strictObject({
  scope: z.string(), xid: z.string().regex(/^\d+$/), ids: z.array(z.int().positive()).nonempty(),
});

async function completed(tx: Tx, file: string, scope: string, userId: number) {
  const text = await readFile(file, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (text === undefined) return false;
  const entry = journal.parse(JSON.parse(text));
  if (entry.scope !== scope) throw new Error("Wrong manifest");
  // Keep renamed recipes and intentional deletions. Never infer rollback from a missing title.
  const count = await tx.recipe.count({ where: { userId, id: { in: entry.ids } } });
  if (count === entry.ids.length) return true;
  const [result] = await tx.$queryRaw<{ status: string | null }[]>
    `SELECT pg_xact_status(${entry.xid}::xid8) AS status`;
  if (result.status === "committed") return true;
  if (!count && result.status === "aborted") return false;
  throw new Error("Uncertain import");
}

export async function inspect(tx: Tx, email: string, root: string) {
  const [db] = await tx.$queryRaw<{ name: string; oid: string }[]>
    `SELECT datname AS name, oid::text AS oid FROM pg_database WHERE datname=current_database()`;
  if (db.name !== "cookbook") throw new Error("Unexpected database");
  const user = await tx.user.findFirstOrThrow({ where: { email }, select: { ...publicFields, createdAt: true } });
  const scope = [db.name, db.oid, user.id, user.createdAt.getTime()].join("-");
  const file = path.join(root, "personal-" + scope + ".json");
  const done = await completed(tx, file, scope, user.id);
  const rows = [];
  for (const sample of samples) {
    const { name } = validate(sample, 1);
    const category = categoryInput.parse({ name: sample.category }).name;
    const [match] = await tx.$queryRaw<{ duplicate: boolean; categoryId: number | null }[]>`
      SELECT EXISTS (SELECT FROM "Recipe" WHERE "userId"=${user.id} AND normalized_key(name)=normalized_key(${name})) AS duplicate,
      (SELECT id FROM "Category" WHERE "userId"=${user.id} AND normalized_key(name)=normalized_key(${category})) AS "categoryId"`;
    rows.push({ name, category, categoryId: match.categoryId, skip: done || match.duplicate });
  }
  return { user, scope, file, rows };
}

type Plan = Awaited<ReturnType<typeof inspect>>;

export async function applyPlan(db: PrismaClient, plan: Plan, root: string, photos: Map<string, Buffer>) {
  const staged: string[] = [];
  let prepared = false;
  let storage: ImageStorageService | undefined;
  try {
    return await db.$transaction(async tx => {
      // Local offline maintenance. Serialize writers before taking the fresh READ COMMITTED snapshot.
      await tx.$executeRaw`LOCK TABLE "User", "Recipe", "Category" IN SHARE ROW EXCLUSIVE MODE NOWAIT`;
      const fresh = await inspect(tx, plan.user.email, root);
      if (JSON.stringify(fresh) !== JSON.stringify(plan)) throw new Error("Preview changed");
      const pending = fresh.rows.filter(row => !row.skip);
      if (!pending.length) return 0;
      storage = await ImageStorageService.create(root);
      const owner = { userId: fresh.user.id, sessionVersion: 0, jti: "", expiresAt: new Date(0) };
      const created = new Map<string, number>();
      const ids: number[] = [];
      for (const row of pending) {
        const categoryId = row.categoryId ?? created.get(row.category)
          ?? (await categories.create(tx, owner, row.category)).id;
        created.set(row.category, categoryId);
        const input = validate(samples.find(s => s.name === row.name)!, categoryId);
        const { id } = await saveRecipe(tx, owner, input);
        ids.push(id);
        const photo = photos.get(row.name);
        if (photo) {
          const key = await storage.store(photo);
          staged.push(key);
          await assignImage(tx, owner, id, key);
        }
      }
      // Publish before COMMIT so a lost acknowledgement can be resolved on the next preview.
      const [{ xid }] = await tx.$queryRaw<{ xid: string }[]>`SELECT pg_current_xact_id()::text AS xid`;
      const temp = fresh.file + "." + randomUUID();
      await writeFile(temp, JSON.stringify({ scope: fresh.scope, xid, ids }), { flag: "wx", mode: 0o600, flush: true });
      await rename(temp, fresh.file);
      prepared = true;
      return ids.length;
    }, { isolationLevel: "ReadCommitted", timeout: 30000 });
  } catch (error) {
    if (!prepared) for (const key of staged) await storage?.cleanup(key);
    throw error;
  }
}

async function main(args: string[]) {
  const mode = args.join(" ");
  if (!["--dry-run", "--apply", "--apply --allow-placeholders"].includes(mode)
    || !process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Interactive mode required");
  dotenv.config({ quiet: true });
  const { url, root } = localTarget(process.env);
  const io = createInterface({ input: process.stdin, output: process.stdout });
  const db = createDatabase(url);
  try {
    const email = registrationSchema.shape.email.parse(await io.question("Existing account email: "));
    const plan = await db.$transaction(async tx => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return inspect(tx, email, root);
    }, { isolationLevel: "RepeatableRead" });
    console.log("127.0.0.1:5432/cookbook", root, plan.user.id, plan.user.fullName, email);
    const pending = plan.rows.filter(row => !row.skip);
    const photos = await preparePhotos(pending.map(row => row.name));
    for (const row of plan.rows) {
      console.log(row.name, row.skip ? "skip" : row.categoryId ? "reuse category" : "new category",
        row.category, row.skip ? "" : photos.has(row.name) ? imageFiles.get(row.name)?.file : "no verified photo");
    }
    console.log("New recipes:", pending.length, "Verified photos:", photos.size);
    if (mode === "--dry-run" || !pending.length) return;
    if (photos.size !== pending.length && !args.includes("--allow-placeholders")) {
      console.error("Missing verified photos. Import blocked.");
      process.exitCode = 1;
      return;
    }
    const phrase = `IMPORT ${plan.user.id} ${pending.length} ${photos.size}`;
    if (await io.question(`Confirm account, recipes and photos by typing ${phrase}: `) !== phrase) return;
    console.log("Created:", await applyPlan(db, plan, root, photos));
  } finally {
    io.close();
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(() => {
    console.error("Import stopped. Verify local settings and account. Preview again before any retry. See docs/PERSONAL-IMPORT.md.");
    process.exitCode = 1;
  });
}
