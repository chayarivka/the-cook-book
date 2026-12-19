import { z } from "zod";
import { displayName } from "./displayName.js";

export const categoryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int32());

export const categoryInput = z.strictObject({
  name: displayName(80),
});
