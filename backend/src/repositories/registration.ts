import { Prisma } from "../generated/prisma/client.js";

export class EmailConflict extends Error {}

export async function insertUser(
  tx: Prisma.TransactionClient,
  data: Pick<Prisma.UserCreateInput, "fullName" | "email" | "passwordHash">,
) {
  try {
    return await tx.user.create({ data, select: { id: true } });
  } catch (error) {
    // Email is the only caller-supplied unique key on User.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new EmailConflict();
    }
    throw error;
  }
}

export async function insertCategories(
  tx: Prisma.TransactionClient,
  userId: number,
  categories: readonly { name: string; isDefault: boolean }[],
) {
  await tx.category.createMany({ data: categories.map(category => ({ ...category, userId })) });
}
