import "dotenv/config";
import { afterAll, beforeAll } from "vitest";
import { createDatabase } from "../src/config/database.js";
import { testDatabaseUrl } from "./testDatabaseUrl.js";

export const db = createDatabase(testDatabaseUrl(process.env));
beforeAll(async () => {
  const [target] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (target?.name !== "cookbook_test") throw new Error("Unexpected database for integration tests");
});
afterAll(async () => { await db.$disconnect(); });
