import type { PrismaClient } from "../generated/prisma/client.js";

export const publicFields = { id: true, fullName: true, email: true } as const;

export function loginAccount(db: PrismaClient, email: string) {
  return db.user.findFirst({ where: { email }, select: { ...publicFields, sessionVersion: true, passwordHash: true } });
}

export async function activeUser(db: PrismaClient, userId: number, jti: string, sessionVersion: number) {
  if (await db.revokedToken.findUnique({ where: { jti } })) return null;
  return db.user.findUnique({ where: { id: userId, sessionVersion }, select: publicFields });
}

export async function revoke(db: PrismaClient, jti: string, expiresAt: Date) {
  await db.revokedToken.upsert({ where: { jti }, create: { jti, expiresAt }, update: {} });
}

export function removeExpired(db: PrismaClient) {
  return db.revokedToken.deleteMany({ where: { expiresAt: { lte: new Date() } } });
}
