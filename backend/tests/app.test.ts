import { testAuth } from "./testAuth.js";
import express from "express";
import request from "supertest";
import { it } from "vitest";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";

const app = createApp(undefined, 10, testAuth);

it("returns JSON health status", async () => {
  await request(app).get("/api/health")
    .expect("Content-Type", /json/)
    .expect(200, { status: "ok" });
});

it("returns JSON for unknown routes", async () => {
  await request(app).get("/api/missing").expect(404, { error: "Not found" });
});

it("hides internal error details from clients", async () => {
  const failingApp = express();
  failingApp.get("/", async () => {
    throw new Error("private diagnostic");
  });
  failingApp.use(errorHandler);

  await request(failingApp).get("/").expect(500, { error: "Internal server error" });
});
