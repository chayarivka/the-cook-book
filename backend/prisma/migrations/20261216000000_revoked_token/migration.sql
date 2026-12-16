CREATE TABLE "RevokedToken" (
    "id" SERIAL PRIMARY KEY,
    "jti" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "RevokedToken_jti_key" ON "RevokedToken"("jti");
CREATE INDEX "RevokedToken_expiresAt_idx" ON "RevokedToken"("expiresAt");
