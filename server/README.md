# Campaign Review & Approval System — Server

Express + TypeScript + Drizzle ORM (mysql2) + MySQL (InnoDB). See [`../SPEC.md`](../SPEC.md) for the state machine, data model, and API contract this is built against.

## Setup

```bash
npm install
cp .env.example .env   # then point DATABASE_URL at your MySQL 8 instance
npm run db:generate    # (re)generate SQL migrations from src/db/schema.ts into ./drizzle
npm run db:push        # apply schema directly to the dev database (skips migration files)
npm run dev             # start the API on PORT (default 4000)
```

`GET /api/health` is the only route wired up so far — it just confirms the process boots and stays up. No business routes yet; those land per the API contract in `SPEC.md §4`.

`npm run dev` runs via `nodemon` (config in `nodemon.json`), which execs `tsx src/server.ts` and restarts on changes under `src/`.

## Security middleware (baseline)

- **`helmet()`** — sets standard hardening headers (CSP, `X-Frame-Options`, HSTS, etc.).
- **`cors()`** — restricted to `CORS_ORIGIN` (comma-separated allowlist, not a wildcard) with `credentials: true`, since auth will move to an httpOnly cookie.
- **`cookie-parser`** — parses cookies for when JWT auth reads a cookie instead of (or alongside) the `Authorization` header.

These are process-wide baseline hardening; JWT verification + `requireRole` middleware (Tier 1 RBAC, `SPEC.md §1a`) still need to be built in `src/middleware/` before any real route goes in.

## Layout

```
src/
  app.ts          Express app (middleware only, for now)
  server.ts       entry point
  config/env.ts   env loading/validation
  db/
    schema.ts     Drizzle table definitions (mirrors SPEC.md §2.1)
    client.ts     mysql2 pool + drizzle instance — import `db` from here
  routes/         (empty — Day 1 API build)
  controllers/    (empty)
  middleware/     (empty — JWT auth, requireRole, etc.)
  services/       (empty — transactional transition logic, fingerprinting)
  validators/     (empty — request body validation)
  utils/          (empty)
drizzle/          generated SQL migrations (drizzle-kit generate)
drizzle.config.ts
nodemon.json      dev process supervisor config (execs tsx)
```

## Notes

- MySQL 8 defaults to the InnoDB engine, so `drizzle-kit`'s generated `CREATE TABLE` statements don't need an explicit `ENGINE=InnoDB` clause (drizzle-orm's mysql-core table builder has no engine option to set one anyway) — if your MySQL install has a different default engine, verify tables land as InnoDB after `db:push`/applying the migration.
- `npm audit` still flags a moderate vulnerability in `esbuild`, pulled in transitively by `drizzle-kit`'s dev-only tooling — it's not part of the runtime server and isn't exposed here, so it's left as-is rather than downgrading `drizzle-kit`.
