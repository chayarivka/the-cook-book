import { randomBytes } from "node:crypto";
import { readAuthConfig } from "../src/config/auth.js";

export const testAuth = readAuthConfig({
  NODE_ENV: "test",
  JWT_SECRET: randomBytes(32).toString("base64"),
  CSRF_SECRET: randomBytes(32).toString("base64"),
});
