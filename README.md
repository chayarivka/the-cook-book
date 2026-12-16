# THE COOK BOOK

A private digital cookbook for managing recipes and shopping lists in a Hebrew, right-to-left interface.

## Initial setup

At T01, Git is the only prerequisite. To create a local checkout, run

```sh
git clone https://github.com/chayarivka/the-cook-book.git
cd the-cook-book
git status --short
git ls-files
```

A fresh checkout should have a clean status. Look for both directory placeholders and the planning documents in the file list. There are no packages to install, environment variables to set, or services to start yet.

## Repository layout

| Path | Purpose |
| --- | --- |
| `frontend/` | Planned Angular and TypeScript client (T04) |
| `backend/` | Planned Express and TypeScript API (T02) with Prisma and PostgreSQL (T03) |
| `docs/` | [Requirements](docs/SPEC.md), [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md) and [ticket roadmap](docs/TICKETS.md) |
| [AGENTS.md](AGENTS.md) | Instructions for working on an approved ticket |
| [.gitignore](.gitignore) | Rules for local configuration, private files and generated output |

Each empty application directory has a `.gitkeep` so Git can preserve it. Remove the placeholder when the directory gains its first tracked project files.

Keep credentials out of source files. Use local `.env` files for private settings and only placeholders in any future `.env.example`. Keep private uploads under `backend/uploads/` or outside the repository.
