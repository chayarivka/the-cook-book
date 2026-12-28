import { createHmac, randomBytes } from "node:crypto";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Request } from "express";

export function authLimits() {
  const key = randomBytes(32);
  const ip = (req: Request) => ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown");
  const options = {
    windowMs: 15 * 60 * 1000,
    skipSuccessfulRequests: true,
    legacyHeaders: false,
    standardHeaders: "draft-8" as const,
    message: { error: "Too many login attempts" },
  };
  const ipOptions = { ...options, limit: 20, keyGenerator: ip };
  return {
    registration: rateLimit({
      ...ipOptions, skipSuccessfulRequests: false, message: { error: "Too many registration attempts" },
    }),
    byIp: rateLimit(ipOptions),
    byAccount: rateLimit({
      ...options, limit: 5,
      keyGenerator: req => createHmac("sha256", key)
        .update(ip(req)).update("\0").update(req.body.email).digest("hex"),
    }),
  };
}
