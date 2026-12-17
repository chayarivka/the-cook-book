import { createHmac, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";

const issuer = "the-cook-book-api";
const audience = "the-cook-book-web";
export const lifetime = 7200;

const claims = z.object({
  sub: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.int().max(2147483647)),
  jti: z.uuidv4(),
  sessionVersion: z.int().nonnegative().max(2147483647),
  iat: z.int().positive(),
  exp: z.int().positive(),
  iss: z.literal(issuer),
  aud: z.literal(audience),
});

export async function issueSession(userId: number, sessionVersion: number, key: Buffer) {
  const jti = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({ sessionVersion })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(issuer).setAudience(audience)
    .setSubject(String(userId)).setJti(jti)
    .setIssuedAt(now).setExpirationTime(now + lifetime)
    .sign(key);
  return { token, jti };
}

export async function verifySession(token: string, key: Buffer) {
  try {
    // Reject alternate encodings of the same signature accepted by tolerant decoders.
    const signature = token.split(".")[2];
    if (!signature || Buffer.from(signature, "base64url").toString("base64url") !== signature) {
      return null;
    }
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"], issuer, audience, typ: "JWT", maxTokenAge: lifetime,
    });
    const result = claims.safeParse(payload);
    if (!result.success) return null;
    const { sub, jti, exp, iat } = result.data;
    if (exp - iat !== lifetime) return null;
    return { userId: sub, sessionVersion: result.data.sessionVersion, jti, expiresAt: new Date(exp * 1000) };
  } catch {
    return null;
  }
}

export function csrfToken(jti: string, key: Buffer) {
  return createHmac("sha256", key).update(jti).digest("base64url");
}
