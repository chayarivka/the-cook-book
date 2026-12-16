import { timingSafeEqual } from "node:crypto";
import { parse } from "cookie";
import type { RequestHandler } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { AuthService } from "../services/auth.js";
import { csrfToken } from "../services/session.js";

export function requireOrigin(config: AuthConfig): RequestHandler {
  return (req, res, next) => {
    const origin = req.get("Origin");
    const safe = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (origin === undefined ? !safe : !config.origins.includes(origin)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

export function authenticate(service: AuthService, config: AuthConfig): RequestHandler {
  return async (req, res, next) => {
    const token = parse(req.headers.cookie ?? "")[config.cookieName];
    const identity = token && await service.identify(token);
    if (identity) {
      res.locals.session = identity.session;
      res.locals.user = identity.user;
      next();
      return;
    }
    res.clearCookie(config.cookieName, config.cookie);
    res.status(401).json({ error: "Unauthorized" });
  };
}

export function requireCsrf(config: AuthConfig): RequestHandler {
  return (req, res, next) => {
    const supplied = Buffer.from(req.get("X-CSRF-Token") ?? "");
    const expected = Buffer.from(csrfToken(res.locals.session.jti, config.csrfKey));
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}
