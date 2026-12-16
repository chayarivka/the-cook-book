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

it("uses a default bcrypt cost of 12 and accepts overrides", () => {
  expect(readConfig({}).bcryptCost).toBe(12);
  expect(readConfig({ BCRYPT_COST: "10" }).bcryptCost).toBe(10);
});

it.each(["9", "15", "10.5", "abc"])("rejects BCRYPT_COST=%s", BCRYPT_COST => {
  expect(() => readConfig({ BCRYPT_COST })).toThrow(/BCRYPT_COST/);
});
