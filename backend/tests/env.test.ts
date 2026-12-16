import { expect, it } from "vitest";
import { readConfig } from "../src/config/env.js";

it("defaults to port 3000 when PORT is absent", () => {
  expect(readConfig({}).port).toBe(3000);
});

it.each(["1", "8080", "65535"])("accepts PORT=%s", (PORT) => {
  expect(readConfig({ PORT }).port).toBe(Number(PORT));
});

it.each(["", "0", "-1", "1.5", "3e3", "abc", "65536"])("rejects PORT=%s", (PORT) => {
  expect(() => readConfig({ PORT })).toThrow(/PORT must be/);
});
