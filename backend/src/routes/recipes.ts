import { requireJson } from "../middlewares/requireJson.js";
import { recipeImageController } from "../controllers/recipeImages.js";
import type { ImageStorageService } from "../services/imageStorage.js";
import { json, Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { recipeController } from "../controllers/recipes.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import type { AuthService } from "../services/auth.js";
import { recipeService } from "../services/recipes.js";

export function recipeRoutes(db: PrismaClient | undefined, config: AuthConfig, auth: AuthService, storage?: ImageStorageService) {
  const router = Router();
  const body = json({ limit: "2mb" });
  const { list, get, save, favorite, remove, identify } = recipeController(recipeService(db, storage));
  const images = recipeImageController(db, storage);
  router.use(authenticate(auth, config));
  router.get("/", list);
  router.get("/:id", identify, get);
  router.get("/:id/image", identify, images.get);
  router.use(requireCsrf(config));
  router.put("/:id/image", identify, images.put);
  router.delete("/:id/image", identify, images.remove);
  router.post("/", body, requireJson, save);
  router.put("/:id", identify, body, requireJson, save);
  router.patch("/:id/favorite", identify, json({ limit: "1kb" }), requireJson, favorite);
  router.delete("/:id", identify, remove);
  return router;
}
