# THE COOK BOOK

A private digital cookbook for managing recipes and shopping lists in a Hebrew, right-to-left interface.

## Clean local setup

Use a fresh checkout of the whole repository, Node.js 24.15+ within 24.x,
npm and PostgreSQL 17. Run Node on the host. Choose **one** database option
below. Compose runs only PostgreSQL. Use free ports 5432, 3000 and 4200.
Commands work in PowerShell and POSIX shells unless marked otherwise.
On Windows use PowerShell with Node and Git on PATH, and use `npm.cmd` and
`npx.cmd` if script execution is restricted. Run commands one at a time
and stop on errors. Never point these steps at production, a forwarded
port or a database containing personal data.

### 1. Prepare the backend

From the repository root in a fresh shell, clear any inherited project
variables first. Environment variables take precedence over the file.
Keep both lockfiles and install development dependencies for building.

```sh
cd backend
npm ci
```

For a **new** setup, this command creates an ignored `.env` from
[the template](backend/.env.example). It refuses to overwrite a file.
It fills all three database placeholders with the same random hex password
and generates two independent Base64 secrets without printing them.

```sh
node -e "
const fs = require('node:fs')
const random = require('node:crypto').randomBytes
const text = fs.readFileSync('.env.example', 'utf8')
  .replaceAll('REPLACE_WITH_RANDOM_HEX', random(24).toString('hex'))
  .replace('JWT_SECRET=', 'JWT_SECRET=' + random(32).toString('base64'))
  .replace('CSRF_SECRET=', 'CSRF_SECRET=' + random(32).toString('base64'))
fs.writeFileSync('.env', text, {flag: 'wx', mode: 0o600})
"
```

Alternatively copy the template manually and supply equivalent values.
Use independent random keys of at least 32 bytes each before Base64 encoding.
Keep the file private, including Windows ACLs. For an existing installation
preserve its secrets and storage. Changing the file does not change an
initialized volume's database password.

### 2. Prepare PostgreSQL 17

Stay in `backend/`. Check both URLs privately before migrations. The required
local targets are `127.0.0.1:5432/cookbook` for development and
`127.0.0.1:5432/cookbook_test` for disposable integration data, without URL
parameters. The test suite checks both and verifies the connected database.
The migration CLI uses whichever `DATABASE_URL` it receives.

**Option A — Docker Compose v2** (Docker Desktop with Linux containers on Windows).
For a clean installation use a fresh project and volume. Compose uses
`the-cook-book` by default. If already in use, set a unique `COMPOSE_PROJECT_NAME`
in the shell for every Compose command and ensure the port is free.

```sh
docker compose config --quiet
docker compose up -d --wait
docker compose exec -T db psql -U cookbook -d cookbook -Atc "SELECT current_database(),current_user"
docker compose exec -T db createdb -U cookbook cookbook_test
docker compose exec -T db psql -U cookbook -d cookbook_test -Atc "SELECT current_database(),current_user"
```

Run `createdb` only once per new volume. Expect `cookbook|cookbook` and
`cookbook_test|cookbook`. Use `docker compose stop` to keep the volume
and `docker compose up -d --wait` to restart.

**Option B — native Windows PostgreSQL.** Install PostgreSQL 17 with the
command-line tools, start its Windows service and add the installation's
`bin` directory to PATH. Use a new local cluster with password authentication.
Replace `postgres` below if your administrative role differs. Enter the new
role's password from `POSTGRES_PASSWORD` when prompted, and the administrator
password at the connection prompts. Stop if the role or databases already
exist and verify ownership instead of resetting anything.

```powershell
createuser -h 127.0.0.1 -p 5432 -U postgres --pwprompt cookbook
createdb -h 127.0.0.1 -p 5432 -U postgres -O cookbook cookbook
createdb -h 127.0.0.1 -p 5432 -U postgres -O cookbook cookbook_test
psql -h 127.0.0.1 -p 5432 -U cookbook -d cookbook -Atc "SELECT current_database(),current_user"
psql -h 127.0.0.1 -p 5432 -U cookbook -d cookbook_test -Atc "SELECT current_database(),current_user"
```

### 3. Generate and migrate

Run in `backend/` with Prisma 7.10.1 from the lockfile. First use may need
access to `binaries.prisma.sh`. Keep TLS and checksum verification enabled.
If retrieval fails, stop and resolve access before continuing.

```sh
npm run db:generate
npx prisma validate
npm run db:migrate
npx prisma migrate status
```

Expect all three committed migrations applied. Repeat `npm run db:migrate`
to confirm no pending migrations. Never substitute `db push` or direct SQL
for migration tracking. Migrate the test database separately. This portable
Node command checks the test URL and overrides the database only in the
child processes running the locked Prisma CLI.

```sh
node --env-file=.env -e "
const url = new URL(process.env.TEST_DATABASE_URL)
const local = ['postgres:', 'postgresql:'].includes(url.protocol)
  && url.host === '127.0.0.1:5432' && url.pathname === '/cookbook_test'
  && url.search === '' && url.hash === ''
if (local === false) throw Error('Unexpected test target')
for (const action of ['deploy', 'status']) {
  require('node:child_process').execFileSync(process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', action],
    {stdio: 'inherit', env: {...process.env, DATABASE_URL: url.href}})
}
"
```

After schema updates regenerate the client and migrate both databases again.

### 4. Test, build and start

In `backend/`, use a private, hard-link-capable image directory. The template
uses ignored `backend/uploads/recipes`. On Windows use a private NTFS location
with access restricted to the application user. Keep uploads outside static
assets. See [storage requirements](docs/ARCHITECTURE.md#storage-and-consistency).

```sh
npm run typecheck
npm test
npm run test:db
npm run build
npm start
```

The first test command runs backend unit tests. The database suite also
commits isolated fixtures and cleans them up. Use only the disposable target.
The server binds to loopback on `PORT` (default 3000). Rebuild after edits.
The [demo seed](#optional-local-demo-cookbook) is optional after the build.

In a second terminal from the repository root, keep the sibling backend
source available for shared quantity calculations.

```sh
cd frontend
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Visit http://localhost:4200/ and check both http://127.0.0.1:3000/api/health
and http://localhost:4200/api/health for HTTP 200 and `{"status":"ok"}`.
These check the process and proxy. Confirm database access by signing in
and loading the dashboard. Stop each Node process with Ctrl+C.

The development proxy routes `/api` to `http://127.0.0.1:3000`. For a
different backend port set `$env:API_ORIGIN = "http://127.0.0.1:3100"`
in PowerShell or `export API_ORIGIN=http://127.0.0.1:3100` in a POSIX shell
before Angular startup. Static builds require separate API routing.

See [cloud readiness and verification limits](docs/CLOUD-READINESS.md)
before considering release. Native Windows setup and Prisma migration
tracking remain unverified.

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
write, including registration, login and logout. Local development defaults to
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

## Optional local demo cookbook

1. Complete the backend and PostgreSQL setup above, including client generation
   and migrations. Verify that the local database is disposable development
   data. Do not use a tunnel or proxy to a live database.
2. In the backend environment set `NODE_ENV=development` and point `DATABASE_URL`
   at the local database `127.0.0.1:5432/cookbook` without query or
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
