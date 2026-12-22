import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { dashboard } from "../services/dashboard.js";
import { summary } from "./recipes.js";

export function dashboardController(db: PrismaClient | undefined): RequestHandler {
  return async (_req, res) => {
    const { recentRecipes, ...overview } = await dashboard(db, res.locals.session);
    res.json({ ...overview, recentRecipes: recentRecipes.map(summary) });
  };
}
