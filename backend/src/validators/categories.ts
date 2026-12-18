import { z } from "zod";

export const categoryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int32());

export const categoryInput = z.strictObject({
  name: z.string().regex(/^[^\p{Cc}\p{Cs}]+$/u)
    .transform(name => name.trim().replace(/\s+/gu, " "))
    .refine(name => name.length > 0 && Array.from(name).length <= 80),
});
