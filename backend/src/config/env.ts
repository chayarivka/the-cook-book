import path from "node:path";
import { z } from "zod";

const integer = z.string().regex(/^\d+$/).transform(Number);
const cost = integer.pipe(z.int().min(10).max(14));
const port = integer
  .pipe(z.int().min(1).max(65535));

export function readConfig(env: NodeJS.ProcessEnv) {
  const result = port.safeParse(env.PORT ?? "3000");
  if (!result.success) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }
  const bcryptCost = cost.safeParse(env.BCRYPT_COST ?? "12");
  if (!bcryptCost.success) {
    throw new Error("BCRYPT_COST must be an integer from 10 to 14");
  }
  return { port: result.data, bcryptCost: bcryptCost.data, imageDir: imageDirectory(env) };
}

function imageDirectory(env: NodeJS.ProcessEnv) {
  const backend = path.resolve(import.meta.dirname, "../..");
  const project = path.dirname(backend);
  const configured = env.IMAGE_STORAGE_DIR ?? "uploads/recipes";
  const root = path.resolve(backend, configured);
  const local = path.resolve(backend, "uploads");
  const production = env.NODE_ENV === "production";
  const inside = (parent: string) => {
    const rel = path.relative(parent, root);
    return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
  };
  if (!configured.trim() || root === path.parse(root).root || root === local ||
      (production && !path.isAbsolute(configured)) ||
      (inside(project) && (production || !inside(local))) ||
      /(^|[\\/])(public|dist|node_modules|\.git)([\\/]|$)/i.test(root)) {
    throw new Error("Invalid IMAGE_STORAGE_DIR");
  }
  return root;
}
