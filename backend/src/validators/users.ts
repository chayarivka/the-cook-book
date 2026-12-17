import { z } from "zod";
import { registrationSchema } from "./registration.js";

export const nameSchema = registrationSchema.pick({ fullName: true });
const { password } = registrationSchema.shape;
export const passwordSchema = z.strictObject({ currentPassword: password, newPassword: password });
