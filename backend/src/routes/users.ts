import { json, Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { AuthConfig } from "../config/auth.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { userController } from "../controllers/users.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import type { AuthService } from "../services/auth.js";
import { userService } from "../services/users.js";

export function userRoutes(db: PrismaClient | undefined, cost: number, config: AuthConfig, auth: AuthService) {
  const router = Router();
  const body = json({ limit: "8kb" });
  const { name, password } = userController(userService(db, cost), config);
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5, skipSuccessfulRequests: true,
    keyGenerator: (_req, res) => String(res.locals.session.userId),
    legacyHeaders: false, standardHeaders: "draft-8",
    message: { error: "Too many password attempts" },
  });
  router.use(authenticate(auth, config), requireCsrf(config));
  router.patch("/me", body, name);
  router.patch("/me/password", limit, body, password);
  return router;
}
