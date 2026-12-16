import express from "express";
import { errorHandler } from "./middlewares/errorHandler.js";

export const app = express();
app.disable("x-powered-by");

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(errorHandler);
