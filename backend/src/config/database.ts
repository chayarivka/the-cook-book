import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

export function createDatabase(url: string | undefined) {
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    throw new Error("A PostgreSQL connection URL is required");
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}
