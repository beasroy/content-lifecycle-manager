// The transactional workflow engine, shared by both reviewable content types.


import { desc, eq, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import {
  approvalHistory,
  content,
  contentVersionMedia,  
  contentVersions,
  media,
  users,
} from "../db/schema";
import type { ApprovalAction, ContentType, Role } from "../db/constants";
import { isEditable, resolve, type TransitionActor } from "../domain/transitions";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from "../utils/errors";

export type ContentRow = InferSelectModel<typeof content>;
export type MediaRow = InferSelectModel<typeof media>;
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Who is acting. Only the user id comes from the caller (the JWT `sub`) — role
 * and agency are re-read from the DB inside the transaction, never trusted from
 * the token. A JWT lives 7 days; an admin who moves a reviewer off an agency or
 * changes their role expects that to take effect now, not whenever the token
 * happens to expire. Tier 1 (`requireRole`) still reads the token's role for
 * coarse route gating — this is the fine-grained check that decides the actual
 * transition.
 */
export interface Actor {
  id: number;
}

/** What a submit freezes into its version snapshot. */
export interface SubmitPayload {
  payloadHash: string;
  /** ads freeze their media set; campaigns have none */
  media: readonly MediaRow[];
}

export interface WorkflowConfig {
  type: ContentType;
  /** Used in error messages, e.g. "Ad not found". */
  label: string;
  /** Compute the payload fingerprint + any media to freeze. */
  buildPayload: (tx: Tx, row: ContentRow) => Promise<SubmitPayload>;
  /**
   * Extra precondition checked inside the submit transaction, before any
   * write — campaigns require every ad to have cleared marketing.
   */
  beforeSubmit?: (tx: Tx, row: ContentRow) => Promise<void>;
  /** Extra precondition for `reopen` — ads require a DRAFT parent campaign. */
  beforeReopen?: (tx: Tx, row: ContentRow) => Promise<void>;
}

export const contentColumns = {
  id: content.id,
  type: content.type,
  parentId: content.parentId,
  title: content.title,
  body: content.body,
  status: content.status,
  currentVersion: content.currentVersion,
  createdBy: content.createdBy,
  agencyId: content.agencyId,
  createdAt: content.createdAt,
  updatedAt: content.updatedAt,
};

/** Load a row of the expected type, or 404. A campaign id is not an ad id. */
export async function loadContent(
  id: number,
  config: WorkflowConfig
): Promise<ContentRow> {
  const [row] = await db.select(contentColumns).from(content).where(eq(content.id, id));
  if (row?.type !== config.type) throw new NotFoundError(`${config.label} not found`);
  return row;
}

/**
 * Edit live title/body. Allowed only in DRAFT : editing mutates
 * live rows only — it does not write a version and does not bump
 * currentVersion, so an author may iterate freely until they submit.
 */
export async function updateContent(input: {
  id: number;
  title?: string;
  body?: string | null;
  expectedVersion?: number;
  actor: Actor;
  config: WorkflowConfig;
}): Promise<ContentRow> {
  return db.transaction(async (tx) => {
    const row = await lockContent(tx, input.id, input.config);

    if (!isEditable(row.status)) {
      throw new UnprocessableError(
        `${input.config.label} in state ${row.status} is not editable; only DRAFT may be edited`
      );
    }
    await assertIsOwner(tx, row, input.actor, input.config);
    assertFreshVersion(row.currentVersion, input.expectedVersion);

    const patch: Partial<{ title: string; body: string | null }> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.body !== undefined) patch.body = input.body;

    await tx.update(content).set(patch).where(eq(content.id, input.id));
    return reload(tx, input.id, input.config);
  });
}

/**
 * Submit for review, writing an append-only version snapshot of the payload
 * that was sent.
 *
 * Everything happens in one transaction behind SELECT ... FOR UPDATE so the
 * gate, the no-op check, the state change, the snapshot, and the audit row
 * commit together or not at all.
 */
export async function submitContent(input: {
  id: number;
  expectedVersion?: number;
  /** What the creator built or changed. Whether this is required at all is a
   *  per-type call made in the validator (campaigns require it; ads don't) —
   *  this layer just stores whatever came through. */
  comment?: string;
  actor: Actor;
  config: WorkflowConfig;
}): Promise<ContentRow> {
  return db.transaction(async (tx) => {
    const row = await lockContent(tx, input.id, input.config);
    const actor = await loadActor(tx, input.actor);
    const outcome = resolve(
      input.config.type,
      row.status,
      "submit",
      actor,
      row.agencyId
    );
    await assertIsOwner(tx, row, input.actor, input.config);
    assertFreshVersion(row.currentVersion, input.expectedVersion);

    // Per-type precondition (a campaign needs all its ads approved first).
    await input.config.beforeSubmit?.(tx, row);

    const payload = await input.config.buildPayload(tx, row);

    const [lastVersion] = await tx
      .select()
      .from(contentVersions)
      .where(eq(contentVersions.contentId, row.id))
      .orderBy(desc(contentVersions.versionNo))
      .limit(1);

    const lastAction = await lastHistoryAction(tx, row.id);

    // No-op guard (SPEC.md §3.4): a resubmit that changed nothing wastes a
    // reviewer's time, so it's refused rather than silently re-queued.
    //
    // Skipped when the last thing that happened was a `reopen`: that guard
    // exists to stop unchanged work being bounced back at a reviewer who just
    // rejected it, but a reopen is the creator's own action with no reviewer
    // involved. Without this exemption, reopening an ad by mistake would
    // strand it in DRAFT forever and permanently block its campaign's gate.
    if (lastVersion?.payloadHash === payload.payloadHash && lastAction !== "reopen") {
      throw new UnprocessableError("No changes since last submission");
    }

    const nextVersion = row.currentVersion + 1;

    await tx
      .update(content)
      .set({ status: outcome.to, currentVersion: nextVersion })
      .where(eq(content.id, row.id));

    const [versionResult] = await tx.insert(contentVersions).values({
      contentId: row.id,
      versionNo: nextVersion,
      title: row.title,
      body: row.body,
      payloadHash: payload.payloadHash,
    });

    // Freeze the media set into the version so it replays exactly as submitted.
    if (payload.media.length > 0) {
      await tx.insert(contentVersionMedia).values(
        payload.media.map((m) => ({
          versionId: versionResult.insertId,
          mediaType: m.mediaType,
          url: m.url,
          storageKey: m.storageKey,
          position: m.position,
        }))
      );
    }

    await tx.insert(approvalHistory).values({
      contentId: row.id,
      actorId: input.actor.id,
      action: "submit",
      fromState: row.status,
      toState: outcome.to,
      stage: outcome.stage,
      comment: input.comment?.trim() || null,
    });

    return reload(tx, row.id, input.config);
  });
}

/**
 * Approve or reject. One transactional path for both: lock,
 * validate against the transition table, check the optimistic version, update
 * status, append the audit row, commit.
 */
export async function decideContent(input: {
  id: number;
  action: Extract<ApprovalAction, "approve" | "reject">;
  expectedVersion?: number;
  comment?: string;
  actor: Actor;
  config: WorkflowConfig;
}): Promise<ContentRow> {
  return db.transaction(async (tx) => {
    const row = await lockContent(tx, input.id, input.config);
    const actor = await loadActor(tx, input.actor);
    const outcome = resolve(
      input.config.type,
      row.status,
      input.action,
      actor,
      row.agencyId
    );
    assertFreshVersion(row.currentVersion, input.expectedVersion);

    if (input.action === "reject" && !input.comment) {
      throw new BadRequestError("comment is required when rejecting");
    }

    return applyTransition(tx, {
      row,
      action: input.action,
      outcome,
      comment: input.comment ?? null,
      actor: input.actor,
      config: input.config,
    });
  });
}

/**
 * Re-open approved content for editing. Only ads define the
 * `beforeReopen` precondition that makes this legal, and only while their
 * parent campaign is still DRAFT — so an APPROVED campaign, and everything
 * beneath it, stays terminal.
 */
export async function reopenContent(input: {
  id: number;
  expectedVersion?: number;
  actor: Actor;
  config: WorkflowConfig;
}): Promise<ContentRow> {
  return db.transaction(async (tx) => {
    const row = await lockContent(tx, input.id, input.config);
    const actor = await loadActor(tx, input.actor);
    const outcome = resolve(
      input.config.type,
      row.status,
      "reopen",
      actor,
      row.agencyId
    );
    await assertIsOwner(tx, row, input.actor, input.config);
    assertFreshVersion(row.currentVersion, input.expectedVersion);

    await input.config.beforeReopen?.(tx, row);

    return applyTransition(tx, {
      row,
      action: "reopen",
      outcome,
      comment: null,
      actor: input.actor,
      config: input.config,
    });
  });
}

// -- shared internals --------------------------------------------------------

/** Status change + audit row, the two writes every transition makes. */
async function applyTransition(
  tx: Tx,
  args: {
    row: ContentRow;
    action: ApprovalAction;
    outcome: { to: ContentRow["status"]; stage: string | null };
    comment: string | null;
    actor: Actor;
    config: WorkflowConfig;
  }
): Promise<ContentRow> {
  const nextVersion = args.row.currentVersion + 1;

  await tx
    .update(content)
    .set({ status: args.outcome.to, currentVersion: nextVersion })
    .where(eq(content.id, args.row.id));

  await tx.insert(approvalHistory).values({
    contentId: args.row.id,
    actorId: args.actor.id,
    action: args.action,
    fromState: args.row.status,
    toState: args.outcome.to,
    stage: args.outcome.stage,
    comment: args.comment,
  });

  return reload(tx, args.row.id, args.config);
}

async function lastHistoryAction(tx: Tx, contentId: number) {
  const [row] = await tx
    .select({ action: approvalHistory.action })
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, contentId))
    .orderBy(desc(approvalHistory.id))
    .limit(1);
  return row?.action ?? null;
}

/** Load + row-lock a content row inside a transaction (the guard). */
export async function lockContent(
  tx: Tx,
  id: number,
  config: WorkflowConfig
): Promise<ContentRow> {
  const [row] = await tx
    .select(contentColumns)
    .from(content)
    .where(eq(content.id, id))
    .for("update");
  if (row?.type !== config.type) throw new NotFoundError(`${config.label} not found`);
  return row;
}

async function reload(tx: Tx, id: number, config: WorkflowConfig): Promise<ContentRow> {
  const [row] = await tx.select(contentColumns).from(content).where(eq(content.id, id));
  if (!row) throw new NotFoundError(`${config.label} not found`);
  return row;
}

/**
 * Re-read the acting user's role + agency from the DB (see `Actor`). Throws if
 * the account has since been deleted — a valid token for a gone user must not
 * be able to move content. Accepts a plain `db` handle too, so read paths that
 * never open a transaction (see `assertCanRead`) can reuse it.
 */
export async function loadActor(
  tx: Tx | typeof db,
  actor: Actor
): Promise<TransitionActor> {
  const [row] = await tx
    .select({ role: users.role, agencyId: users.agencyId })
    .from(users)
    .where(eq(users.id, actor.id));
  if (!row) throw new NotFoundError("Acting user no longer exists");
  return { role: row.role, agencyId: row.agencyId };
}

/**
 * Read-time authorization, mirroring the write-side rules: a creator sees
 * only their own content, a reviewer sees only their agency's, admin sees
 * everything. Writes get agency scoping for free from `resolve()` in
 * transitions.ts and ownership from `assertIsOwner`; reads had neither,
 * which meant any authenticated user could fetch any campaign or ad by id.
 */
export async function assertCanRead(
  tx: Tx | typeof db,
  row: ContentRow,
  actor: Actor,
  config: WorkflowConfig
): Promise<void> {
  const { role, agencyId } = await loadActor(tx, actor);
  if (role === "admin") return;
  if (role === "creator") {
    if (row.createdBy === actor.id) return;
    throw new ForbiddenError(
      `Only the creator of this ${config.label.toLowerCase()} may view it`
    );
  }
  // Reviewer roles: agency-scoped, same rule `resolve()` applies to decisions.
  if (agencyId !== null && agencyId === row.agencyId) return;
  throw new ForbiddenError(
    `You may only view ${config.label.toLowerCase()}s in your agency`
  );
}

/**
 * A reviewer's approve/reject comment is feedback for the creator, not for
 * the next reviewer in the chain — marketing's reasoning shouldn't reach
 * brand, brand's shouldn't reach compliance, and so on. A creator-authored
 * note (submit/reopen) has no such restriction: its whole purpose is to tell
 * whichever reviewer is up next what changed, so it passes through untouched.
 *
 * Only the creator and admin ever see a reviewer's comment text.
 */
export function redactForRole<T extends { action: ApprovalAction; comment: string | null }>(
  decision: T | null | undefined,
  viewerRole: Role
): T | null | undefined {
  if (!decision) return decision;
  const isReviewerDecision = decision.action === "approve" || decision.action === "reject";
  const viewerIsReviewer = viewerRole !== "creator" && viewerRole !== "admin";
  if (isReviewerDecision && viewerIsReviewer) {
    return { ...decision, comment: null };
  }
  return decision;
}

/**
 * Authoring actions (edit, submit, reopen, media) are restricted to the row's
 * own creator. `requireRole("creator")` only proves the caller is *a* creator —
 * without this any creator could edit any other creator's draft. Admin is
 * allowed through as the management role; reviewers never reach here (they'd
 * fail the DRAFT check or the transition table first).
 */
export async function assertIsOwner(
  tx: Tx,
  row: ContentRow,
  actor: Actor,
  config: WorkflowConfig
): Promise<void> {
  if (row.createdBy === actor.id) return;

  const { role } = await loadActor(tx, actor);
  if (role === "admin") return;

  throw new ForbiddenError(
    `Only the creator of this ${config.label.toLowerCase()} may modify it`
  );
}

/**
 * Optimistic concurrency. expectedVersion is optional on the
 * wire, but when supplied it must match — combined with the FOR UPDATE lock,
 * this is what stops double-clicks and two reviewers racing the same row.
 */
export function assertFreshVersion(
  currentVersion: number,
  expectedVersion?: number
): void {
  if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
    throw new ConflictError(
      `Stale version: expected ${expectedVersion}, current is ${currentVersion}`
    );
  }
}
