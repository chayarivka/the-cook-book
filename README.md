# THE COOK BOOK

A private digital cookbook for managing recipes and shopping lists in a Hebrew, right-to-left interface.

## Run the backend locally

Use Node.js 24 and npm. From the repository root, run

```sh
cd backend
npm ci
npm run typecheck
npm test
npm run build
npm start
```

In another terminal, run `curl http://127.0.0.1:3000/api/health`. Expect HTTP 200 and `{"status":"ok"}`. This checks the API process only. No database is required.

The server listens on the loopback interface. To change the port, copy [backend/.env.example](backend/.env.example) to `backend/.env` and set `PORT` to an integer from 1 to 65535. An exported `PORT` takes precedence. Restart after configuration changes and rebuild after editing TypeScript.

## Repository layout

| Path | Purpose |
| --- | --- |
| `frontend/` | Planned Angular and TypeScript client (T04) |
| `backend/` | Express and TypeScript API. Database setup is planned for T03. |
| `docs/` | [Requirements](docs/SPEC.md), [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md) and [ticket roadmap](docs/TICKETS.md) |
| [AGENTS.md](AGENTS.md) | Instructions for working on an approved ticket |
| [.gitignore](.gitignore) | Rules for local configuration, private files and generated output |

Keep credentials out of source files. Use local `.env` files for private settings and only placeholders in `.env.example`. Keep private uploads under `backend/uploads/` or outside the repository.
