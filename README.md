# THE COOK BOOK

A private digital cookbook for managing recipes and shopping lists in a Hebrew, right-to-left interface.

## Run the backend locally

Use Node.js 24 and npm. Before starting Express, create `backend/.env` from
`backend/.env.example` if it does not exist. Preserve existing database settings.
Follow the PostgreSQL setup below for registration and authentication.
Set **two different** private Base64 keys, `JWT_SECRET` and `CSRF_SECRET`.
Generate each separately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`.
Keep the results in the local environment only. Missing, short or identical keys
stop startup, even for the health endpoint.

From the repository root, run

```sh
cd backend
npm ci
npm run db:generate
npm run typecheck
npm test
npm run build
npm start
```

In another terminal, run `curl http://127.0.0.1:3000/api/health`. Expect HTTP 200 and `{"status":"ok"}`. This checks the API process only. No database is required.

The server listens on the loopback interface. To change the port, copy [backend/.env.example](backend/.env.example) to `backend/.env` and set `PORT` to an integer from 1 to 65535. An exported `PORT` takes precedence. Restart after configuration changes and rebuild after editing TypeScript.

## Registration

`POST /api/auth/register` accepts a JSON object with only `fullName` (1–100
characters after trimming), `email` (up to 254 characters, trimmed and
lowercased) and `password` (at least 15 Unicode code points, at most 72 UTF-8
bytes, no NUL or whitespace-only passwords). The password is hashed as supplied.
Set `BCRYPT_COST` to an integer from 10 to 14 in `backend/.env` (default 12).

Registration requires a migrated PostgreSQL database. Without `DATABASE_URL`
the health endpoint remains available and valid registration requests return
503. Success returns HTTP 201 with only the new user's numeric `id`. Duplicate
emails return 409. Registration creates no session.
Registration has a separate limit of 20 attempts per IP per 15 minutes,
including successful requests. Excess attempts return 429 with Retry-After.
The 409 response still reveals whether an email is registered.

## Authentication

Use the Angular proxy or send the exact allowed `Origin` header with every
POST, including registration, login and logout. Local development defaults to
`http://localhost:4200`. Set `ALLOWED_ORIGINS` to a comma-separated list of
origins without paths or trailing slashes. Set `NODE_ENV=production` under
HTTPS with explicit HTTPS origins. Never expose server keys in Angular.

- `POST /api/auth/login` takes JSON with email and password. A 200 response
  sets the two-hour HttpOnly cookie and returns only `id`, `fullName` and `email`.
  Invalid credentials receive the same 401. There is no refresh token.
- `GET /api/auth/me` accepts the session cookie and returns the same fields
  from the database. Same-origin GET requests may omit Origin. Both successful
  endpoints send `X-CSRF-Token`. Keep it in memory and recover it via me after
  reload. Cross-origin clients must include credentials.
- `POST /api/auth/logout` needs the cookie, Origin and matching `X-CSRF-Token`.
  HTTP 204 confirms persisted revocation of this session and cookie clearing.
  A 503 does not confirm logout. Retry after database recovery.
- Invalid or expired sessions return 401. Origin and CSRF failures return 403.
  Login throttling returns 429 with Retry-After. The in-memory counters are
  suitable only for single-instance development and reset on restart.
  See [security policy](docs/ARCHITECTURE.md#authentication) for limits.

## Run the frontend locally

Use Node.js 24.15 or newer in the 24.x line with npm. Keep the backend running
in the first terminal as described above. In a second terminal at the repository
root, run

```sh
cd frontend
npm ci
npm start
```

Open http://localhost:4200/ to see the Hebrew welcome screen. It checks the API
once on page load. If the connection fails, start Express and refresh the page.
To check the full development proxy path, run
`curl http://localhost:4200/api/health` and expect `{"status":"ok"}`.

The client uses the `API_BASE_URL` token in `src/app/core/api-base-url.ts`
(default `/api`). The Angular development proxy forwards API requests to
`http://127.0.0.1:3000`. For a different backend port, set `API_ORIGIN` before
starting Angular, for example in PowerShell:

```powershell
$env:API_ORIGIN = "http://127.0.0.1:3100"
npm start
```

From `frontend/`, run `npm run typecheck`, `npm test` and `npm run build`.
The development proxy is separate from the static build.

## Local PostgreSQL 17

Use Docker with Compose v2 and a free local port 5432. Run these commands in
`backend/` after installing the packages above. Prisma CLI needs network access
to binaries.prisma.sh on first use. Keep the CLI, client and pg adapter at 7.10.1.

For a fresh install, copy `.env.example` to `.env` without overwriting existing
settings. Replace all three occurrences of `REPLACE_WITH_RANDOM_HEX` with the
same random value (for example, generate one with `openssl rand -hex 24`).
Compose uses `POSTGRES_PASSWORD` when initializing the volume. Prisma migrations
use `DATABASE_URL`. Reserve `TEST_DATABASE_URL` for a separate disposable database.
Keep these values local. Exported variables override the file.

```sh
docker compose up -d --wait
npx prisma validate
npm run db:migrate
npx prisma migrate status
# Once per new volume
docker compose exec -T db createdb -U cookbook cookbook_test
# Apply migrations separately to the test database (POSIX shell)
(set -a; . ./.env; DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate)
npm run test:db
```

Integration tests require the explicit Compose targets in `.env.example`:
`127.0.0.1:5432/cookbook` for development and `127.0.0.1:5432/cookbook_test`
for tests, without URL parameters. The suite checks both URLs before connecting
and verifies PostgreSQL's current database before creating fixtures.

**T03 verification limitation.** The cloud environment received HTTP 403 from
`binaries.prisma.sh` when downloading the schema engine checksum. Both migrations passed clean PostgreSQL 17 SQL checks. Standard `prisma migrate deploy` remains
unverified here. On a machine with download access, use a fresh local database,
run `npm run db:migrate` and `npx prisma migrate status`, then repeat the migration
command. Expect an up-to-date schema and no pending migrations. Keep TLS and
checksum verification enabled.

Run both `npm test` (HTTP and config) and `npm run test:db` (database constraints).
Schema tests roll back each transaction. Registration and authentication tests exercise real
commits and clean up their own randomly named accounts and categories. Use `docker compose stop`
to stop the database without deleting its named volume. Restart with
`docker compose up -d --wait`. Reapply migrations to both databases after
migration changes and regenerate the client after schema changes.

To reproduce the SQL check without a native engine, use a **new disposable**
database in the local Compose container. From `backend/` in a POSIX shell:

```sh
set -e
docker compose exec -T db createdb -U cookbook cookbook_sql_check
for file in prisma/migrations/*/migration.sql; do
  docker compose exec -T db psql -X -1 -v ON_ERROR_STOP=1 -U cookbook -d cookbook_sql_check < "$file"
done
docker compose exec -T db psql -U cookbook -d cookbook_sql_check -c '\dt'
docker compose exec -T db dropdb -U cookbook cookbook_sql_check
```

Expect nine tables including RevokedToken. This SQL check does not maintain
Prisma migration history. Keep it separate from development and test databases.

Use the committed migrations instead of `db push`. They include PostgreSQL
constraints and indexes described in [Architecture](docs/ARCHITECTURE.md).

## Optional local demo cookbook

1. Complete the backend and PostgreSQL setup above, including client generation
   and migrations. Verify that the local database is disposable development
   data. Do not use a tunnel or proxy to a live database.
2. In the backend environment set `NODE_ENV=development` and point `DATABASE_URL`
   at the local Compose database `127.0.0.1:5432/cookbook` without query or
   fragment. Production and unknown modes are refused. Automated tests use
   `NODE_ENV=test` with `DATABASE_URL` pointing to `cookbook_test` instead.
3. Supply `DEMO_EMAIL` and `DEMO_PASSWORD` privately through the environment
   or ignored `backend/.env`. Use a new fictional address under `example.test`
   and a unique password meeting the registration rules above. Never put
   credentials in command arguments, tracked files or screenshots.
4. From `backend/` run the following explicitly with Node 24.

```sh
npm run build
npm run seed:demo
```

Remove the two demo variables after use. Sign in normally with the supplied
credentials. No startup, install or migration hook runs this command.

The new account has 12 Hebrew recipes across four categories and all three
food types, four favorites and two partially purchased shopping lists
(קניות לשבת and ארוחת בוקר משפחתית). Recipes use the existing placeholder
because PDF downloads do not include the landing photographer’s credits.

All database writes share one transaction. A normalized email collision
leaves the entire existing account untouched, even on concurrent runs.
An unchanged result does not verify the password or account ownership.
Rerunning never resets a password, restores deleted content or replaces
edits. A different unused email creates a separate account. After an
interrupted run, retry with the same address. No reset or removal is automatic.

## Repository layout

| Path | Purpose |
| --- | --- |
| `frontend/` | Standalone Angular and TypeScript client |
| `backend/` | Express and TypeScript API with PostgreSQL and Prisma. |
| `docs/` | [Requirements](docs/SPEC.md), [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md) and [ticket roadmap](docs/TICKETS.md) |
| [AGENTS.md](AGENTS.md) | Instructions for working on an approved ticket |
| [.gitignore](.gitignore) | Rules for local configuration, private files and generated output |

Keep credentials out of source files. Use local `.env` files for private settings and only placeholders in `.env.example`. Keep private uploads under `backend/uploads/` or outside the repository.
