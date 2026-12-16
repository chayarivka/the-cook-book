import { z } from "zod";

const port = z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.int().min(1).max(65535));

export function readConfig(env: NodeJS.ProcessEnv) {
  const result = port.safeParse(env.PORT ?? "3000");
  if (!result.success) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }
  return { port: result.data };
}
