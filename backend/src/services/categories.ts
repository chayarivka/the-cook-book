import { z } from "zod";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import * as categories from "../repositories/categories.js";
import { ResourceNotFound } from "../repositories/ownership.js";
import { AuthUnavailable, type Identity } from "./auth.js";

type Session = Identity["session"];
export class CategoryConflict extends Error {
  constructor(reason: "Category already exists" | "Protected category" | "Category changed") {
    super(reason);
  }
}
export class MissingDefault extends Error {}

async function editable(client: Prisma.TransactionClient, session: Session, id: number) {
  const category = await categories.find(client, session, id);
  if (category.isDefault) throw new CategoryConflict("Protected category");
  return category;
}

// The PostgreSQL adapter reports expression indexes by name, not by column list.
const duplicateName = z.object({
  driverAdapterError: z.object({
    cause: z.object({ constraint: z.object({ index: z.literal("category_name_normalized") }) }),
  }),
});

async function save<T>(write: Promise<T>) {
  try {
    return await write;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002" && duplicateName.safeParse(error.meta).success) {
        throw new CategoryConflict("Category already exists");
      }
      if (error.code === "P2025") throw new ResourceNotFound();
    }
    throw error;
  }
}

export function categoryService(db: PrismaClient | undefined) {
  function client() {
    if (!db) throw new AuthUnavailable();
    return db;
  }

  async function rename(session: Session, id: number, name: string) {
    const current = await editable(client(), session, id);
    return current.name === name ? current : save(categories.rename(client(), session, id, name));
  }

  async function remove(session: Session, id: number) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await client().$transaction(async tx => {
          await editable(tx, session, id);
          const destination = await categories.fallback(tx, session);
          if (!destination) throw new MissingDefault();
          await categories.moveRecipes(tx, session, id, destination.id);
          const result = await categories.remove(tx, session, id);
          if (result.count !== 1) throw new CategoryConflict("Category changed");
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        // P2034 confirms a write conflict/deadlock rollback. Never replay a timeout.
        if (error.code === "P2034" && attempt < 3) continue;
        if (error.code === "P2034" || error.code === "P2003") throw new CategoryConflict("Category changed");
        throw error;
      }
    }
  }

  return {
    list: (session: Session) => categories.list(client(), session),
    create: (session: Session, name: string) => save(categories.create(client(), session, name)),
    rename, remove,
  };
}
