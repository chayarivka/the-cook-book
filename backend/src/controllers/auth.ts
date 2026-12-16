import { z } from "zod";
import type { AuthService } from "../services/auth.js";
import type { RequestHandler, Response } from "express";
import type { AuthConfig } from "../config/auth.js";
import { csrfToken, lifetime } from "../services/session.js";
import { registrationSchema } from "../validators/registration.js";

// Count attempts for a valid email before checking password length or bcrypt.
const loginSchema = z.strictObject({ email: registrationSchema.shape.email, password: z.unknown() });

function invalid(res: Response) {
  res.status(401).json({ error: "Invalid email or password" });
}

export const normalizeLoginEmail: RequestHandler = (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res);
  req.body = parsed.data;
  next();
};

export function authController(service: AuthService, config: AuthConfig) {
  function sendIdentity(res: Response, jti: string, user: { id: number; fullName: string; email: string }) {
    res.set("X-CSRF-Token", csrfToken(jti, config.csrfKey));
    const { id, fullName, email } = user;
    res.json({ id, fullName, email });
  }

  const login: RequestHandler = async (req, res) => {
    const parsed = registrationSchema.shape.password.safeParse(req.body.password);
    if (!parsed.success) return invalid(res);
    const result = await service.login(req.body.email, parsed.data);
    if (!result) return invalid(res);
    const { token, jti } = result.session;
    res.cookie(config.cookieName, token, { ...config.cookie, maxAge: lifetime * 1000 });
    sendIdentity(res, jti, result.user);
  };

  const me: RequestHandler = (_req, res) => {
    sendIdentity(res, res.locals.session.jti, res.locals.user);
  };

  const logout: RequestHandler = async (_req, res) => {
    const { jti, expiresAt } = res.locals.session;
    await service.logout(jti, expiresAt);
    res.clearCookie(config.cookieName, config.cookie);
    res.sendStatus(204);
  };
  return { login, me, logout };
}
