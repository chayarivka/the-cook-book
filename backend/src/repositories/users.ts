import type { PrismaClient } from "../generated/prisma/client.js";
import type { Identity } from "../services/auth.js";
import { publicFields } from "./auth.js";

type Session = Identity["session"];
function owner({ userId, sessionVersion }: Session) {
  return { id: userId, sessionVersion };
}

export async function rename(db: PrismaClient, session: Session, fullName: string) {
  const [user] = await db.user.updateManyAndReturn({
    where: owner(session), data: { fullName }, select: publicFields,
  });
  return user;
}

export function credentials(db: PrismaClient, session: Session) {
  return db.user.findUnique({ where: owner(session), select: { passwordHash: true } });
}

export function replacePassword(db: PrismaClient, session: Session, previous: string, next: string) {
  // Compare and swap in one statement, even when two bcrypt checks ran concurrently.
  return db.user.updateMany({
    where: { ...owner(session), passwordHash: previous },
    data: { passwordHash: next, sessionVersion: { increment: 1 } },
  });
}
