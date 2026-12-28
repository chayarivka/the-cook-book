import { shoppingListRoutes } from "./routes/shoppingLists.js";
import { dashboardController } from "./controllers/dashboard.js";
import type { ImageStorageService } from "./services/imageStorage.js";
import { recipeRoutes } from "./routes/recipes.js";
import { ingredientRoutes } from "./routes/ingredients.js";
import { categoryRoutes } from "./routes/categories.js";
import { authService } from "./services/auth.js";
import { userRoutes } from "./routes/users.js";
import { ResourceNotFound } from "./repositories/ownership.js";
import cors from "cors";
import type { AuthConfig } from "./config/auth.js";
import { authenticate, requireOrigin } from "./middlewares/auth.js";
import express from "express";
import { errorHandler } from "./middlewares/errorHandler.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { authRoutes } from "./routes/auth.js";

export function createApp(db: PrismaClient | undefined, cost: number, config: AuthConfig, storage?: ImageStorageService) {
  const app = express();
  app.disable("x-powered-by");

  app.use("/api", (_req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "Referrer-Policy": "no-referrer",
    });
    if (config.cookie.secure) res.set("Strict-Transport-Security", "max-age=31536000");
    next();
  }, requireOrigin(config), cors({
    origin: config.origins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    exposedHeaders: ["X-CSRF-Token"],
  }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const service = authService(db, cost, config.jwtKey);
  app.use("/api/auth", authRoutes(db, cost, config, service));
  app.use("/api/users", userRoutes(db, cost, config, service));
  app.use("/api/categories", categoryRoutes(db, config, service));
  app.use("/api/ingredients", ingredientRoutes(db, config, service));
  app.get("/api/dashboard", authenticate(service, config), dashboardController(db));
  app.use("/api/shopping-lists", shoppingListRoutes(db, config, service));
  app.use("/api/recipes", recipeRoutes(db, config, service, storage));

  app.use((_req, _res, next) => {
    next(new ResourceNotFound());
  });

  app.use(errorHandler);
  return app;
}
