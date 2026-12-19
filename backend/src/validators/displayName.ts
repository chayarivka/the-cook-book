import { z } from "zod";

export function displayName(max: number, min = 1) {
  return z.string().regex(/^[^\p{Cc}\p{Cs}]*$/u)
    .transform(name => name.trim().replace(/\s+/gu, " "))
    .refine(name => {
      const length = Array.from(name).length;
      return length >= min && length <= max;
    });
}
