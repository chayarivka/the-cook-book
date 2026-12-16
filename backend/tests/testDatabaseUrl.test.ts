import { expect, it } from "vitest";
import { testDatabaseUrl } from "./testDatabaseUrl.js";

const dev = "postgresql://127.0.0.1:5432/cookbook";
const test = dev + "_test";

it("allows the dedicated local test database", () => {
  expect(testDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL: test })).toBe(test);
});

it.each([
  undefined, "invalid", dev, "postgres://other@127.0.0.1:5432/cookbook",
  dev + "_backup", test + "?database=cookbook", test + "?host=example.org",
  test.replace("127.0.0.1", "example.org"), test.replace("5432", "5433"),
  test.replace("postgresql:", "https:"),
])("rejects unsafe test target %#", (TEST_DATABASE_URL) => {
  expect(() => testDatabaseUrl({ DATABASE_URL: dev, TEST_DATABASE_URL }))
    .toThrow("Unsafe TEST_DATABASE_URL");
});

it("rejects development pointing at the test database under another login", () => {
  expect(() => testDatabaseUrl({
    DATABASE_URL: "postgres://other@127.0.0.1:5432/cookbook_test",
    TEST_DATABASE_URL: test,
  })).toThrow("Unsafe DATABASE_URL");
});
