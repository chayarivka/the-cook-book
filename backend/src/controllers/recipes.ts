import type { RequestHandler } from "express";
import type { recipeService } from "../services/recipes.js";
import { favoriteInput, recipeInput, recipeIssues, parseRecipeQuery } from "../validators/recipes.js";
import { resourceId } from "../validators/resourceId.js";

type Service = ReturnType<typeof recipeService>;

export function summary<T extends { imagePath: string | null }>({ imagePath, ...fields }: T) {
  return { ...fields, hasImage: imagePath !== null };
}

function detail({ ingredients, ...recipe }: Awaited<ReturnType<Service["get"]>>) {
  return {
    ...summary(recipe),
    ingredients: ingredients.map(({ ingredient, quantity, ...line }) => ({
      ...line, name: ingredient.name, quantity: quantity?.toFixed() ?? null,
    })),
  };
}

export function recipeController(service: Service) {
  const list: RequestHandler = async (req, res) => {
    const query = parseRecipeQuery(req.url, req.query);
    if (!query) {
      res.status(400).json({ error: "Invalid recipe" });
      return;
    }
    res.json((await service.list(res.locals.session, query)).map(summary));
  };

  const get: RequestHandler = async (req, res) => {
    res.json(detail(await service.get(res.locals.session, res.locals.recipeId)));
  };

  const requireJson: RequestHandler = (req, res, next) => {
    if (!req.is("application/json")) {
      res.status(415).json({ error: "Invalid request body" });
      return;
    }
    next();
  };

  const favorite: RequestHandler = async (req, res) => {
    const input = favoriteInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid recipe" });
      return;
    }
    res.json(await service.setFavorite(res.locals.session, res.locals.recipeId, input.data.isFavorite));
  };

  const save: RequestHandler = async (req, res) => {
    const input = recipeInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: "Invalid recipe", issues: recipeIssues(input.error) });
      return;
    }
    const recipe = await service.save(res.locals.session, input.data, res.locals.recipeId);
    if (req.method === "POST") res.status(201).location("/api/recipes/" + recipe.id);
    res.json(detail(recipe));
  };

  const remove: RequestHandler = async (_req, res) => {
    await service.remove(res.locals.session, res.locals.recipeId);
    res.sendStatus(204);
  };

  const identify: RequestHandler = (req, res, next) => {
    const id = resourceId.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ error: "Invalid recipe" });
      return;
    }
    res.locals.recipeId = id.data;
    next();
  };
  return { list, get, save, favorite, requireJson, remove, identify };
}
