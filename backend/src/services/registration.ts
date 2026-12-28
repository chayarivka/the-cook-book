import bcrypt from "bcrypt";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { insertCategories, insertUser } from "../repositories/registration.js";
import type { Registration } from "../validators/registration.js";

const initialCategories = [
  { name: "ללא קטגוריה", isDefault: true },
  { name: "סלטים", isDefault: false },
  { name: "מרקים", isDefault: false },
  { name: "מנות עיקריות", isDefault: false },
  { name: "קינוחים", isDefault: false },
] as const;

export async function prepareRegistration(
  cost: number,
  { fullName, email, password }: Registration,
) {
  const passwordHash = await bcrypt.hash(password, cost);
  return async (tx: Prisma.TransactionClient) => {
    const user = await insertUser(tx, { fullName, email, passwordHash });
    await insertCategories(tx, user.id, initialCategories);
    return user;
  };
}

export async function register(db: PrismaClient, cost: number, input: Registration) {
  return db.$transaction(await prepareRegistration(cost, input));
}
