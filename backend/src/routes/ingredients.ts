import { Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import { ingredientController } from "../controllers/ingredients.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { authenticate } from "../middlewares/auth.js";
import type { AuthService } from "../services/auth.js";

export function ingredientRoutes(db: PrismaClient | undefined, config: AuthConfig, auth: AuthService) {
  return Router().get("/", authenticate(auth, config), ingredientController(db));
}
