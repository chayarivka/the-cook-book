import type { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import { ownership, requireOwned } from "./ownership.js";

type Tx = Prisma.TransactionClient;
type Session = Identity["session"];
const summary = { id: true, name: true, createdAt: true, updatedAt: true } as const;
const line = { id: true, ingredientName: true, quantity: true, unit: true, isPurchased: true } as const;

export function list(tx: Tx, { userId }: Session) {
  return tx.shoppingList.findMany({
    where: { userId }, select: summary, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export async function detail(tx: Tx, session: Session, id: number) {
  const record = requireOwned(await tx.shoppingList.findUnique({
    where: ownership(session).owned(id),
    select: { ...summary, items: { select: line, orderBy: { id: "asc" } } },
  }));
  return { ...record, items: record.items.map(({ ingredientName, quantity, ...item }) =>
    ({ ...item, name: ingredientName, quantity: quantity?.toFixed() ?? null })) };
}

export function create(tx: Tx, { userId }: Session, name: string) {
  return tx.shoppingList.create({ data: { userId, name }, select: { id: true } });
}

export class ListConflict extends Error {}

// The conditional UPDATE locks the parent until commit, even for child-only changes.
export async function lock(tx: Tx, session: Session, id: number, version: Date, name?: string) {
  const where = ownership(session).owned(id);
  const updatedAt = new Date(Math.max(Date.now(), version.getTime() + 1));
  const result = await tx.shoppingList.updateMany({
    where: { ...where, updatedAt: version }, data: { updatedAt, name },
  });
  if (!result.count) {
    requireOwned(await tx.shoppingList.findUnique({ where, select: { id: true } }));
    throw new ListConflict();
  }
}

export function remove(tx: Tx, session: Session, id: number) {
  return tx.shoppingList.delete({ where: ownership(session).owned(id) });
}

export function clear(tx: Tx, session: Session, id: number) {
  return tx.shoppingListItem.deleteMany({ where: { shoppingList: ownership(session).owned(id) } });
}

export async function findItem(tx: Tx, session: Session, id: number, itemId: number) {
  return requireOwned(await tx.shoppingListItem.findUnique({
    where: ownership(session).inList(id, itemId), select: { unit: true },
  }));
}

export function editItem(tx: Tx, session: Session, id: number, itemId: number,
  changes: { quantity?: string | null; isPurchased?: boolean } | null) {
  const where = ownership(session).inList(id, itemId);
  return changes ? tx.shoppingListItem.update({ where, data: changes }) : tx.shoppingListItem.delete({ where });
}

export function keys(tx: Tx, names: string[]) {
  return tx.$queryRaw<{ key: string }[]>`
    SELECT normalized_key(name) AS key FROM unnest(${names}::text[]) WITH ORDINALITY AS input(name, pos)
    ORDER BY pos`;
}

// Caller has created or locked this owned parent. Preserve existing item IDs on additions.
export async function saveItems(tx: Tx, session: Session, id: number,
  additions: Omit<Prisma.ShoppingListItemCreateManyInput, "shoppingListId">[],
  changes: { id: number; quantity: string | null }[]) {
  if (changes.length) {
    const { userId } = ownership(session).owned(id);
    await tx.$executeRaw`
      UPDATE "ShoppingListItem" i SET quantity = incoming.quantity, "isPurchased" = false
      FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS incoming(id int, quantity numeric),
           "ShoppingList" l
      WHERE i.id = incoming.id AND i."shoppingListId" = l.id AND l.id = ${id} AND l."userId" = ${userId}`;
  }
  if (additions.length) await tx.shoppingListItem.createMany({
    data: additions.map(item => ({ ...item, shoppingListId: id })),
  });
}
