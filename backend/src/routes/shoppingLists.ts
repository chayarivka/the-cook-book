import { json, Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { shoppingListController } from "../controllers/shoppingLists.js";
import { previewController } from "../controllers/shoppingPreview.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import { requireJson } from "../middlewares/requireJson.js";
import type { AuthService } from "../services/auth.js";

export function shoppingListRoutes(db: PrismaClient | undefined, config: AuthConfig, auth: AuthService) {
  const router = Router();
  const c = shoppingListController(db);
  const body = json({ limit: "4mb" });
  const small = json({ limit: "8kb" });
  router.use(authenticate(auth, config));
  router.post("/preview", requireCsrf(config), small, requireJson, previewController(db));
  router.use((req, res, next) => {
    if (Object.keys(req.query).length) res.status(400).json({ error: "Invalid shopping list query" });
    else next();
  });
  router.get("/", c.list);
  router.get("/:id", c.identify, c.get);
  router.use(requireCsrf(config));
  router.post("/", body, requireJson, c.create);
  router.put("/:id", c.identify, body, requireJson, c.put);
  router.delete("/:id", c.identify, small, requireJson, c.remove);
  router.post("/:id/recipes", c.identify, small, requireJson, c.addRecipes);
  router.post("/:id/items", c.identify, small, requireJson, c.addItem);
  router.patch("/:id/items/:itemId", c.identify, small, requireJson, c.patchItem);
  router.delete("/:id/items/:itemId", c.identify, small, requireJson, c.removeItem);
  return router;
}
