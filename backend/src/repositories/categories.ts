import type { Prisma } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import { ownership, requireOwned } from "./ownership.js";

type Client = Prisma.TransactionClient;
type Session = Identity["session"];
const select = { id: true, name: true, isDefault: true };

export function list(client: Client, { userId }: Session) {
  return client.category.findMany({
    where: { userId }, select,
    orderBy: [{ isDefault: "desc" }, { name: "asc" }, { id: "asc" }],
  });
}

export function create(client: Client, { userId }: Session, name: string) {
  return client.category.create({ data: { userId, name }, select });
}

export async function find(client: Client, session: Session, id: number) {
  return requireOwned(await client.category.findUnique({ where: ownership(session).owned(id), select }));
}

function regular(session: Session, id: number) {
  return { ...ownership(session).owned(id), isDefault: false };
}

export function rename(client: Client, session: Session, id: number, name: string) {
  return client.category.update({ where: regular(session, id), data: { name }, select });
}

export function fallback(tx: Client, { userId }: Session) {
  return tx.category.findFirst({ where: { userId, isDefault: true }, select: { id: true } });
}

export function moveRecipes(tx: Client, { userId }: Session, categoryId: number, destination: number) {
  return tx.recipe.updateMany({ where: { userId, categoryId }, data: { categoryId: destination } });
}

export async function remove(tx: Client, session: Session, id: number) {
  return tx.category.deleteMany({ where: regular(session, id) });
}
