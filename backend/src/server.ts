import { readAuthConfig } from "./config/auth.js";
import dotenv from "dotenv";
import { createDatabase } from "./config/database.js";
import { createApp } from "./app.js";
import { readConfig } from "./config/env.js";

dotenv.config({ quiet: true });
const { port, bcryptCost } = readConfig(process.env);
const db = process.env.DATABASE_URL ? createDatabase(process.env.DATABASE_URL) : undefined;
const app = createApp(db, bcryptCost, readAuthConfig(process.env));

app.listen(port, "127.0.0.1", () => {
  console.log(`API listening on http://127.0.0.1:${port}`);
});
