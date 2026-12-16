import { expect, it } from "vitest";
import { readAuthConfig } from "../src/config/auth.js";
import { testAuth } from "./testAuth.js";

const keys = {
  JWT_SECRET: testAuth.jwtKey.toString("base64"),
  CSRF_SECRET: testAuth.csrfKey.toString("base64"),
};

it.each([
  { JWT_SECRET: undefined }, { CSRF_SECRET: undefined }, { JWT_SECRET: "abcd" },
  { CSRF_SECRET: keys.JWT_SECRET }, { ALLOWED_ORIGINS: "*" },
  { ALLOWED_ORIGINS: "https://example.org/path" },
  { NODE_ENV: "production" },
  { NODE_ENV: "production", ALLOWED_ORIGINS: "http://example.org" },
])("rejects unsafe auth configuration %#", overrides => {
  expect(() => readAuthConfig({ ...keys, ...overrides })).toThrow();
});
