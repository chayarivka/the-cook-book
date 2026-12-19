import { raw, type RequestHandler, type Response } from "express";
import { pipeline } from "node:stream/promises";
import type { PrismaClient } from "../generated/prisma/client.js";
import { checkMedia, imageBytes, ImageError, imageTooLarge } from "../services/imageProcessing.js";
import { type ImageStorageService, unavailable } from "../services/imageStorage.js";
import { recipeImages } from "../services/recipeImages.js";

const parse = raw({ limit: imageBytes, inflate: false, type: () => true });
let active = 0;

export function recipeImageController(db?: PrismaClient, storage?: ImageStorageService) {
  function service(res: Response) {
    if (!db || !storage) throw unavailable();
    return recipeImages(db, storage, res.locals.session, res.locals.recipeId);
  }

  const put: RequestHandler = async (req, res) => {
    const images = service(res);
    await images.current();
    const type = checkMedia(req.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "");
    if (active >= 2) {
      res.set("Retry-After", "2");
      throw new ImageError(503, "Image processing busy");
    }
    const cancelled = () => res.destroyed || req.aborted;
    if (cancelled()) return;
    active++;
    try {
      await new Promise<void>((resolve, reject) => {
        parse(req, res, error => error ? reject(error) : resolve());
      });
      if (!cancelled()) await images.upload(req.body, type, cancelled);
      if (!cancelled()) res.sendStatus(204);
    } catch (error) {
      if (cancelled()) return;
      if ((error as { status?: number }).status === 413) imageTooLarge();
      throw error;
    } finally { active--; }
  };

  const get: RequestHandler = async (_req, res) => {
    const { handle, size } = await service(res).open();
    try {
      if (res.destroyed) return;
      res.set({
        "Cache-Control": "private, no-store",
        "Content-Type": "image/webp",
        "Content-Length": String(size),
        "Content-Disposition": 'inline; filename="recipe.webp"',
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      await pipeline(handle.createReadStream(), res);
    } catch {
      if (!res.destroyed) res.destroy();
    } finally { await handle.close(); }
  };

  const remove: RequestHandler = async (_req, res) => {
    await service(res).remove();
    res.sendStatus(204);
  };
  return { get, put, remove };
}
