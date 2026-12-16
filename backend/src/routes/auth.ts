import { json, Router } from "express";
import { registrationController } from "../controllers/registration.js";
import type { PrismaClient } from "../generated/prisma/client.js";

export function authRoutes(db: PrismaClient | undefined, cost: number) {
  const router = Router();
  router.post("/register", json({ limit: "8kb" }), registrationController(db, cost));
  return router;
}
