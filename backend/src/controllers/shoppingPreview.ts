import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { shoppingPreview } from "../services/shoppingPreview.js";
import { previewInput } from "../validators/shoppingPreview.js";

export function previewController(db: PrismaClient | undefined): RequestHandler {
  return async (req, res) => {
    const input = previewInput.safeParse(req.body);
    if (!input.success || Object.keys(req.query).length) {
      res.status(400).json({ error: "Invalid recipe selection" });
      return;
    }
    res.json({ items: await shoppingPreview(db, res.locals.session, input.data.recipes) });
  };
}
