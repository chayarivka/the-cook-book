import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { activeUser, loginAccount, revoke, removeExpired } from "../repositories/auth.js";
import { issueSession, verifySession } from "./session.js";

export class AuthUnavailable extends Error {}

export async function withDatabase<T>(
  db: PrismaClient | undefined,
  operation: (client: PrismaClient) => Promise<T>,
) {
  if (!db) throw new AuthUnavailable();
  try {
    return await operation(db);
  } catch {
    throw new AuthUnavailable();
  }
}

export function authService(db: PrismaClient | undefined, cost: number, jwtKey: Buffer) {
  const dummyHash = bcrypt.hash(randomBytes(32), cost);
  let nextCleanup = 0;

  async function login(email: string, password: string) {
    const account = await withDatabase(db, client => loginAccount(client, email));
    const matches = await bcrypt.compare(password, account?.passwordHash ?? await dummyHash);
    if (!matches || !account) return null;
    const { id, fullName } = account;
    const session = await issueSession(id, account.sessionVersion, jwtKey);
    return { session, user: { id, fullName, email: account.email } };
  }

  async function identify(token: string) {
    const session = await verifySession(token, jwtKey);
    if (!session) return null;
    const user = await withDatabase(db, client => activeUser(client, session.userId, session.jti, session.sessionVersion));
    return user && { session, user };
  }

  async function logout(jti: string, expiresAt: Date) {
    await withDatabase(db, client => revoke(client, jti, expiresAt));
    // Cleanup is best-effort and independent of the committed revocation.
    if (db && Date.now() >= nextCleanup) {
      nextCleanup = Date.now() + 3_600_000;
      void removeExpired(db).catch(() => {});
    }
  }

  return { login, identify, logout };
}

export type AuthService = ReturnType<typeof authService>;
export type Identity = NonNullable<Awaited<ReturnType<AuthService["identify"]>>>;
