# Lifecycle — Campaign Review & Approval System

A full-stack content review and approval workflow. Creators package **campaigns** made of one or more **ads**; each ad clears a marketing QC pass on its own, and once every ad in a campaign is approved, the assembled campaign goes through a two-stage **brand → compliance** sign-off. Rejection at any stage sends the item back to draft, and a resubmission always restarts review from the first stage of its track — never resumes mid-flow.

Stack: **Express + TypeScript + Drizzle ORM + MySQL 8** (server), **React 19 + TypeScript + React Query + React Router + Tailwind v4** (client).

This document is self-contained — setup, architecture, workflow design, data model, API, assumptions, tradeoffs, and everything else needed to understand and run the project lives here.

---

## Table of contents

1. [Quick start](#quick-start)
2. [Project structure](#project-structure)
3. [Core concept: two content types, two review tracks](#core-concept-two-content-types-two-review-tracks)
4. [Roles](#roles)
5. [Data model](#data-model)
6. [Workflow design](#workflow-design)
7. [Reviewer comment visibility](#reviewer-comment-visibility)
8. [RBAC — two tiers](#rbac--two-tiers)
9. [API reference](#api-reference)
10. [Concurrency & versioning](#concurrency--versioning)
11. [Backend architecture](#backend-architecture)
12. [Frontend architecture](#frontend-architecture)
13. [Frontend route map & how to try it](#frontend-route-map--how-to-try-it)
14. [Assumptions](#assumptions)
15. [Tradeoffs](#tradeoffs)
16. [Edge cases found and fixed during development](#edge-cases-found-and-fixed-during-development)
17. [Verification](#verification)
18. [Known limitations](#known-limitations)
19. [Future scope](#future-scope)
20. [Security baseline](#security-baseline)
21. [Use of AI tools](#use-of-ai-tools)

---

## Quick start

### Prerequisites

- Node 20+
- A MySQL 8 instance (InnoDB — load-bearing here, see [Notes](#known-limitations))

### Server

```bash
cd server
npm install
cp .env.example .env      # then point DATABASE_URL at your MySQL instance

npm run db:generate       # (re)generate SQL migrations from src/db/schema.ts → ./drizzle
npm run db:push           # apply schema to the dev database (interactive; needs a TTY)
npm run db:seed           # seed 1 agency + 5 demo users (idempotent)
npm run dev                # start the API on PORT (default 4000)
```

If `db:push` can't run in your environment (it prompts, so it needs an interactive terminal), apply the generated SQL in `drizzle/*.sql` directly — those files are committed and are exactly what `push` would run.

Health check: `curl localhost:4000/api/health` → `{"status":"ok"}`.

**Env vars** (`server/.env.example`):

| Var | Purpose |
|---|---|
| `DATABASE_URL` | `mysql://user:password@host:port/database` |
| `JWT_SECRET` | signing secret for auth tokens |
| `JWT_EXPIRES_IN` | default `7d` |
| `CORS_ORIGIN` | comma-separated allowed frontend origins |
| `SEED_USER_PASSWORD` | shared password for the 5 seeded demo accounts (default `Password123!`, dev only) |

### Client

```bash
cd client
npm install
npm run dev                # Vite dev server, default http://localhost:5173
```

No client env vars are required for local dev — the API base URL defaults to same-origin `/api` via Vite's dev proxy assumptions; point it at your server if you deploy the two separately.

### Deploying

**Server → Railway** (or any container/Node host):
- The start command must be non-interactive. `npm start` runs `drizzle-kit migrate && node dist/server.js` — `migrate` applies the committed SQL files in `drizzle/*.sql` and is safe to rerun on every boot (it tracks what's already applied and skips it). **Never point a deploy's start command at `npm run db:push`** — `push` prompts for confirmation on ambiguous schema changes and needs a TTY; with none available it hangs forever, which reads to the platform as an unresponsive process and triggers an endless crash/restart loop.
- Set `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN` as env vars on the service (see the table above). `CORS_ORIGIN` only matters if a frontend calls this API directly, cross-origin — if you proxy through Vercel rewrites (below), it's never exercised.
- `drizzle-kit` is a `dependency`, not a `devDependency` — deliberate, since some platforms omit devDependencies on a production install, and it's needed at runtime now for the migrate-on-boot step.

**Client → Vercel:**
The client calls `fetch('/api/...')` — same-origin, relying on Vite's dev proxy locally. Vercel has no equivalent, so add a `vercel.json` in `client/` that proxies `/api/*` to the deployed server at Vercel's edge, keeping the browser's view same-origin — no CORS changes needed, and no cookie `SameSite` changes needed (the auth cookie is `SameSite=Lax`, which only survives same-origin requests):

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://<your-railway-app>.up.railway.app/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

The second rule is required independent of the API proxy — the app uses `BrowserRouter`, so a hard refresh on any client-side route needs an explicit SPA fallback to `index.html`.

### Try it end-to-end

1. Open the client, log in as **Creator** (`creator@x.com` / seeded password, or use the one-click demo login button).
2. Create a campaign, add one or more ads, attach media (image/video URL) to each.
3. Submit each ad for marketing review.
4. Log in as **Marketing** (`marketing@x.com`) → approve each ad.
5. Back as Creator: once every ad shows Approved, "Submit campaign" unlocks — you'll be asked for a note on what you built (required on every campaign submit).
6. Log in as **Brand** (`brand@x.com`) → approve (or reject with a required reason).
7. Log in as **Compliance** (`compliance@x.com`) → approve → the campaign is now `APPROVED` and terminal.
8. Try a rejection: as Brand or Compliance, reject with a note. Back as Creator, the campaign is `DRAFT` again with a "Rejected by Brand/Compliance" indicator and the reviewer's note visible. Fix what's needed (edit the campaign directly, and/or reopen + fix + resubmit individual ads through marketing again), then resubmit — it restarts at **brand review**, regardless of which stage rejected it.

All 5 demo accounts are reachable from the login page's role picker without typing credentials.

---

## Project structure

```
.
├── server/            Express + TypeScript API
│   ├── src/
│   │   ├── routes/        Tier-1 RBAC (requireRole) + wiring, no logic
│   │   ├── controllers/   parse & validate the request, shape the response
│   │   ├── domain/        the transition table — pure, no DB, no Express
│   │   ├── services/      transactions, DB access, business rules
│   │   ├── validators/    zod schemas, one file per domain
│   │   ├── middleware/    authenticate.ts (JWT), requireRole.ts
│   │   ├── db/             Drizzle schema, constants, client, seed
│   │   └── utils/          errors, fingerprint, jwt, password
│   └── drizzle/            generated SQL migrations
└── client/             React + TypeScript SPA
    └── src/
        ├── pages/          one file per route/screen
        ├── components/     shared UI (Navbar, StatusBadge, PageLoading, …)
        ├── api/             typed fetch wrappers, one file per resource
        ├── auth/            AuthContext, RequireAuth route guard
        ├── types/           API response shapes
        └── lib/             small client-only helpers (role stories, debounce)
```

---

## Core concept: two content types, two review tracks

| Content | What it is | Review | Reviewer |
|---|---|---|---|
| **Campaign** | The main content — a named package with a title/description, routed to one agency | **two** steps | `brand_reviewer` → `compliance_reviewer` |
| **Ad** (sub-content) | A piece of creative — title, body, image/video URLs — that belongs to exactly one campaign | **one** step | `marketing_reviewer` |

This is the sub-content requirement from the spec, and it's load-bearing, not decorative: a campaign can only be submitted for brand review once **every one of its ads is individually approved**. Brand and compliance therefore always review a finished, QC'd package — not a work in progress.

**Why split the review into two tracks instead of running brand+compliance over every ad too:** with N ads, running the full two-stage review on each ad *and* again on the assembled campaign means brand and compliance each sign off the same work twice — a 5-ad campaign would cost 12 brand decisions and 12 compliance decisions, and the second pass becomes a rubber stamp. Instead, marketing QCs each ad once; brand and compliance review the finished package once. Every reviewer sees every piece of work exactly once.

---

## Roles

| Role | Can do |
|---|---|
| `admin` | Create/manage users, assign agencies, create agencies. Can also author content (create/edit campaigns & ads) as a management convenience. **Cannot** approve or reject anything, at any stage — deliberately absent from every transition rule, so no single role can clear more than one gate. |
| `creator` | Create campaigns and ads, attach media, submit for review, reopen an approved ad (while its campaign is still draft), edit rejected content and resubmit. Scoped to their own content only. |
| `marketing_reviewer` | Approve/reject individual ads. Agency-scoped — only sees/acts on ads whose campaign is routed to their agency. |
| `brand_reviewer` | Approve/reject campaigns at stage 1 (`PENDING_BRAND_REVIEW`). Agency-scoped. |
| `compliance_reviewer` | Approve/reject campaigns at stage 2 (`PENDING_COMPLIANCE_REVIEW`) — the final gate. Agency-scoped. |

One role per user. A user holding two reviewer roles would let them approve their own earlier decision — that would defeat the separation of duties the whole workflow exists to enforce.

Demo accounts (all share `SEED_USER_PASSWORD`, default `Password123!`):

| Email | Role | Agency |
|---|---|---|
| `admin@x.com` | admin | — |
| `creator@x.com` | creator | — |
| `marketing@x.com` | marketing_reviewer | Default Agency |
| `brand@x.com` | brand_reviewer | Default Agency |
| `compliance@x.com` | compliance_reviewer | Default Agency |

---

## Data model

```mermaid
erDiagram
    USERS ||--o{ CONTENT : creates
    USERS ||--o{ APPROVAL_HISTORY : acts
    AGENCIES ||--o{ USERS : "employs (reviewers only)"
    AGENCIES ||--o{ CONTENT : routes
    CONTENT ||--o{ CONTENT : "parent_id (campaign -> ad)"
    CONTENT ||--o{ MEDIA : has
    CONTENT ||--o{ APPROVAL_HISTORY : logs
    CONTENT ||--o{ CONTENT_VERSIONS : snapshots
    CONTENT_VERSIONS ||--o{ CONTENT_VERSION_MEDIA : "freezes media"

    AGENCIES {
        int id PK
        varchar name
    }
    USERS {
        int id PK
        varchar name
        varchar email
        varchar password_hash
        enum role
        int agency_id FK
    }
    CONTENT {
        int id PK
        enum type "campaign | ad"
        int parent_id FK "null for campaigns"
        varchar title
        text body
        enum status
        int current_version
        int created_by FK
        int agency_id FK
        timestamp updated_at
    }
    MEDIA {
        int id PK
        int content_id FK
        enum media_type "image | video"
        varchar url
        varchar storage_key "S3 seam, unused"
        enum status
        int position
    }
    APPROVAL_HISTORY {
        int id PK
        int content_id FK
        int actor_id FK
        enum action "submit | approve | reject | reopen"
        varchar from_state
        varchar to_state
        varchar stage "marketing | brand | compliance | null"
        text comment
        timestamp created_at
    }
    CONTENT_VERSIONS {
        int id PK
        int content_id FK
        int version_no
        varchar title
        text body
        char payload_hash "sha-256, no-op guard"
        timestamp created_at
    }
    CONTENT_VERSION_MEDIA {
        int id PK
        int version_id FK
        enum media_type
        varchar url
        varchar storage_key
        int position
    }
```

**Why one `content` table for both campaigns and ads**, discriminated by `type` + a self-referential `parent_id` (campaign → `NULL`, ad → its campaign's id), instead of separate `campaigns`/`ads` tables: both carry `status`, `current_version`, `created_by`, `agency_id`, ownership, and timestamps, and both need `approval_history` + `content_versions`. Splitting them would make those audit/version foreign keys polymorphic — pointing at *either* table, which MySQL can't constrain — forcing either duplicated tables or unenforceable `(entity_type, entity_id)` pairs. The price paid instead: `type`/`parent_id` must be checked on every access, and a campaign id passed to an ad-only endpoint has to 404 explicitly (and vice versa).

- **`approval_history`** is the append-only audit log — one row per transition (`submit`/`approve`/`reject`/`reopen`), who did it, what state it moved between, which review stage (if any), and the comment. This is also how the UI answers "why was this rejected" and "what did the reviewer say" without a separate audit feature — it's just the latest row.
- **`content_versions`** is written only on `submit`, never on a plain edit — a version is "the Nth payload actually sent for review," not "the Nth keystroke." Each version stores a SHA-256 `payload_hash` of the submitted content (title + body + media for ads; title + body + every child ad's id+version for campaigns), which powers the no-op-resubmit guard (see [Concurrency & versioning](#concurrency--versioning)).
- **`media`** belongs to ads only, never to a campaign row directly — a campaign's payload has no media component of its own.

---

## Workflow design

### Ads — one step

| From | Action | Role | To |
|---|---|---|---|
| `DRAFT` | `submit` | creator | `PENDING_MARKETING_REVIEW` |
| `PENDING_MARKETING_REVIEW` | `approve` | marketing_reviewer | `APPROVED` |
| `PENDING_MARKETING_REVIEW` | `reject` (comment required) | marketing_reviewer | `DRAFT` |
| `APPROVED` | `reopen` | creator (owner) | `DRAFT` — **only while the parent campaign is still `DRAFT`** |

### Campaigns — two steps

| From | Action | Role | To |
|---|---|---|---|
| `DRAFT` | `submit` (comment required) | creator | `PENDING_BRAND_REVIEW` — **gated on every ad being `APPROVED`** |
| `PENDING_BRAND_REVIEW` | `approve` | brand_reviewer | `PENDING_COMPLIANCE_REVIEW` |
| `PENDING_BRAND_REVIEW` | `reject` (comment required) | brand_reviewer | `DRAFT` |
| `PENDING_COMPLIANCE_REVIEW` | `approve` | compliance_reviewer | `APPROVED` (terminal) |
| `PENDING_COMPLIANCE_REVIEW` | `reject` (comment required) | compliance_reviewer | `DRAFT` |

Any `(type, state, action, role)` combination **not** in these two tables is refused — a brand reviewer approving an *ad* is `403`; marketing approving a *campaign* is `403`. These tables, encoded as a flat array in `domain/transitions.ts`, are the entire authorization model — there is no second permission engine layered on top, and admin appears in neither table (see [Roles](#roles)).

### Key decisions

**1. Rejection has no state of its own.** A reject moves the item straight back to `DRAFT` and records the action, with a mandatory comment, in `approval_history`. The UI answers "why was this rejected" by reading the most recent `reject` row. A distinct `REJECTED` status would carry identical transition semantics to `DRAFT` while adding a state — so it was left out.

**2. Resubmission always restarts at that track's first stage — this is the assignment's core requirement, and it's handled precisely.** A campaign resubmit always goes to `PENDING_BRAND_REVIEW`, **even when compliance was the one who rejected it**. Rationale: the payload changed (or the creator wouldn't be resubmitting), so brand's earlier approval was of a *different* package and no longer means anything. Resuming mid-flow at compliance would let an edit bypass stage 1 entirely.

**2a. The campaign gate.** A campaign can only be submitted with **at least one ad, all of them `APPROVED`** — otherwise `422`, with a message naming what's still pending (e.g. `Still pending: #7 (DRAFT), #8 (PENDING_MARKETING_REVIEW)`). Ads may only be **added** while the campaign is `DRAFT`, so a submitted package is frozen — reviewers always decide on exactly what they were shown.

**2b. Reopening an ad.** Campaign reviewers see the whole package, so a brand/compliance rejection is often *about one specific ad* — but by then that ad is already `APPROVED`. Without a way back in, the workflow would dead-end. `POST /ads/:id/reopen` returns an approved ad to `DRAFT`, but **only while its parent campaign is still `DRAFT`**. This doesn't weaken "approved content isn't editable": an ad being `APPROVED` means it cleared marketing QC, not that it's final — nothing is final until the *campaign* is approved, and once that happens the `DRAFT`-parent precondition can never be satisfied again, so an approved campaign is terminal transitively, its ads included.

Two resulting paths:

```
Reviewer objects to the CAMPAIGN'S OWN copy
  reject → campaign DRAFT (ads untouched, still APPROVED)
  edit campaign title/body → submit → PENDING_BRAND → PENDING_COMPLIANCE
  ...marketing is never involved

Reviewer objects to ONE AD
  reject → campaign DRAFT
  reopen that ad → DRAFT           (campaign submit now blocked, 422)
  edit ad → submit → PENDING_MARKETING → marketing re-approves → APPROVED
  campaign submit → PENDING_BRAND → PENDING_COMPLIANCE
```

Reopening is per-ad and creator-initiated, so a rejection naming two of five ads reopens exactly those two — the other three keep their approval and cost marketing nothing extra. (Had a campaign rejection reset *all* its ads, every untouched ad would need re-review, reintroducing the duplicated-effort problem the two-track split exists to solve in the first place.)

*Known limitation:* the rejection comment is free text, so the system doesn't structurally know which ads were objected to — the creator reads the comment and decides what to reopen. See [Future scope](#future-scope).

**2c. Removing an ad.** Sometimes the fix for a rejected ad isn't editing it — it's dropping it from the package entirely. `DELETE /ads/:id` permanently removes an ad, gated the same way editing is: only while the ad itself is `DRAFT`. That single check is sufficient — it needs no separate campaign-status check, because an ad can only ever *reach* `DRAFT` through creation, a marketing reject, or a reopen, and reopen already refuses unless the parent campaign is `DRAFT`. So "ad is DRAFT" already implies "campaign is DRAFT" in every reachable state. Removal is a hard delete — the ad's own media, approval history, and version snapshots go with it (child rows are deleted in dependency order inside the same transaction; there's no `ON DELETE CASCADE` on those foreign keys, deliberately, so an accidental delete elsewhere in the codebase can't silently take an audit trail with it). This is a deliberate scope call, not an oversight: it's the creator discarding their own not-yet-committed-to-the-package work, not editing a record after the fact.

**3. Editing and versioning are separate mechanisms.** A plain edit (`PATCH`) mutates only the live row and does **not** write a version or bump `current_version` — a creator can iterate freely while in `DRAFT`. A version is written **only on submit**. So "version 3" means "the third payload actually sent for review," not "the third keystroke" — which is what makes the version history useful as a record of review cycles rather than noise.

**4. No-op resubmits are refused (422).** Each submit stores a SHA-256 `payload_hash`. If a resubmit's fingerprint matches the last version's, it's rejected with *"No changes since last submission"* — nothing is written, the item stays in `DRAFT`. This stops rejected work being bounced straight back at a reviewer unchanged. The guard is skipped when the last recorded action was a `reopen` (a creator's own action, no reviewer involved) — otherwise reopening an ad by mistake would strand it in `DRAFT` forever and permanently block its campaign's gate.

**5. Admin is deliberately not an approver.** Admin manages users/agencies and can read everything, but is absent from both transition tables — every `approve`/`reject` route refuses an admin token with `403`. Letting one role clear multiple gates would make a staged workflow meaningless.

**6. Ad progress on a campaign is derived, never stored**, so it can never drift from the ads themselves:

```json
{ "totalAds": 3, "approvedAds": 2, "pendingMarketingAds": 1, "readyForReview": false, "progress": "2/3 ads approved" }
```

`pendingMarketingAds` specifically distinguishes "an ad is actively awaiting marketing's decision" from "not every ad is approved yet" — an ad the creator just added but hasn't submitted is still only `DRAFT`, and shouldn't make the campaign's list-view bucket itself under "Marketing review" before marketing has anything to actually look at.

---

## Reviewer comment visibility

A deliberate, non-obvious rule: **a reviewer's approve/reject comment reaches the creator only — never a different review stage.** Marketing's reasoning on an ad doesn't leak to brand; brand's rejection note doesn't leak to compliance, and vice versa. A `brand_reviewer` opening a campaign that compliance rejected sees the fact that it was rejected (and by which stage), but not the substance of compliance's note — that's for the creator to read and act on, not for other reviewers to see.

A **creator's own note is the opposite** — always visible to whichever reviewer looks at the content next, because that's the entire point of writing it. Every campaign submission (first time or a resubmit) requires the creator to say what they built or changed; that note is what the next reviewer in line actually reads.

The rule is enforced with a single server-side helper (`workflow.redactForRole`) applied wherever the latest approval-history comment is surfaced: if the most recent action was a reviewer decision (`approve`/`reject`) and the requesting viewer isn't the content's creator or an admin, the comment is nulled out before the response leaves the server — never filtered client-side, so there's no code path where the raw comment is even sent to a browser that shouldn't see it.

---

## RBAC — two tiers

- **Tier 1 — route middleware (`requireRole`)**: "may this role hit this endpoint at all?" Coarse, returns `403`.
- **Tier 2 — the transition table (`domain/transitions.ts`)**: "may this role perform this specific action, from this specific state, on this specific content?" Fine-grained.

Both are enforced server-side on every request — UI button-hiding is convenience only; assume a reviewer could drive the API directly.

**Agency-scoped reviewer routing** (not in the base assignment — added as a realistic extension): the transition table alone is global, so any `brand_reviewer` could act on any campaign. That's fine with one in-house reviewer per stage, wrong once review is outsourced to multiple agencies. `agencies.id` is admin-managed; `users.agency_id` is set only on the three reviewer roles; `content.agency_id` is chosen at campaign creation and **ads inherit it from their parent campaign**, so a reviewer's check is against the one row in front of them, no join needed. Enforcement lives in the same `resolve()` call as the role check — for any action carrying a review stage, the actor's agency must equal the content's agency or `403`. A creator submitting/reopening their own draft is never agency-checked.

**Identity is re-read from the database, not trusted from the JWT.** `authenticate` verifies the token and Tier 1 reads `role` from it — fine for coarse gating. But every workflow *action* re-reads the actor's current `role` and `agency_id` from the database inside the transaction. A JWT lives 7 days; if an admin moves a reviewer off an agency or changes their role, that has to take effect immediately, not whenever the token happens to expire.

**Ownership.** `requireRole("creator")` only proves the caller is *a* creator — without more, any creator could edit or add ads to any other creator's draft. Authoring actions (edit, submit, reopen, media attach/remove, and **creating an ad under a campaign**) additionally require being that row's own creator; admin passes as the management role. Reviewers never reach this check — they fail the `DRAFT`-only rule or the transition table first.

**Read scoping.** Listing/reading campaigns and ads is also scoped, not just writes: a creator sees only their own content; a reviewer sees only their agency's; admin sees everything (`workflow.assertCanRead`). Without this, any authenticated user could fetch any campaign or ad by guessing its numeric id, and a reviewer's browser would receive other agencies' data over the wire before any UI-level filtering happened.

---

## API reference

Base `/api`. Everything except `/auth/login` and `/auth/signup` requires `Authorization: Bearer <jwt>` or the httpOnly `token` cookie (`authenticate` accepts either).

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/auth/login` | — | Exchange credentials for a JWT (+ sets cookie) |
| `POST` | `/auth/signup` | — | Self-register as `creator` only |
| `POST` | `/auth/logout` | any auth | Clear the auth cookie |
| `GET` | `/auth/me` | any auth | Session recovery for cookie-based clients |
| `GET` | `/agencies` | any auth | List agencies (populates the campaign agency picker) |
| `POST` | `/agencies` | admin | Create an agency |
| `GET` | `/users` | admin | List users |
| `POST` | `/users` | admin | Create a user (+ `agencyId` for reviewer roles) |
| `PATCH` | `/users/:id/role` | admin | Reassign role (clears `agencyId` if moved off a reviewer role) |
| `PATCH` | `/users/:id/agency` | admin | Assign a reviewer's agency |
| `POST` | `/campaigns` | creator, admin | Create a campaign (`name`, `agencyId`, optional `description`) |
| `GET` | `/campaigns` | any auth (scoped) | List campaigns, each with its ad-progress aggregate + last decision |
| `GET` | `/campaigns/:id` | any auth (scoped) | Campaign detail + every ad (with its full media) + aggregate |
| `PATCH` | `/campaigns/:id` | creator, admin | Edit name/description — DRAFT only, owner only |
| `POST` | `/campaigns/:id/ads` | creator, admin | Add an ad — only while the campaign is DRAFT, campaign owner only |
| `POST` | `/campaigns/:id/submit` | creator, admin | `DRAFT → PENDING_BRAND_REVIEW` — gated on all ads approved; **`comment` required** |
| `POST` | `/campaigns/:id/approve` | brand or compliance, same agency | Advance a campaign stage |
| `POST` | `/campaigns/:id/reject` | brand or compliance, same agency | Back to `DRAFT`; **`comment` required** |
| `GET` | `/campaigns/:id/history` | any auth (scoped) | Campaign audit log |
| `GET` | `/campaigns/:id/versions` | any auth (scoped) | Campaign version snapshots |
| `GET` | `/ads` | marketing_reviewer, admin | The marketing reviewer's queue — every ad in their agency, across all statuses, in one call |
| `GET` | `/ads/:id` | any auth (scoped) | Ad detail + its media |
| `PATCH` | `/ads/:id` | creator, admin | Edit title/body — DRAFT only, owner only |
| `POST` | `/ads/:id/submit` | creator, admin | `DRAFT → PENDING_MARKETING_REVIEW` + version snapshot |
| `POST` | `/ads/:id/reopen` | creator, admin | `APPROVED → DRAFT` — only while the parent campaign is DRAFT |
| `POST` | `/ads/:id/approve` | marketing only, same agency | Ad → `APPROVED` (single step) |
| `POST` | `/ads/:id/reject` | marketing only, same agency | Back to `DRAFT`; **`comment` required** |
| `POST` | `/ads/:id/media` | creator, admin | Attach media — DRAFT only, owner only |
| `DELETE` | `/media/:id` | creator, admin | Remove media — DRAFT only, owner only |
| `DELETE` | `/ads/:id` | creator, admin | Permanently remove an ad from its campaign — DRAFT only, owner only |
| `GET` | `/ads/:id/history` | any auth (scoped) | Ad audit log |
| `GET` | `/ads/:id/versions` | any auth (scoped) | Ad version snapshots |
| `GET` | `/ads/:id/versions/:versionNo` | any auth (scoped) | One version's frozen title/body + media |

All mutating workflow endpoints accept an optional `expectedVersion` for optimistic concurrency.

### Status codes

| Situation | Code |
|---|---|
| Success | `200` (`201` create, `204` media delete) |
| Malformed body, missing field, reject/submit without required comment, non-numeric `:id`, unknown `agencyId` | `400` |
| Missing/invalid token | `401` |
| Wrong role for this action/stage; reviewer from the wrong agency; non-owner editing; reading content outside your scope | `403` |
| Unknown ad/campaign/media/version | `404` |
| Stale `expectedVersion` / concurrent update | `409` |
| Action invalid for current state (edit outside DRAFT, skip a stage, act on APPROVED); no-op resubmit; campaign submitted before all ads approved; ad added/reopened under a non-DRAFT campaign | `422` |

**422-before-403 ordering:** the state check runs before the role check, so an action nobody could perform from that state returns `422` regardless of who asked — this avoids leaking "which role would have worked" to a caller who was never going to be allowed to act.

---

## Concurrency & versioning

Every workflow action runs in a single transaction:

1. `SELECT ... FOR UPDATE` the content row (lock held to commit)
2. Validate `(state, action, actor)` against the transition table
3. Validate `expectedVersion` if supplied
4. `UPDATE content SET status, current_version = current_version + 1`
5. `INSERT` the `approval_history` row (and, on submit, the version snapshot + frozen media)
6. Commit

The status change and its audit record commit atomically or not at all. The row lock plus `expectedVersion` together stop double-clicks and two reviewers racing the same content: the second waits on the lock, then finds the version has moved and gets `409`.

**Fingerprints, one per type:**
- **ad** = `title + body + ordered media set` (each item as `type|url|storageKey`; media's *relative order* counts, but renumbering `position` without changing order doesn't).
- **campaign** = `title + body + the (adId, adVersion) of every ad`. Including the ad set is load-bearing: after a campaign is rejected over one of its ads, the creator fixes that ad and resubmits — the campaign's own title/body never changed, so without the ad versions baked into the hash the no-op guard would wrongly refuse the resubmit.

---

## Backend architecture

A conventional four-layer split, with one addition — a pure domain layer holding the state machine:

```
routes/        Tier-1 RBAC (requireRole) + wiring. No logic.
controllers/   Parse & validate the request, shape the response. No DB, no rules.
domain/        The transition table. Pure — no DB, no Express, no clock.
services/      Transactions, DB access, business rules.
db/            Drizzle schema, constants, client, seed.
```

**Why `domain/transitions.ts` is separate.** All workflow authorization — "may this actor do this action, from this state, on this type?" — lives in one pure function, `resolve(type, state, action, actor, contentAgencyId)`. No dependencies, so it can be reasoned about and unit-tested in isolation, and there's exactly one place to look when asking why a transition was allowed or refused.

**Why `services/workflow.service.ts` exists.** Campaigns and ads run different *rules* but an identical *transaction*: lock the row, re-read the actor, validate, check the version, update status, append the audit row. That engine is written once and parameterized per type (`WorkflowConfig`) with what differs — the error label, how the payload is fingerprinted, and any extra precondition (`beforeSubmit` for the campaign gate, `beforeReopen` for ads). `ads.service.ts` and `campaigns.service.ts` are thin wrappers over it. It also owns the two cross-cutting read-time helpers: `assertCanRead` (who may view this row) and `redactForRole` (whose comments they may see).

**Error handling.** Services throw typed errors (`utils/errors.ts`) carrying the HTTP status the API contract assigns them (`NotFoundError` → 404, `ConflictError` → 409, …). One handler in `app.ts` maps them to responses — controllers contain no per-endpoint error translation, and any unrecognized error still returns a generic `500` with detail logged server-side, never a stack trace to the client.

**Database pool resilience.** The MySQL pool runs behind a proxy in most hosted setups; a connection left idle long enough can be silently dropped at the network layer, and the *next* query to reuse it just hangs until the OS's TCP read timeout fires (a slow, confusing `ETIMEDOUT`) instead of failing fast or reconnecting. The pool is configured with `enableKeepAlive` + `keepAliveInitialDelay` (catches a dead socket before reuse) and an explicit `connectTimeout` (caps how long a genuinely unreachable host can hang for).

---

## Frontend architecture

```
pages/          one file per route — fetches its own data via React Query, owns its own local UI state
components/     shared, mostly presentational: Navbar, StatusBadge/AdStatusBadge, PageLoading, form inputs
api/             typed fetch wrappers, one file per backend resource (ads.ts, campaigns.ts, agencies.ts, auth.ts, users.ts)
auth/            AuthContext (session state via /auth/me + login/signup/logout) and RequireAuth (route guard)
types/           API response shapes, kept in sync with what the server actually returns
lib/             small client-only helpers — role-picker copy, a debounce hook
```

**State management is deliberately plain**: React Query owns all server state (with query-key invalidation after every mutation, no manual cache patching), and each page's own `useState` owns purely local UI state (form fields, which decision-mode a review page is in, tab selection). No global client-state library — there was nothing here that needed one.

**Identity-aware caching.** The React Query cache is a single store keyed by query key, with no inherent awareness of *who* is logged in. Since the same query key (e.g. `["campaigns"]`) returns different, identity-scoped data depending on who's asking, `AuthContext` explicitly clears the whole query cache (`queryClient.clear()`) on every login, signup, and logout — otherwise switching accounts in the same browser tab (exactly what trying the demo role picker does) could render one user's cached, agency-scoped data under a different one until each query happened to revalidate on its own.

**Read-time redaction is entirely server-driven.** The frontend never filters or hides a reviewer's comment itself — it just renders whatever `lastComment` the API returned, which is already `null` when the viewer isn't supposed to see it (see [Reviewer comment visibility](#reviewer-comment-visibility)). This keeps the visibility rule enforced in exactly one place.

---

## Frontend route map & how to try it

| Route | Role | Page |
|---|---|---|
| `/` | anyone | Landing |
| `/login`, `/signup` | anyone (redirects away if already authenticated) | Auth |
| `/admin` | admin | User & agency management |
| `/campaigns`, `/campaigns/new`, `/campaigns/:id`, `/campaigns/:id/ads/:adId` | creator, admin | Campaign list (Draft / Marketing review / Brand review / Compliance review / Approved tabs), creation, campaign detail (edit, add ads, submit), ad detail (edit, media, submit, reopen) |
| `/review/marketing`, `/review/marketing/ads/:adId` | marketing_reviewer | Ad inbox (Pending / Approved / Rejected tabs), single-ad review with approve/reject |
| `/review/brand`, `/review/brand/campaigns/:id` | brand_reviewer | Campaign inbox (Pending / Cleared / Rejected tabs), full-package review (campaign copy + every ad's creative) with approve/reject |
| `/review/compliance`, `/review/compliance/campaigns/:id` | compliance_reviewer | Same shape as brand, final sign-off |

Every protected route is wrapped in `RequireAuth`, which redirects to `/login` if unauthenticated (remembering where you were headed) and to `/` if authenticated with the wrong role for that route. This is a UX convenience only — every one of these checks is re-enforced server-side regardless of what the client renders.

See [Quick start](#quick-start) for a full walkthrough of the happy path and the rejection path.

---

## Assumptions

- **One role per user.** Keeps separation of duties real — a user holding two reviewer roles would let them approve their own earlier decision.
- **One agency covers all review stages** for a campaign and its ads. A per-stage agency split (e.g. a different agency handles compliance) is possible but wasn't needed for this scope.
- **Both campaigns and ads are independently reviewable**, on different tracks — a campaign is not merely a container for ads.
- **A campaign needs at least one ad** to be submitted — an empty package has nothing for brand/compliance to review.
- **Media belongs to ads only** — never attached to a campaign row directly.
- **`expectedVersion` is optional** on mutating calls. Sending it opts into optimistic-concurrency protection; omitting it means last-write-wins, still serialized by the row lock. A stricter build would require it on every call.
- **Media is URL-only** — no file upload handling. `storage_key`/`status` columns exist as a seam for a future S3 integration but are unused (`NULL`/`ready`).
- **A creator's "what changed" note is required on every campaign submit**, first time or a resubmit — not just after a rejection. This was a deliberate simplification over "required only when resubmitting after a reject": one rule, always on, is easier to reason about and never leaves a reviewer without context. The same requirement was **not** extended to ad submits — ads are reviewed by a single role (marketing) doing rapid, granular QC on many small items, where the mandatory-note overhead was judged to cost more in friction than it returns in reviewer context; a note field is still accepted there, just optional.

## Tradeoffs

| Decision | Cost | Why anyway |
|---|---|---|
| Two review tracks instead of one | A second reviewer role, a fifth status, a type parameter threaded through `resolve()` | Each reviewer sees each piece of work once instead of rubber-stamping a repeat pass. |
| Campaign gate (all ads approved before submit) | A creator can't start campaign review while any ad is outstanding | Brand/compliance always review a finished package, never a moving target. |
| `reopen` as a first-class action | `APPROVED` is no longer literally terminal for ads, and needs a parent-state precondition to stay safe | Without it, there's no way to fix an ad a campaign-level reviewer objected to — the workflow would dead-end. |
| Creator-initiated reopen (not reviewer-specified `adIds`) | The system can't verify the *right* ads were reopened; the comment is prose | Simplest thing that works, keeps the reject payload small. Listed under Future scope. |
| Ads baked into the campaign fingerprint | A campaign submit reads its ads to compute the hash | Without it, fixing an ad and resubmitting the campaign would trip the no-op guard and strand the package permanently. |
| Derived ad-progress aggregate, recomputed on every read | One extra grouped query per list/detail read | Can't drift from the ads; no invalidation logic needed. |
| Re-reading actor role/agency from the DB per action | One extra query inside every transaction | Role/agency revocation takes effect immediately instead of at token expiry. |
| Single `content` table for campaigns + ads | `parent_id`/`type` must be checked on every access | Splitting them makes audit/version foreign keys polymorphic, which MySQL can't constrain. |
| Reviewer comments redacted cross-stage, server-side | An extra role check on every read that surfaces a comment | The alternative — trusting the client to hide it — means the raw comment is in the network response either way. |
| Clearing the whole React Query cache on every auth change | A brief refetch flash right after login/logout | The alternative is a real bug: one user's cached data rendering under a different identity in the same tab. |
| Hard-refusing no-op resubmits | A creator who genuinely wants to re-trigger review must change something first | Protects reviewer attention, the scarce resource here (exempted right after a `reopen`, so an accidental reopen isn't a trap). |

---

## Edge cases found and fixed during development

Beyond the workflow logic itself, a number of real bugs surfaced while building and exercising this end-to-end — worth documenting since "handling of edge cases" is exactly what a review workflow lives or dies on:

- **Ownership gap on ad creation.** `createAd` originally checked only that the campaign was `DRAFT`, not that the caller owned it — any creator could add ads to another creator's campaign. Fixed by requiring the same ownership check every other authoring action already had.
- **Read scoping was missing entirely at launch.** `GET /campaigns`, `GET /campaigns/:id`, and `GET /ads/:id` had no ownership/agency check — any authenticated user could read any campaign or ad by id, and reviewer inboxes were fetching *all* agencies' data and filtering client-side (visible in the network tab regardless of what the UI rendered). Fixed by scoping every read server-side, the same way writes already were.
- **Stale query cache across identity switches.** Logging out and into a different demo account in the same tab could render one user's cached, agency-scoped data under the new identity until React Query happened to revalidate — including a real case of a Brand reviewer briefly seeing a campaign from an agency that wasn't theirs. Fixed by clearing the query cache on every login/signup/logout.
- **Login redirect race.** The login/signup pages navigated to the post-login destination *imperatively*, off the resolved login promise, in the same tick as the `setUser()` call that promise triggers. If that state commit landed a tick late, the destination route's role guard could evaluate against the not-yet-updated identity and bounce to the homepage — even though login had, in fact, succeeded. Fixed by relying solely on the page's existing declarative `if (user) <Navigate />`, which only fires once the identity is actually committed.
- **Stale "rejected" framing after the fix was already made.** A campaign's own `lastAction` only changes when the *campaign* itself is resubmitted — fixing and re-approving an ad underneath it doesn't touch that row. Naively deriving "is this actually still a problem" from "are all ads approved" doesn't work either, since that's trivially true immediately after almost any reject (rejecting a campaign never touches its ads' statuses). Resolved with a `changedSinceRejection` signal computed server-side from `updated_at` timestamps — has *anything* (the campaign or any of its ads) actually changed since the rejection, versus just happening to already be in an approved state.
- **Generic loading spinner mislabeled as a session check.** A shared `PageLoading` component defaulted its text to "Checking your session…" and was reused for every ordinary data-fetch loading state across the app, not just the actual auth probe — misleadingly implying every page load was re-authenticating. Given each usage a real, contextual label instead.
- **Logout raced its own redirect and poisoned the next login.** `handleLogout` called `logout()` (clears `user`) then `navigate("/")`. If a protected route was still mounted when `user` went null, its `RequireAuth` guard re-rendered on that same change and fired its *own* redirect to `/login` with `state: { from: <that route> }` — the same mechanism meant for "session expired, come back here." That redirect could win the race, leaving a stale `from` in history state that then hijacked whichever login happened next, even into a completely different role: it tried to land back on the old route, `RequireAuth` correctly rejected the new role for it, and fell through to `/`. Fixed by navigating first, so the guarded route unmounts before `user` ever changes.
- **DB connection pool silently hanging on a dead socket** — see [Backend architecture](#backend-architecture).
- **Deploy crash loop from an interactive migration command.** A deploy start command invoking `drizzle-kit push` hung forever waiting for a confirmation prompt with no TTY available, which the host read as an unresponsive process and restarted — endlessly. Fixed by using `drizzle-kit migrate` instead (applies the committed SQL files non-interactively, safe to rerun) and moving `drizzle-kit` out of `devDependencies` so it's guaranteed present at runtime regardless of how the platform's production install is configured.

---

## Verification

Both tracks were exercised end-to-end against a live MySQL instance:

- **Ad track (1 step)** — submit → marketing approve → `APPROVED`
- **Campaign track (2 steps)** — submit → brand approve → compliance approve → `APPROVED`
- **Tracks don't cross** — brand approving an ad → `403`; marketing approving a campaign → `403`
- **The gate** — campaign submit with unapproved ads → `422` naming what's pending; adding an ad to a submitted campaign → `422`
- **Rejection over campaign copy** — ads stay `APPROVED`, edit → resubmit goes straight to brand, marketing never involved
- **Rejection over one ad** — reopen → fix → marketing re-approves → campaign resubmit succeeds (the campaign fingerprint saw the ad change)
- **Resubmission restarts at stage 1** — lands on `PENDING_BRAND_REVIEW` even when compliance rejected it
- **`APPROVED` campaign is terminal, transitively** — editing it → `422`; reopening its ads → `422`
- **No-op resubmit after a rejection** → `422`; succeeds after a real edit; reopen-by-mistake resubmit is exempted
- **Wrong agency** → `403`; **admin approving anything** → `403`
- **Stale `expectedVersion`** → `409`; **reject/submit without required comment** → `400`
- **Reviewer comment redaction** — a creator's rejection reason is visible to the creator, never to a different review stage; a creator's own submit note is visible to whichever reviewer looks next
- **Cross-role read scoping** — a reviewer cannot fetch a campaign/ad outside their own agency by id; a creator cannot fetch another creator's draft

> No automated test suite is committed — no test framework is installed, so the above was verified with scripted/manual HTTP and UI runs rather than checked-in tests. `domain/transitions.ts` and the fingerprint utilities were written pure and dependency-free specifically so they can be unit-tested directly — that's the first thing to add (see [Future scope](#future-scope)).

---

## Known limitations

- **No automated tests.** See above.
- **Rejection targets are free text**, not structured — the system can't machine-verify which ads a rejection was actually about.
- **No file upload** — media is URL-only.
- **One agency per campaign** covers every review stage; no per-stage agency split.
- **Sequential approvals only** — no parallel/N-of-M reviewer support.

## Future scope

| Feature | Seam already in place | What adoption adds |
|---|---|---|
| Automated tests | `transitions.ts`/fingerprint utils are pure and dependency-free | Vitest unit tests on the transition table + fingerprinting; supertest for the HTTP contract |
| S3 presigned uploads | `media.storage_key` + `media.status` columns; one `attachMedia` write path | `POST /media/presign` + `/confirm` and a storage adapter — no schema change |
| Invite-token reviewer signup | `SIGNUP_ROLES` restricted to `creator`; `POST /users` already takes `{role, agencyId}` | Admin issues a single-use token scoped to `{agencyId, role}`; signup redeems it |
| Structured rejection targets | `reject` already takes a body; `reopen` is already first-class | Accept `adIds: [7, 8]` on a campaign rejection and reopen exactly those ads atomically |
| More review stages | `TRANSITIONS` is a flat array keyed by `(type, state, action, role)` | Extra stages are extra rows — e.g. a legal step after compliance — no engine change |
| Parallel / conditional approvals | Single `resolve(type, state, action, actor, agency)` entry point | Routing rules (budget thresholds, N-of-M reviewers) slot into that one function |
| Notifications | One audit-log write per transition | An event hook attaches there (email/websocket) without touching transition logic |
| Per-stage agency split | `content.agency_id` is one column | Add `compliance_agency_id`, extend the agency comparison in `resolve()` |
| Full approval-history timeline in the UI | `GET .../history` already exists and is already read-scoped | A shared timeline component reading it, for a "show the whole story" view beyond just the latest decision |
| Real-time updates across reviewers | React Query already owns all server state with query-key invalidation | Re-enable `refetchOnWindowFocus`, add polling on the inbox views, or move to SSE pushing "go refetch" signals — in that order of increasing effort, only as far as actually needed |

---

## Security baseline

- **`helmet()`** — standard hardening headers (CSP, `X-Frame-Options`, HSTS, …)
- **`cors()`** — restricted to a `CORS_ORIGIN` allowlist, not a wildcard; `credentials: true` for the cookie path
- **bcrypt** (cost 12) for password hashing
- **httpOnly cookie** for the browser session, `Authorization: Bearer` supported for non-browser clients
- Typed domain errors with safe messages; anything unexpected is logged server-side and returned as a generic `500` — no stack traces reach the client

---

## Use of AI tools

AI (Claude / Claude Code) was used for building the UI part of this project — the client-side pages, components, and role-specific flows (creator's campaign/ad authoring, marketing's ad-review inbox, and the brand/compliance reviewer UI). It was used as an assistant, not left unsupervised: every UI decision was reviewed and directed rather than accepted verbatim, and verified against a running app rather than assumed correct from the diff alone.
