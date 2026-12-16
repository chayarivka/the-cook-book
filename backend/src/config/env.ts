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
  return { port: result.data, bcryptCost: bcryptCost.data };
}
