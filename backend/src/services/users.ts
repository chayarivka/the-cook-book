import bcrypt from "bcrypt";
import type { PrismaClient } from "../generated/prisma/client.js";
import { credentials, rename, replacePassword } from "../repositories/users.js";
import { withDatabase, type Identity } from "./auth.js";

export class ProfileConflict extends Error {}
export class IncorrectPassword extends Error {}

export function userService(db: PrismaClient | undefined, cost: number) {
  type Session = Identity["session"];

  async function changeName(session: Session, fullName: string) {
    const user = await withDatabase(db, client => rename(client, session, fullName));
    if (!user) throw new ProfileConflict();
    return user;
  }

  async function changePassword(session: Session, current: string, replacement: string) {
    const account = await withDatabase(db, client => credentials(client, session));
    if (!account) throw new ProfileConflict();
    if (!await bcrypt.compare(current, account.passwordHash)) throw new IncorrectPassword();
    const hash = await bcrypt.hash(replacement, cost);
    const result = await withDatabase(db, client =>
      replacePassword(client, session, account.passwordHash, hash));
    if (result.count !== 1) throw new ProfileConflict();
  }

  return { changeName, changePassword };
}
