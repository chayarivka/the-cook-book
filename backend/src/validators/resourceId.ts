import { z } from "zod";

export const positiveInt = z.int32().positive();
export const resourceId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(positiveInt);
