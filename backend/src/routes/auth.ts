import type { AuthService } from "../services/auth.js";
import { json, Router } from "express";
import type { AuthConfig } from "../config/auth.js";
import { authController, normalizeLoginEmail } from "../controllers/auth.js";
import { registrationController } from "../controllers/registration.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { authenticate, requireCsrf } from "../middlewares/auth.js";
import { authLimits } from "../middlewares/loginLimits.js";

export function authRoutes(db: PrismaClient | undefined, cost: number, config: AuthConfig, service: AuthService) {
  const router = Router();
  const body = json({ limit: "8kb" });
  const limits = authLimits();
  const session = authenticate(service, config);
  const { login, logout, me } = authController(service, config);

  router.post("/register", limits.registration, body, registrationController(db, cost));
  router.post("/login", limits.byIp, body, normalizeLoginEmail, limits.byAccount, login);
  router.get("/me", session, me);
  router.post("/logout", session, requireCsrf(config), logout);
  return router;
}
