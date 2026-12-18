import { json, Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { categoryController } from "../controllers/categories.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import type { AuthService } from "../services/auth.js";
import { categoryService } from "../services/categories.js";

export function categoryRoutes(db: PrismaClient | undefined, config: AuthConfig, auth: AuthService) {
  const router = Router();
  const body = json({ limit: "8kb" });
  const { list, save, remove } = categoryController(categoryService(db));
  router.use(authenticate(auth, config));
  router.get("/", list);
  router.use(requireCsrf(config));
  router.post("/", body, save);
  router.patch("/:id", body, save);
  router.delete("/:id", remove);
  return router;
}
