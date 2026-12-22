import type { RequestHandler } from "express";
import type { Identity } from "../services/auth.js";
import type { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.js";
import { shoppingLists } from "../services/shoppingLists.js";
import { resourceId } from "../validators/resourceId.js";
import * as inputs from "../validators/shoppingLists.js";

export function shoppingListController(db: PrismaClient | undefined) {
  const service = shoppingLists(db);
  const identify: RequestHandler = (req, res, next) => {
    for (const key of ["id", "itemId"]) {
      if (req.params[key] === undefined) continue;
      const parsed = resourceId.safeParse(req.params[key]);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid identifier" });
        return;
      }
      res.locals[key] = parsed.data;
    }
    next();
  };

  function write<T>(schema: z.ZodType<T>, run: (locals: { session: Identity["session"]; id: number; itemId: number }, input: T) => Promise<unknown>,
    status = 200): RequestHandler {
    return async (req, res) => {
      const input = schema.safeParse(req.body);
      if (!input.success) {
        res.status(400).json({ error: "Invalid shopping list" });
        return;
      }
      const { session, id, itemId } = res.locals;
      const result = await run({ session, id, itemId }, input.data);
      if (status === 204) res.status(204).end();
      else res.status(status).json(result);
    };
  }

  const list: RequestHandler = async (_req, res) => { res.json(await service.list(res.locals.session)); };
  const get: RequestHandler = async (_req, res) => { res.json(await service.get(res.locals.session, res.locals.id)); };
  return {
    identify, list, get,
    create: write(inputs.createList, ({ session }, input) => service.create(session, input), 201),
    put: write(inputs.putList, ({ session, id }, input) => service.put(session, id, input)),
    remove: write(inputs.version, ({ session, id }, input) => service.remove(session, id, input.updatedAt), 204),
    addRecipes: write(inputs.addRecipes, ({ session, id }, input) =>
      service.append(session, id, input.updatedAt, [], input.recipes)),
    addItem: write(inputs.addItem, ({ session, id }, input) => service.append(session, id, input.updatedAt, [input.item])),
    patchItem: write(inputs.patchItem, ({ session, id, itemId }, input) => service.item(session, id, itemId, input.updatedAt, input)),
    removeItem: write(inputs.version, ({ session, id, itemId }, input) => service.item(session, id, itemId, input.updatedAt, null)),
  };
}
