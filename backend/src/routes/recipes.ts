import { json, Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { recipeController } from "../controllers/recipes.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import type { AuthService } from "../services/auth.js";
import { recipeService } from "../services/recipes.js";

export function recipeRoutes(db: PrismaClient | undefined, config: AuthConfig, auth: AuthService) {
  const router = Router();
  const body = json({ limit: "2mb" });
  const { list, get, save, remove, identify } = recipeController(recipeService(db));
  router.use(authenticate(auth, config));
  router.get("/", list);
  router.get("/:id", identify, get);
  router.use(requireCsrf(config));
  router.post("/", body, save);
  router.put("/:id", identify, body, save);
  router.delete("/:id", identify, remove);
  return router;
}
