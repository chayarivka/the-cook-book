import { z } from "zod";
import { MeasurementUnit } from "../generated/prisma/client.js";

// Reject extra scale before PostgreSQL can round a numeric(12,4) value.
const amount = z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,4})?$/).regex(/[1-9]/);

export const measurement = z.strictObject({
  unit: z.enum(MeasurementUnit),
  quantity: amount.nullable(),
}).refine(({ unit, quantity }) => {
  const special = unit === MeasurementUnit.AsNeeded || unit === MeasurementUnit.ToTaste;
  return special === (quantity === null);
}, { path: ["quantity"] });
