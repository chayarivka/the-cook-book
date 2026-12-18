import type { RequestHandler } from "express";
import type { categoryService } from "../services/categories.js";
import { categoryId, categoryInput } from "../validators/categories.js";

export function categoryController(service: ReturnType<typeof categoryService>) {
  const list: RequestHandler = async (_req, res) => {
    res.json(await service.list(res.locals.session));
  };

  const save: RequestHandler = async (req, res) => {
    const input = categoryInput.safeParse(req.body);
    const id = categoryId.optional().safeParse(req.params.id);
    if (!input.success || !id.success) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }
    const { name } = input.data;
    if (id.data === undefined) {
      res.status(201).json(await service.create(res.locals.session, name));
    } else {
      res.json(await service.rename(res.locals.session, id.data, name));
    }
  };

  const remove: RequestHandler = async (req, res) => {
    const id = categoryId.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }
    await service.remove(res.locals.session, id.data);
    res.sendStatus(204);
  };

  return { list, save, remove };
}
