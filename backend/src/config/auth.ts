import { z } from "zod";

function secret(value: string | undefined, name: string) {
  const parsed = z.base64().safeParse(value);
  if (parsed.success) {
    const key = Buffer.from(parsed.data, "base64");
    if (key.length >= 32) return key;
  }
  throw new Error(`${name} must contain at least 32 random bytes in Base64`);
}

export function readAuthConfig(env: NodeJS.ProcessEnv) {
  const mode = z.enum(["development", "test", "production"]).parse(env.NODE_ENV ?? "development");
  const secure = mode === "production";
  const jwtKey = secret(env.JWT_SECRET, "JWT_SECRET");
  const csrfKey = secret(env.CSRF_SECRET, "CSRF_SECRET");
  if (jwtKey.equals(csrfKey)) throw new Error("JWT and CSRF keys must differ");

  const origins = (env.ALLOWED_ORIGINS ?? (secure ? "" : "http://localhost:4200"))
    .split(",").map(origin => origin.trim());
  for (const origin of origins) {
    const url = URL.parse(origin);
    if (!url || origin !== url.origin || !(url.protocol === "https:" ||
        (!secure && url.protocol === "http:"))) {
      throw new Error("Invalid ALLOWED_ORIGINS");
    }
  }

  return {
    jwtKey, csrfKey, origins,
    cookieName: secure ? "__Host-cookbook_session" : "cookbook_session",
    cookie: { httpOnly: true, secure, sameSite: "lax", path: "/" } as const,
  };
}

export type AuthConfig = ReturnType<typeof readAuthConfig>;
