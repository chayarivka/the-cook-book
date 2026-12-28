# Cloud readiness checklist

This is a planning and verification checklist. No hosting provider has been
selected and no deployment has been performed. Start with the
[clean local setup](../README.md#clean-local-setup).

## Release gates

- [ ] **Block deployment until [#35](https://github.com/chayarivka/the-cook-book/issues/35)
  is resolved.** Prisma 7.10.1 brings in mysql2 3.24.4. The documented
  PostgreSQL-only path avoids the affected MySQL behavior, but the dependency
  finding remains open. Verify the separate fix with clean installs, generation,
  migrations, tests and audits. Run `npm audit` in both projects. Preserve the
  [scoped Effect 3.22.1 override](ARCHITECTURE.md#temporary-effect-override)
  until its own compatibility review.
- [ ] Verify a clean setup on native Windows and a disposable PostgreSQL 17
  instance. Record Prisma validation, generation, migration deployment, status
  and a second deployment with nothing pending. Check native Sharp, filesystem
  ACLs, hard links, photo replacement and the
  [Windows review](ARCHITECTURE.md#consolidated-local-windows-review-after-t22).
- [ ] Record release revision, successful builds and test results, outstanding
  warnings, restore evidence and owner approval. Keep test and demo data out
  of production. The [demo seed](../README.md#optional-local-demo-cookbook)
  is local and opt-in only.

## Build and runtime boundaries

- [ ] Build from repository root context with separate locked installs in
  `frontend/` and `backend/`. Preserve relative paths. Angular imports
  `backend/src/shared/quantity.ts`. Include that file in the frontend build
  context. Exclude private environment files, uploads and host node_modules.
- [ ] Serve only `frontend/dist/cookbook/browser/` as public assets after
  `npm run build`. Preserve license notices. Support direct navigation to
  Angular routes with an index.html fallback. Route `/api` first, including
  errors and preflight. Angular's development proxy and API_ORIGIN do not
  configure the production bundle. Keep credentials out of static files.
- [ ] In the backend build include source, Prisma schema, committed migrations,
  prisma.config.ts, TypeScript configs and locked build tools. Run
  `npm run db:generate` before `npm run build`. Install native bcrypt and
  Sharp for the target OS, architecture and libc. Verify both load.
  Start with `npm start` from backend with dist and runtime dependencies.
- [ ] Use a separate controlled migration step with the locked Prisma CLI,
  verified database URL and appropriate role. Take a backup first. Apply
  `npm run db:migrate` once per release and check `npx prisma migrate status`.
  Plan backward-compatible rollout and recovery. Never reset live data.
- [ ] Express listens on **127.0.0.1** and PORT. Verify an HTTPS reverse proxy
  can reach it within the same network namespace. An external container
  cannot reach that listener directly. Review any required binding change
  separately. Check API health, authenticated database access and image
  storage independently. Health alone only proves process availability.

## Security and operations

- [ ] Inject NODE_ENV=production, PORT, DATABASE_URL, BCRYPT_COST, JWT_SECRET,
  CSRF_SECRET, ALLOWED_ORIGINS and IMAGE_STORAGE_DIR at runtime. Use separate
  secret-managed random keys per [authentication policy](ARCHITECTURE.md#authentication).
  Plan key rotation and session invalidation. Use least-privilege database
  access, verified TLS, connection limits and redacted logs. Omit Compose,
  test and demo credentials.
- [ ] Enforce HTTPS and verify redirects, HSTS, Secure host-only cookies,
  frontend document security headers and API headers at the public boundary.
  Prefer same-origin /api. Verify exact HTTPS origins, credentialed CORS,
  CSRF header exposure, rejected foreign origins and authenticated writes.
  Review SameSite=Lax before any cross-site arrangement.
- [ ] Express proxy trust is off. Verify the actual client IP at the app.
  Strip untrusted forwarding headers and trust only known proxy hops after
  review. Shared proxy addresses can exhaust a single quota. Check registration,
  login and password-change throttling, including 429 responses. Counters
  reset on restart and are per process. Require shared enforcement before
  scaling out. Registration 409 still reveals existing email addresses.
- [ ] Set request timeouts, capacity alerts and proxy limits compatible with
  the API, including 5 MiB image uploads. Monitor failures without logging
  passwords, tokens, private images or request bodies.

## Private storage and recovery

- [ ] Mount a dedicated persistent volume at an external absolute path outside
  public assets and the application tree. Use private permissions and verify
  same-directory hard links, restart persistence and owner-only image reads.
  All writers need the same filesystem semantics. An ephemeral container
  directory or an object-store URL cannot satisfy this interface.
- [ ] Define recovery objectives, encrypted retention and restricted access.
  Stop writers, drain requests and capture PostgreSQL and the image volume
  as a matched pair. Restore both into isolation and verify recipe associations,
  access controls and missing files. Follow the
  [offline recovery procedure](ARCHITECTURE.md#offline-recovery) for dry-run
  reconciliation. Never run automatic orphan deletion during startup.

## Evidence and limitations

The T32 clean Linux copy at 3c2114e used Node 24.22.3. Both npm ci installs
(with audit disabled for this smoke check) and the Angular production build
passed. Docker Compose v2 validated the configuration, started PostgreSQL 17
in a fresh project and authenticated both local database URLs. The temporary
volume was removed. Prisma generation stopped at HTTP 403 on the engine
checksum download. Integrity checks stayed enabled. This run did not verify
migration tracking, clean backend build/start, seeding or full application
tests. Native Windows, live proxy/TLS, backups and restoration remain open.

Earlier [T30 verification](ARCHITECTURE.md#t30--system-and-security-verification)
used isolated PostgreSQL with directly applied SQL. T31 separately passed
12 focused tests and checked the compiled seed's production refusal and
repeat execution. These are historical results.
