import dotenv from "dotenv";
import { pathToFileURL } from "node:url";
import { createDatabase } from "../config/database.js";
import { readConfig } from "../config/env.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { ImageStorageService } from "../services/imageStorage.js";

export async function reconcileImages(db: PrismaClient, store: ImageStorageService, args: string[]) {
  const apply = args.includes("--apply");
  if (args.some(arg => !["--apply", "--dry-run", "--offline-maintenance"].includes(arg)) ||
      (apply && (!args.includes("--offline-maintenance") || args.includes("--dry-run")))) {
    throw new Error("Stop all writers before using --apply --offline-maintenance");
  }
  const references = await db.$transaction(async tx => {
    const where = { imagePath: { not: null } };
    const count = await tx.recipe.count({ where });
    const keys = new Set<string>();
    let last = 0;
    while (keys.size < count) {
      const batch = await tx.recipe.findMany({
        where: { ...where, id: { gt: last } }, orderBy: { id: "asc" }, take: 500,
        select: { id: true, imagePath: true },
      });
      if (!batch.length) throw new Error("Incomplete image inventory");
      for (const row of batch) {
        if (!row.imagePath || keys.has(row.imagePath)) throw new Error("Invalid image inventory");
        keys.add(row.imagePath);
        last = row.id;
      }
    }
    if (keys.size !== count) throw new Error("Incomplete image inventory");
    return keys;
  }, { isolationLevel: "RepeatableRead" });
  return store.reconcile(references, apply);
}

async function main() {
  dotenv.config({ quiet: true });
  const store = await ImageStorageService.create(readConfig(process.env).imageDir, true);
  const db = createDatabase(process.env.DATABASE_URL);
  try {
    const report = await reconcileImages(db, store, process.argv.slice(2));
    console.log(report);
    if (report.failed || report.missing) process.exitCode = 1;
  } finally { await db.$disconnect(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("Image reconciliation failed. Check database, directory and offline maintenance options.");
    process.exitCode = 1;
  });
}
