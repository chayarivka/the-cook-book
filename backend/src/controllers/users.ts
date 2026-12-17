import type { RequestHandler } from "express";
import type { AuthConfig } from "../config/auth.js";
import type { userService } from "../services/users.js";
import { nameSchema, passwordSchema } from "../validators/users.js";

export function userController(service: ReturnType<typeof userService>, config: AuthConfig) {
  const name: RequestHandler = async (req, res) => {
    const input = nameSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid name" });
      return;
    }
    res.json(await service.changeName(res.locals.session, input.data.fullName));
  };

  const password: RequestHandler = async (req, res) => {
    const input = passwordSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid password input" });
      return;
    }
    await service.changePassword(res.locals.session, input.data.currentPassword, input.data.newPassword);
    res.clearCookie(config.cookieName, config.cookie);
    res.sendStatus(204);
  };

  return { name, password };
}
