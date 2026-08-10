# Campaign Review & Approval System — Server

Express + TypeScript + Drizzle ORM (mysql2) + MySQL 8 (InnoDB).

A content review workflow with **two review tracks**: creators author **ads** under a **campaign**; each ad gets a one-step marketing QC, and once every ad has cleared, the assembled campaign goes through a two-step brand → compliance sign-off. Rejection at any stage sends that item back to `DRAFT`, and a resubmission always re-enters at its track's first stage.

[`../SPEC.md`](../SPEC.md) is the design document — the state machine, data model, and API contract. This README covers setup, architecture, the workflow decisions, and the assumptions/tradeoffs behind them.

---

## Setup

```bash
npm install
cp .env.example .env    # then point DATABASE_URL at your MySQL 8 instance

npm run db:generate     # (re)generate SQL migrations from src/db/schema.ts into ./drizzle
npm run db:push         # apply schema to the dev database (interactive; needs a TTY)
npm run db:seed         # seed demo agency + 5 users (idempotent)
npm run dev             # start the API on PORT (default 4000)
```

`npm run dev` runs `nodemon` (config in `nodemon.json`), which execs `tsx src/server.ts` and restarts on changes under `src/`.

**If `db:push` can't run** (it prompts, so it needs an interactive terminal), apply the generated SQL in `drizzle/*.sql` directly against your database instead — the migration files are committed and are the same statements `push` would run.

Health check: `curl localhost:4000/api/health` → `{"status":"ok"}`.

### Seed data

`npm run db:seed` is idempotent and creates:

- **1 agency** — "Default Agency"
- **5 users**, one role each, all sharing `SEED_USER_PASSWORD` (`.env.example` default: `Password123!` — dev/demo only):

| Email | Role | Agency |
|---|---|---|
| `admin@x.com` | `admin` | — |
| `creator@x.com` | `creator` | — |
| `marketing@x.com` | `marketing_reviewer` | Default Agency |
| `brand@x.com` | `brand_reviewer` | Default Agency |
| `compliance@x.com` | `compliance_reviewer` | Default Agency |

Re-running skips existing users, but **backfills** `agency_id` onto reviewer accounts that were seeded before agencies existed.

---

## Architecture

A conventional four-layer split, with one addition — a pure domain layer holding the state machine:

```
routes/        Tier-1 RBAC (requireRole) + wiring. No logic.
controllers/   Parse & validate the request, shape the response. No DB, no rules.
domain/        The transition table. Pure — no DB, no Express, no clock.
services/      Transactions, DB access, business rules.
db/            Drizzle schema, constants, client, seed.
```

**Why `domain/transitions.ts` is separate.** All workflow authorization ("may this actor do this action, from this state, on this type?") lives in one pure function, `resolve(type, state, action, actor, contentAgencyId)`. It has no dependencies, so it can be reasoned about and unit-tested in isolation, and there is exactly one place to look when asking why a transition was allowed or refused. Everything else — routes, services — defers to it rather than re-implementing checks.

**Why `services/workflow.service.ts` exists.** Campaigns and ads run different *rules* but an identical *transaction*: lock the row, re-read the actor, validate, check the version, update status, append the audit row. That engine is written once and parameterized per type (`WorkflowConfig`) with what differs — the label used in errors, how the payload is fingerprinted, and any extra precondition (`beforeSubmit` for the campaign gate, `beforeReopen` for ads). `ads.service.ts` and `campaigns.service.ts` are thin wrappers over it.

**Error handling.** Services throw typed errors (`utils/errors.ts`) that carry the HTTP status the API contract assigns them (`NotFoundError` → 404, `ConflictError` → 409, …). One handler in `app.ts` maps them to responses. Controllers therefore contain no per-endpoint error translation, and any unrecognised error still returns a generic `500` with the detail logged server-side — no stack traces reach the client.

```
src/
  app.ts             Express app: middleware, routes, 404 + error handler
  server.ts          entry point
  config/            env.ts (env loading/validation), cookie.ts
  types/express.d.ts augments Request with `user` (decoded JWT)
  db/
    schema.ts        Drizzle table definitions (mirrors SPEC.md §2.1)
    constants.ts     shared enum-shaped values (ROLES, CONTENT_STATUSES, …)
    client.ts        mysql2 pool + drizzle instance — import `db` from here
    seed.ts          demo agency + 5 users (npm run db:seed)
  domain/
    transitions.ts   THE STATE MACHINE — both tracks, resolve(), pure
  routes/            index.ts mounts /auth /users /agencies /campaigns /ads /media
  controllers/       request/response only; helpers.ts holds parseId
  middleware/        authenticate.ts (JWT), requireRole.ts (Tier-1 RBAC)
  services/
    workflow.service.ts  the shared transactional engine (both types)
    ads.service.ts       ad track + media + reopen
    campaigns.service.ts campaign track + the all-ads-approved gate
    auth, agencies       users, login, agency management
  validators/        zod schemas, one file per domain
  utils/             errors.ts, fingerprint.ts, jwt.ts, password.ts, asyncHandler.ts
drizzle/             generated SQL migrations
```

---

## Workflow design

### Two tracks, one per content type

| Content | Review | Reviewer |
|---|---|---|
| **ad** (sub-content) | **one** step | `marketing_reviewer` |
| **campaign** (main content) | **two** steps | `brand_reviewer` → `compliance_reviewer` |

**Why split them.** Running the full two-stage review on every ad *and* again on the assembled campaign means brand and compliance each sign off the same work twice — a 5-ad campaign would cost 12 brand decisions and 12 compliance decisions. The second pass then becomes a rubber stamp, defeating the point of having it. Instead marketing QCs each ad, and brand + compliance review the finished package once. Every reviewer sees each thing exactly once.

**Ads — one step**

| From | Action | Role | To |
|---|---|---|---|
| `DRAFT` | `submit` | creator | `PENDING_MARKETING_REVIEW` |
| `PENDING_MARKETING_REVIEW` | `approve` | marketing_reviewer | `APPROVED` |
| `PENDING_MARKETING_REVIEW` | `reject` | marketing_reviewer | `DRAFT` |
| `APPROVED` | `reopen` | creator (owner) | `DRAFT` — *only while the campaign is `DRAFT`* |

**Campaigns — two steps**

| From | Action | Role | To |
|---|---|---|---|
| `DRAFT` | `submit` | creator | `PENDING_BRAND_REVIEW` — *gated on all ads approved* |
| `PENDING_BRAND_REVIEW` | `approve` | brand_reviewer | `PENDING_COMPLIANCE_REVIEW` |
| `PENDING_BRAND_REVIEW` | `reject` | brand_reviewer | `DRAFT` |
| `PENDING_COMPLIANCE_REVIEW` | `approve` | compliance_reviewer | `APPROVED` |
| `PENDING_COMPLIANCE_REVIEW` | `reject` | compliance_reviewer | `DRAFT` |
| `APPROVED` | — | — | *terminal* |

Any `(type, state, action, role)` combination **not** in these tables is refused — a brand reviewer approving an *ad* is `403`, as is marketing approving a *campaign*. The tables are the whole authorization model; there is no second permission engine on top.

### Key decisions

**1. Rejection has no state of its own.** A reject moves the item back to `DRAFT` and records the action *with a mandatory comment* in `approval_history`. The UI surfaces "why was this rejected?" by reading the most recent `reject` row. A distinct `REJECTED` state would carry identical transition semantics while behaving exactly like `DRAFT` — so it was left out.

**2. Resubmission always restarts at that track's first stage.** For a campaign that's `PENDING_BRAND_REVIEW` **even when compliance was the one who rejected it**. Rationale: the payload changed, so brand's earlier approval was of a *different* package and no longer means anything. Resuming mid-flow would let edits bypass stage 1 entirely.

**2a. The campaign gate.** A campaign can only be submitted with **at least one ad, all of them `APPROVED`** — otherwise `422`, with a message naming what's still pending (`Still pending: #7 (DRAFT), #8 (PENDING_MARKETING_REVIEW)`). Brand and compliance therefore always review a complete, QC'd package. Relatedly, ads may only be **added** while the campaign is `DRAFT`, so a submitted package is frozen and reviewers decide on exactly what they were shown.

**2b. Re-opening an ad.** Campaign reviewers see the whole package, so a brand/compliance rejection is often *about one of the ads* — but ads are `APPROVED` by then. Without a way back, the workflow would dead-end. `POST /ads/:id/reopen` returns an approved ad to `DRAFT`, **only while its parent campaign is `DRAFT`**.

This doesn't weaken "approved content is not editable": an ad being `APPROVED` means *cleared marketing QC*, not *final*. Nothing is final until the **campaign** is approved — and once it is, the `DRAFT`-parent precondition can never be satisfied again, so an approved campaign is terminal transitively, ads included.

The two paths this produces:

```
Reviewer objects to the CAMPAIGN COPY
  reject → campaign DRAFT (ads untouched, still APPROVED)
  edit title → submit → PENDING_BRAND → PENDING_COMPLIANCE
  ...marketing is never involved

Reviewer objects to AN AD
  reject → campaign DRAFT
  reopen ad → DRAFT        (campaign submit now blocked, 422)
  edit → submit → PENDING_MARKETING → marketing approves → APPROVED
  campaign submit → PENDING_BRAND → PENDING_COMPLIANCE
```

Reopen is per-ad and creator-initiated, so a rejection naming two of five ads reopens exactly those two — the other three keep their approval and cost marketing nothing. (Had a campaign rejection reset *all* its ads, every untouched ad would need re-review — reintroducing the duplicated-effort problem the split exists to solve.)

*Known limitation:* the rejection comment is free text, so the system doesn't structurally know which ads were objected to — the creator reads the comment and decides what to reopen. Making the reviewer pass explicit `adIds` would make this machine-checkable; noted under Future scope.

**3. Editing and versioning are separate mechanisms.** Editing mutates only the live row and does **not** write a version or bump `current_version` — a creator can iterate freely in `DRAFT`. A version is written **only on submit**. So "version 3" means *the third payload sent for review*, not the third keystroke. This makes the version history a record of review cycles, which is what a reviewer actually wants to diff.

**4. No-op resubmits are refused (422).** Each submit stores a SHA-256 `payload_hash`. If a resubmit's fingerprint matches the last version's, it is rejected with *"No changes since last submission"* — nothing is written and the item stays in `DRAFT`. This stops rejected work being bounced straight back at a reviewer unchanged.

There are **two fingerprints**, one per type:
- **ad** = `title + body + ordered media set`, each item as `type|url|storageKey`. Media contributes its *relative order* — `position` is the sort key but isn't itself hashed — so **swapping two items counts as a real change**, while renumbering positions without altering the order does not.
- **campaign** = `title + body + the (adId, adVersion) of every ad`. Including the ad set is load-bearing: after a campaign is rejected over one of its ads, the creator fixes that ad and resubmits — the campaign's own title and body never changed, so without the ad versions in the hash the guard would fire and the package could never move forward.

The guard is **skipped when the last recorded action was a `reopen`** — it exists to protect a reviewer who just rejected something, and a reopen involves no reviewer. Without that exemption, reopening an ad by mistake would strand it in `DRAFT` and permanently block its campaign's gate.

**5. Admin is deliberately not an approver.** Admin manages users and can read everything, but appears nowhere in either transition table. Letting one role clear multiple gates would make a staged workflow meaningless. Admin *can* create and edit campaigns and ads (it is a content-management role), but every `approve`/`reject` route refuses an admin token with `403`.

**6. Ad progress on a campaign is derived, never stored.** A campaign has its own real review status now, so the aggregate reports how far its **ads** have got — which is what gates submission:

```json
{ "totalAds": 3, "approvedAds": 2, "readyForReview": false, "progress": "2/3 ads approved" }
```

`readyForReview` is true exactly when `POST /campaigns/:id/submit` would pass its gate. Recomputed on every read, so it cannot drift from the ads themselves and needs no invalidation.

**7. Sub-content (the bonus).** Campaigns and ads share one `content` table, discriminated by `type` + a self-referential `parent_id` (campaign → `NULL`, ad → campaign id). One campaign has many ads. **Both are reviewable, separately** — that's the bonus requirement — but on different tracks, and the campaign's gate is how sub-content impacts its parent.

*Why one table rather than separate `campaigns`/`ads` tables:* both carry `status`, `current_version`, `created_by`, `agency_id`, ownership and timestamps, and both need `approval_history` + `content_versions`. Splitting them would make those audit/version foreign keys polymorphic — pointing at *either* table, which MySQL cannot constrain — forcing either duplicated tables or unenforceable `(entity_type, entity_id)` pairs. The price paid instead is that `type`/`parent_id` must be checked on access, and a campaign id passed to `/ads/:id` has to 404 explicitly.

---

## Two-tier RBAC

- **Tier 1 — route middleware (`requireRole`)**: "may this role hit this endpoint at all?" Coarse; returns `403`.
- **Tier 2 — the transition table**: "may this role perform this action *from this state*, on *this* content?" This is `domain/transitions.ts`.

Both are enforced server-side on every request. UI button-hiding is convenience only — assume a reviewer drives the API from Postman.

### Agency-scoped reviewer routing

**Not in the original brief — added as an extension.** The transition table on its own is global: *any* `brand_reviewer` could act on *any* campaign awaiting brand review. That is fine with one in-house reviewer per stage, but wrong once review is outsourced to multiple agencies — Agency A's reviewer must not approve Agency B's client's campaign.

- `agencies` — `{id, name}`, admin-managed
- `users.agency_id` — set only on the three reviewer roles (null for creator/admin)
- `content.agency_id` — chosen at campaign creation; **ads inherit it from their parent campaign**, so a reviewer's check is against the single row in front of them, no join to the parent

Enforcement lives in the same `resolve()` call as the role check: for any action carrying a review stage, the actor's agency must equal the content's, or `403`. A creator submitting or reopening their own draft is never agency-checked. One agency covers *all* stages for a campaign and its ads (a per-stage split would need a second FK — noted under Future scope).

### Identity is re-read from the DB, not trusted from the JWT

`authenticate` verifies the token and Tier 1 reads `role` from it — fine for coarse gating. But every **workflow action** re-reads the actor's current `role` and `agency_id` from the database inside the transaction. A JWT lives 7 days; if an admin moves a reviewer off an agency or changes their role, that has to take effect immediately, not whenever the token happens to expire. The token proves *who you are*; the database is the authority on *what you may do*.

### Ownership

`requireRole("creator")` only proves the caller is **a** creator — without more, any creator could edit any other creator's draft. Authoring actions (`PATCH`, submit, reopen, media attach/remove — on both campaigns and ads) additionally require being that row's own creator; admin passes as the management role. Reviewers never reach this check — they fail the `DRAFT`-only rule or the transition table first.

---

## API

Base `/api`. Everything except `/auth/login` and `/auth/signup` requires `Authorization: Bearer <jwt>` (or the httpOnly `token` cookie — `authenticate` accepts either).

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/auth/login` | — | Exchange credentials for a JWT (+ sets cookie) |
| `POST` | `/auth/signup` | — | Self-register as `creator` only |
| `POST` | `/auth/logout` | any auth | Clear the auth cookie |
| `GET` | `/agencies` | any auth | List agencies (populates the campaign agency picker) |
| `POST` | `/agencies` | admin | Create an agency |
| `GET` | `/users` | admin | List users |
| `POST` | `/users` | admin | Create a user (+ `agencyId` for reviewer roles) |
| `PATCH` | `/users/:id/role` | admin | Reassign role (clears `agencyId` if moved off a reviewer role) |
| `PATCH` | `/users/:id/agency` | admin | Assign a reviewer's agency |
| `POST` | `/campaigns` | creator, admin | Create a campaign (`name`, `agencyId`, optional `description`) |
| `GET` | `/campaigns` | any auth | List campaigns, each with its ad-progress aggregate |
| `GET` | `/campaigns/:id` | any auth | Campaign detail + its ads + aggregate |
| `PATCH` | `/campaigns/:id` | creator, admin | Edit name/description — **DRAFT only**, owner only |
| `POST` | `/campaigns/:id/ads` | creator, admin | Create an ad — **only while the campaign is `DRAFT`** |
| `POST` | `/campaigns/:id/submit` | creator, admin | `DRAFT → PENDING_BRAND_REVIEW` — **gated on all ads approved** |
| `POST` | `/campaigns/:id/approve` | brand *or* compliance, same agency | Advance a campaign stage |
| `POST` | `/campaigns/:id/reject` | brand *or* compliance, same agency | Back to `DRAFT` (**comment required**) |
| `GET` | `/campaigns/:id/history` | any auth | Campaign audit log |
| `GET` | `/campaigns/:id/versions` | any auth | Campaign version snapshots |
| `GET` | `/ads/:id` | any auth | Ad detail + its media |
| `PATCH` | `/ads/:id` | creator, admin | Edit title/body — **DRAFT only**, owner only |
| `POST` | `/ads/:id/submit` | creator, admin | `DRAFT → PENDING_MARKETING_REVIEW` + version snapshot |
| `POST` | `/ads/:id/reopen` | creator, admin | `APPROVED → DRAFT` — **only while the campaign is `DRAFT`** |
| `POST` | `/ads/:id/approve` | **marketing** only, same agency | Ad → `APPROVED` (single step) |
| `POST` | `/ads/:id/reject` | **marketing** only, same agency | Back to `DRAFT` (**comment required**) |
| `POST` | `/ads/:id/media` | creator, admin | Attach media — DRAFT only, owner only |
| `DELETE` | `/media/:id` | creator, admin | Remove media — DRAFT only, owner only |
| `GET` | `/ads/:id/history` | any auth | Ad audit log |
| `GET` | `/ads/:id/versions` | any auth | Ad version snapshots |
| `GET` | `/ads/:id/versions/:versionNo` | any auth | One version's frozen title/body + media |

All mutating workflow endpoints accept an optional `expectedVersion` for optimistic concurrency.

### Status codes

| Situation | Code |
|---|---|
| Success | `200` (`201` on create, `204` on media delete) |
| Malformed body, missing field, reject without comment, non-numeric `:id`, unknown `agencyId` | `400` |
| Missing/invalid token | `401` |
| Wrong role for this action/stage; reviewer from the wrong agency; non-owner editing | `403` |
| Unknown ad/campaign/media/version | `404` |
| Stale `expectedVersion` / concurrent update | `409` |
| Action invalid for current state (edit outside `DRAFT`, skip a stage, act on `APPROVED`) | `422` |
| No-op resubmit (payload hash unchanged) | `422` |
| Campaign submitted before all its ads are approved, or with no ads | `422` |
| Ad added to, or reopened under, a campaign that isn't `DRAFT` | `422` |

**On 422 vs 403 ordering:** the state check runs *before* the role check, so an action nobody could perform from that state returns `422` regardless of who asked. This avoids leaking "which role would have worked" to a caller who was never going to be allowed to act.

---

## Concurrency

Every workflow action runs in a single transaction:

1. `SELECT ... FOR UPDATE` the content row (row lock held to commit)
2. Validate `(state, action, actor)` against the transition table
3. Validate `expectedVersion` if supplied
4. `UPDATE content SET status, current_version = current_version + 1`
5. `INSERT` the `approval_history` row (and on submit, the version snapshot + frozen media)
6. Commit

The status change and its audit record commit atomically or not at all — which is the main reason for choosing a relational store here. The row lock plus `expectedVersion` together block double-clicks and two reviewers racing the same ad: the second waits on the lock, then finds the version moved and gets `409`.

---

## Assumptions & tradeoffs

**Assumptions**

- **One role per user.** Keeps separation of duties real. A user holding two reviewer roles would reopen "approve your own item twice."
- **One agency covers all stages** for a campaign and its ads. A per-stage split is possible but was not needed.
- **Both campaigns and ads are reviewable**, on different tracks. A campaign is not merely a container.
- **A campaign needs at least one ad** to be submitted — an empty package has nothing for brand/compliance to review.
- **Media belongs to ads only** — never attached to a campaign row, so a campaign's fingerprint has no media component.
- **`expectedVersion` is optional.** Sending it opts into optimistic-concurrency protection; omitting it means last-write-wins (still serialized by the row lock). A stricter build would require it on every mutating call.
- **Media is URL-only.** No upload handling; `storage_key`/`status` columns exist as an S3 seam but are unused (`NULL`/`ready`).

**Tradeoffs**

| Decision | Cost | Why anyway |
|---|---|---|
| Two review tracks instead of one | A second reviewer role, a fifth status, and a type parameter threaded through `resolve()` | Each reviewer sees each piece of work once. A single track would have brand and compliance approving every ad *and* the campaign — the second pass becomes a rubber stamp. |
| Campaign gate (all ads approved) | A creator can't start campaign review while any ad is outstanding | Brand and compliance always review a finished package. Without it they'd review a moving target. |
| `reopen` as a first-class action | `APPROVED` is no longer literally terminal for ads, and needs a parent-state precondition to stay safe | Without it there is no way to fix an ad that a campaign reviewer objects to — the workflow dead-ends. |
| Creator-initiated reopen (not reviewer-specified `adIds`) | The system can't verify the *right* ads were reopened; the comment is prose | Simplest thing that works, and keeps the reject payload small. Listed under Future scope. |
| Ads in the campaign fingerprint | Campaign payload hash depends on child rows, so a submit reads its ads | Without it, fixing an ad and resubmitting the campaign would trip the no-op guard and strand the package permanently. |
| Derived ad-progress aggregate | Recomputed on every read (one extra query, grouped in memory to avoid N+1) | Cannot drift from the ads; no invalidation logic. Denormalizing onto the campaign row is the alternative if read volume demands it. |
| Re-reading actor role/agency from DB per action | One extra query inside the transaction | Revocation takes effect immediately instead of at token expiry. Correctness beats a saved round trip on a low-frequency action. |
| Single `content` table for campaigns + ads | `parent_id`/`type` checked on every access; a campaign id passed to `/ads/:id` has to 404 explicitly | Splitting them makes `approval_history`/`content_versions` foreign keys polymorphic, which MySQL can't constrain — forcing duplicated tables or unenforceable `(entity_type, entity_id)` pairs. |
| Storing `payload_hash` per version | 64 bytes per submit | No-op detection is a single comparison; no re-reading or re-normalizing the previous version. |
| Hard-refusing no-op resubmits | A creator who genuinely wants to re-trigger review must change something | Protects reviewer attention, the scarce resource here. (Exempted right after a `reopen`, so an accidental reopen isn't a trap.) |

---

## Verification

Both tracks were exercised end-to-end against a live MySQL instance — **32 assertions, all passing**, plus a separate compound-rejection walkthrough:

- **Ad track (1 step)** — submit → marketing approve → `APPROVED`
- **Campaign track (2 steps)** — submit → brand approve → compliance approve → `APPROVED`
- **Tracks don't cross** — brand approving an *ad* → `403`; marketing approving a *campaign* → `403`
- **The gate** — campaign submit with unapproved ads → `422`, message names what's pending; adding an ad to a submitted campaign → `422`
- **Rejection over campaign copy** — ads stay `APPROVED`, edit → resubmit goes straight to brand, marketing never involved
- **Rejection over one ad** — reopen → fix → marketing re-approves → campaign resubmits (the campaign fingerprint saw the ad change)
- **Rejection over the title + 2 of 3 ads** — both reopened independently, the untouched ad never re-reviewed, gate message narrows from `#7, #8` to `#8` as each is fixed
- **Resubmission restarts at stage 1** — `PENDING_BRAND_REVIEW` even when compliance rejected
- **`APPROVED` campaign is terminal, transitively** — editing it → `422`; reopening its ads → `422`
- **Reopen-by-mistake isn't a dead end** — resubmit unchanged after a reopen is allowed
- **No-op resubmit after a rejection** → `422`; succeeds after a real edit
- **Wrong agency** — a marketing reviewer from another agency → `403`
- **Admin cannot approve** → `403`
- **Stale `expectedVersion`** → `409`; **reject without comment** → `400`
- **Audit trail** — 8 campaign rows and 5 ad rows (including a `reopen`) across two full reject/fix cycles
- **404/400/401** — unknown ad, non-numeric id, campaign id via `/ads/:id`, missing token

> **No automated test suite is committed.** No test framework is installed, so the above was verified with a scripted HTTP run rather than checked-in tests. `domain/transitions.ts` and `utils/fingerprint.ts` were written pure and dependency-free specifically so they can be unit-tested directly — that is the first thing to add. This is a known gap, not an oversight.

---

## Future scope

| Feature | Seam already in place | What adoption adds |
|---|---|---|
| **Automated tests** | `transitions.ts` / `fingerprint.ts` are pure and dependency-free | Vitest + unit tests on the transition table and fingerprint; supertest for the HTTP contract. |
| **S3 presigned uploads** | `media.storage_key` + `media.status` columns; one `attachMedia` write path | `POST /media/presign` + `POST /media/confirm` and a storage adapter. **No schema change** — everything reads `media.url`. |
| **Invite-token reviewer signup** | `SIGNUP_ROLES` restricted to `creator`; `POST /users` already takes `{role, agencyId}` | Admin issues a single-use token scoped to `{agencyId, role}`; signup redeems it so the token, not the caller, determines role and agency. Reopens self-service signup without weakening verification. |
| **Structured rejection targets** | `reject` already takes a body; `reopen` is already a first-class action | Accept `adIds: [7, 8]` on a campaign rejection and reopen exactly those ads in the same transaction — making "which ads were objected to" machine-checkable instead of prose in a comment. |
| **More review stages** | `TRANSITIONS` is a flat array keyed by `(type, state, action, role)` | Extra stages are extra rows — e.g. a legal step after compliance — with no engine change. |
| **Parallel / conditional approvals** | Single `resolve(type, state, action, actor, agency)` entry point | Routing rules (by budget, N-of-M reviewers) slot into that one function. |
| **Notifications** | One audit-log write per transition | An event hook attaches there (email/Socket.IO) without touching transition logic. |
| **Per-stage agency split** | `content.agency_id` is one column | Add `compliance_agency_id` and extend the agency comparison in `resolve()`. |
| **Admin audited override** | `approval_history.action` enum | Add an explicit `admin_override` action **with a mandatory reason** — never a silent normal approval, so the audit log keeps telling the truth. |
| **Denormalized campaign status** | `aggregateStatus()` is a single pure function | Store it on the campaign row, updated in the same transaction as each ad transition. |
| **Filtering by status** | `idx_content_status` already exists | Query params on the list endpoints. |

---

## Security baseline

- **`helmet()`** — standard hardening headers (CSP, `X-Frame-Options`, HSTS, …)
- **`cors()`** — restricted to a `CORS_ORIGIN` allowlist (not a wildcard), `credentials: true` for the cookie path
- **`cookie-parser`** — parses the httpOnly `token` cookie
- **bcrypt** (cost 12) for password hashing
- **Error handler** returns typed domain errors with safe messages; anything unexpected is logged server-side and returned as a generic `500`

---

## Notes

- MySQL 8 defaults to InnoDB, so drizzle-kit's generated `CREATE TABLE` statements carry no explicit `ENGINE=InnoDB` (drizzle-orm's mysql-core builder has no engine option). InnoDB is load-bearing here — transactions, `SELECT ... FOR UPDATE`, and foreign keys — so verify your tables land as InnoDB if your install defaults differently.
- `npm audit` flags a moderate advisory in `esbuild`, pulled in transitively by drizzle-kit's dev-only tooling. It isn't part of the runtime server, so it's left rather than downgrading drizzle-kit.
- Response types (`Campaign`, `Agency`, `PublicUser`, `Ad`) are derived from the Drizzle schema via `InferSelectModel` rather than hand-written, so a column change propagates instead of silently drifting.

## Use of AI tools

This project was built with **Claude (Claude Code)** as a pair-programming assistant — schema design, the transition-table implementation, endpoint scaffolding, and documentation drafting. All design decisions recorded above (two-tier RBAC, derived campaign status, the no-op fingerprint guard, agency-scoped routing, DB-over-JWT identity) were reviewed and directed rather than accepted verbatim, and the workflow was verified end-to-end against a live database.
