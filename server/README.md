# Campaign Review & Approval System — Server

Express + TypeScript + Drizzle ORM (mysql2) + MySQL (InnoDB). See [`../SPEC.md`](../SPEC.md) for the state machine, data model, and API contract this is built against.

## Setup

```bash
npm install
cp .env.example .env   # then point DATABASE_URL at your MySQL 8 instance
npm run db:generate    # (re)generate SQL migrations from src/db/schema.ts into ./drizzle
npm run db:push        # apply schema directly to the dev database (skips migration files)
npm run db:seed        # seed the 4 users from SPEC.md §7 (idempotent)
npm run dev             # start the API on PORT (default 4000)
```

`npm run dev` runs via `nodemon` (config in `nodemon.json`), which execs `tsx src/server.ts` and restarts on changes under `src/`.

## Auth & RBAC

Implements SPEC.md §1a's two-tier model — this layer is Tier 1 only:

- **`POST /api/auth/login`** — the one route SPEC.md itself documents as not requiring a token. Verifies email + password (bcrypt), returns a JWT in the response body *and* sets it as an httpOnly `token` cookie. Subsequent requests can use either `Authorization: Bearer <jwt>` or the cookie — `authenticate` checks both.
- **`POST /api/auth/signup`** — **not in SPEC.md** (added on request). Public, no token required. Lets a caller self-register as `creator`, `brand_reviewer`, or `compliance_reviewer` — **`role: "admin"` is rejected with `400`**, since an open endpoint must not be able to grant user-management power. Returns the same shape as login (token + cookie), `201` instead of `200`.
- **`POST /api/auth/logout`** — **not in SPEC.md** (added alongside signup). Clears the `token` cookie. JWTs are stateless, so there's no server-side session to invalidate — this is the only "logout" a server can do for a cookie it set as httpOnly (the client can't clear it itself). If a client also kept the JWT elsewhere (e.g. in memory, for the `Authorization` header path), discarding that is the client's responsibility. Redirecting to a login screen after logout is a frontend routing decision, not something this endpoint does.
- **`authenticate`** (`src/middleware/authenticate.ts`) — verifies the JWT, attaches `req.user = { sub, email, role }`. `401` if missing/invalid.
- **`requireRole(...roles)`** (`src/middleware/requireRole.ts`) — Tier 1 RBAC: "may this role hit this route at all?" `403` if not. Fine-grained "may this role act *from this content's current state*?" (Tier 2, the transition table) isn't built yet — that lands with the workflow endpoints.
- **`GET/POST /api/users`, `PATCH /api/users/:id/role`** — all admin-only (`requireRole("admin")`). Still the only way to create or promote an `admin` account.

**Why signup can't grant `admin`.** SPEC.md §1a's core design decision is separation of duties: admin (user management + audit view) is deliberately kept out of the approve/reject transition table, and user creation is described as admin-only precisely so nobody can hand themselves approval power. An open signup endpoint that accepted `role: "admin"` would undercut that at a different point — anyone could grant themselves full user management instead. Restricting signup to the three workflow roles keeps that guarantee intact while still giving you self-service registration.

Passwords are bcrypt-hashed (cost factor 12) before storage; the JWT payload carries `role` so route-level checks never need a DB round trip.

## Seed data

`npm run db:seed` creates the 4 users from SPEC.md §7 — `admin@x.com`, `creator@x.com`, `brand@x.com`, `compliance@x.com`, one role each — all sharing the password in `SEED_USER_PASSWORD` (`.env.example` default: `Password123!`, dev/demo only). Safe to re-run; existing emails are skipped.

## Security middleware (baseline)

- **`helmet()`** — sets standard hardening headers (CSP, `X-Frame-Options`, HSTS, etc.).
- **`cors()`** — restricted to `CORS_ORIGIN` (comma-separated allowlist, not a wildcard) with `credentials: true`, to allow the cookie-based auth path.
- **`cookie-parser`** — parses the httpOnly `token` cookie set on login.
- A catch-all error handler in `app.ts` logs unexpected errors server-side and always returns a generic `500` — no stack traces or internals reach the client.

## Layout

```
src/
  app.ts          Express app: middleware, routes, 404 + error handlers
  server.ts       entry point
  config/env.ts   env loading/validation
  types/express.d.ts  augments Request with `user` (decoded JWT)
  db/
    schema.ts     Drizzle table definitions (mirrors SPEC.md §2.1)
    constants.ts  shared enum-shaped values (e.g. ROLES) — single source of truth
    client.ts     mysql2 pool + drizzle instance — import `db` from here
    seed.ts       seeds the 4 SPEC.md §7 users (npm run db:seed)
  routes/
    index.ts        mounts /auth, /users under /api
    auth.routes.ts   POST /login, POST /signup, POST /logout
    users.routes.ts  admin-only user management
  controllers/    auth.controller.ts, users.controller.ts — request/response only
  middleware/     authenticate.ts, requireRole.ts — Tier 1 RBAC
  services/       auth.service.ts — DB access + business logic for auth/users
  validators/     auth.validators.ts — request body validation
  utils/          password.ts (bcrypt), jwt.ts (sign/verify), asyncHandler.ts
drizzle/          generated SQL migrations (drizzle-kit generate)
drizzle.config.ts
nodemon.json      dev process supervisor config (execs tsx)
```

Workflow endpoints (campaigns/ads/submit/approve/reject, Tier 2 transition-table RBAC) aren't built yet — that's the next slice, per `SPEC.md §4`.

## Notes

- MySQL 8 defaults to the InnoDB engine, so `drizzle-kit`'s generated `CREATE TABLE` statements don't need an explicit `ENGINE=InnoDB` clause (drizzle-orm's mysql-core table builder has no engine option to set one anyway) — if your MySQL install has a different default engine, verify tables land as InnoDB after `db:push`/applying the migration.
- `npm audit` still flags a moderate vulnerability in `esbuild`, pulled in transitively by `drizzle-kit`'s dev-only tooling — it's not part of the runtime server and isn't exposed here, so it's left as-is rather than downgrading `drizzle-kit`.
- Verified end-to-end against a live MySQL instance: migration applied cleanly, `db:seed` created all 4 users, login issued a valid JWT + cookie, `requireRole("admin")` correctly allowed the admin token and 403'd the creator token on `/api/users`.
