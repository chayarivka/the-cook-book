import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { searchIngredients } from "../services/ingredients.js";
import { ingredientQuery } from "../validators/ingredients.js";

export function ingredientController(db: PrismaClient | undefined): RequestHandler {
  return async (req, res) => {
    const input = ingredientQuery.safeParse(req.query);
    if (!input.success) {
      res.status(400).json({ error: "Invalid ingredient query" });
      return;
    }
    res.json(await searchIngredients(db, res.locals.session, input.data.q));
  };
}
