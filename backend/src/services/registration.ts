import bcrypt from "bcrypt";
import type { PrismaClient } from "../generated/prisma/client.js";
import { insertCategories, insertUser } from "../repositories/registration.js";
import type { Registration } from "../validators/registration.js";

const initialCategories = [
  { name: "ללא קטגוריה", isDefault: true },
  { name: "סלטים", isDefault: false },
  { name: "מרקים", isDefault: false },
  { name: "מנות עיקריות", isDefault: false },
  { name: "קינוחים", isDefault: false },
] as const;

export async function register(
  db: PrismaClient,
  cost: number,
  { fullName, email, password }: Registration,
): Promise<{ id: number }> {
  const passwordHash = await bcrypt.hash(password, cost);
  return db.$transaction(async tx => {
    const user = await insertUser(tx, { fullName, email, passwordHash });
    await insertCategories(tx, user.id, initialCategories);
    return user;
  });
}
