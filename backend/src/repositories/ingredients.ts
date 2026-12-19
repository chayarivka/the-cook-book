import { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import { ResourceNotFound } from "./ownership.js";

type Session = Identity["session"];
type Ingredient = { id: number; name: string };

function owner({ userId }: Session) {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new ResourceNotFound();
  return userId;
}

export function search(db: Prisma.TransactionClient, session: Session, query: string) {
  return db.$queryRaw<Ingredient[]>`
    WITH catalog AS (
      SELECT id, name, normalized_key(name) AS key, normalized_key(${query}) AS term
      FROM "Ingredient" WHERE "userId" = ${owner(session)}
    )
    SELECT id, name FROM catalog
    WHERE strpos(key, term) > 0
    ORDER BY (key = term) DESC, starts_with(key, term) DESC, key, id
    LIMIT 10`;
}

// Caller owns the READ COMMITTED transaction. A separate SELECT gets a fresh
// snapshot after waiting for a concurrent insert on the expression index.
export async function resolve(tx: Prisma.TransactionClient, session: Session, names: string[]) {
  const userId = owner(session);
  const input = Prisma.sql`
    SELECT name, pos, normalized_key(name) AS key
    FROM unnest(${names}::text[]) WITH ORDINALITY AS submitted(name, pos)`;

  await tx.$executeRaw`
    INSERT INTO "Ingredient" ("userId", name)
    SELECT DISTINCT ON (key) ${userId}, name FROM (${input}) AS batch
    ORDER BY key, pos
    ON CONFLICT ("userId", normalized_key(name)) DO NOTHING`;

  return tx.$queryRaw<Ingredient[]>`
    SELECT i.id, i.name FROM (${input}) AS batch
    JOIN "Ingredient" i ON i."userId" = ${userId} AND normalized_key(i.name) = batch.key
    ORDER BY batch.pos`;
}
