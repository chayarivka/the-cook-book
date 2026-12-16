import { z } from "zod";

export const registrationSchema = z.strictObject({
  fullName: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Cs}]+$/u),
  // Valid email addresses have no internal whitespace, so this matches normalized_key.
  email: z.string().trim().max(254).pipe(z.email().toLowerCase()),
  password: z.string().refine(value =>
    !/\p{Cs}/u.test(value) && !value.includes("\0") && value.trim().length > 0 &&
    Array.from(value).length >= 15 && Buffer.byteLength(value, "utf8") <= 72
  ),
});

export type Registration = z.infer<typeof registrationSchema>;
