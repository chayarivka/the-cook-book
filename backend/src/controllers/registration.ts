import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { register } from "../services/registration.js";
import { registrationSchema } from "../validators/registration.js";

const messages = {
  fullName: "Enter a nonblank name of up to 100 characters.",
  email: "Enter a valid email address of up to 254 characters.",
  password: "Use at least 15 characters, not all whitespace, and at most 72 UTF-8 bytes.",
};

export function registrationController(db: PrismaClient | undefined, cost: number): RequestHandler {
  return async (req, res) => {
    const input = registrationSchema.safeParse(req.body);
    if (!input.success) {
      const fields = Object.fromEntries(input.error.issues.map(issue => {
        const field = issue.path[0] as keyof typeof messages | undefined;
        return field ? [field, messages[field]] : ["body", "Provide only fullName, email and password."];
      }));
      res.status(400).json({ error: "Invalid registration", fields });
      return;
    }
    if (!db) {
      res.status(503).json({ error: "Registration unavailable" });
      return;
    }
    const user = await register(db, cost, input.data);
    res.status(201).json({ id: user.id });
  };
}
