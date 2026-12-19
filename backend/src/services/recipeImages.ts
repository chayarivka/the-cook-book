import type { PrismaClient } from "../generated/prisma/client.js";
import * as recipes from "../repositories/recipes.js";
import { ResourceNotFound } from "../repositories/ownership.js";
import type { Identity } from "./auth.js";
import { processImage, type ImageType } from "./imageProcessing.js";
import { type ImageStorageService, unavailable } from "./imageStorage.js";
import { mutate } from "./recipes.js";

type Session = Identity["session"];

export function recipeImages(db: PrismaClient, storage: ImageStorageService, session: Session, id: number) {
  const current = () => recipes.image(db, session, id);

  async function change(next: string | null) {
    // Once the callback returns, a lost commit acknowledgement is ambiguous.
    let prepared = false;
    let previous: string | null;
    try {
      previous = await mutate(db.$transaction(async tx => {
        const old = await recipes.image(tx, session, id, true);
        if (old !== next) await recipes.assignImage(tx, session, id, next);
        prepared = true;
        return old;
      }, { isolationLevel: "ReadCommitted" }));
    } catch (error) {
      if (!prepared) await storage.cleanup(next);
      else {
        // Never unlink either candidate or replay a write after an uncertain commit.
        console.warn("Image commit acknowledgement unavailable. Reconcile private storage offline.");
        if (next && await current().catch(() => null) === next) return;
        throw unavailable();
      }
      throw error;
    }
    if (previous !== next) await storage.cleanup(previous);
  }

  async function upload(input: Buffer, type: ImageType, cancelled: () => boolean) {
    const bytes = await processImage(input, type);
    if (cancelled()) return;
    const name = await storage.store(bytes);
    if (cancelled()) return storage.cleanup(name);
    await change(name);
  }

  async function open() {
    const name = await current();
    if (name === null) throw new ResourceNotFound();
    const file = await storage.open(name);
    if (file) return file;
    const latest = await current();
    if (latest === null) throw new ResourceNotFound();
    if (latest !== name) {
      const retry = await storage.open(latest);
      if (retry) return retry;
    }
    console.warn("Referenced recipe image unavailable");
    throw unavailable();
  }

  return { current, open, upload, remove: () => change(null) };
}
