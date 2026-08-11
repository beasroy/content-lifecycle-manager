// Ads = sub-content. One review step: a marketing reviewer QCs


import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import {
  agencies,
  approvalHistory,
  content,
  contentVersionMedia,
  contentVersions,
  media,
} from "../db/schema";
import type { ApprovalAction, ContentStatus, MediaType } from "../db/constants";
import { isEditable } from "../domain/transitions";
import { fingerprintAd } from "../utils/fingerprint";
import { ForbiddenError, NotFoundError, UnprocessableError } from "../utils/errors";
import * as workflow from "./workflow.service";
import type { Actor, ContentRow, MediaRow, Tx } from "./workflow.service";

export type { Actor, MediaRow } from "./workflow.service";
export type Ad = Omit<ContentRow, "parentId"> & { type: "ad"; parentId: number };

function toAd(row: ContentRow): Ad {
  if (row.type !== "ad" || row.parentId === null) {
    throw new NotFoundError("Ad not found");
  }
  const { parentId, ...rest } = row;
  return { ...rest, type: "ad", parentId };
}

async function liveMedia(tx: Tx | typeof db, adId: number): Promise<MediaRow[]> {
  return tx
    .select()
    .from(media)
    .where(eq(media.contentId, adId))
    .orderBy(asc(media.position), asc(media.id));
}

const adWorkflow: workflow.WorkflowConfig = {
  type: "ad",
  label: "Ad",

  // An ad's reviewable payload is its text plus its media set.
  buildPayload: async (tx, row) => {
    const rows = await liveMedia(tx, row.id);
    return { payloadHash: fingerprintAd(row.title, row.body, rows), media: rows };
  },

  // An APPROVED ad may only be reopened while its parent campaign is still
  // DRAFT. Once the campaign is under review the package is frozen, and once
  // it is APPROVED nothing beneath it may change again.
  beforeReopen: async (tx, row) => {
    const [campaign] = await tx
      .select({ status: content.status })
      .from(content)
      .where(eq(content.id, row.parentId!));

    if (!campaign) throw new NotFoundError("Parent campaign not found");
    if (campaign.status !== "DRAFT") {
      throw new UnprocessableError(
        `Ads can only be reopened while their campaign is DRAFT (campaign is ${campaign.status})`
      );
    }
  },
};

/**
 * Load an ad by id, or 404. Campaign rows are not addressable as ads.
 * `actor` gates the read: creator sees only their own, reviewers only their
 * agency's, admin sees all (see `workflow.assertCanRead`). Also carries the
 * ad's last approval-history decision, redacted per `workflow.redactForRole`
 * — a reviewer's own comment reaches the creator, never another reviewer.
 */
export async function getAdById(
  id: number,
  actor: Actor
): Promise<Ad & { lastAction: ApprovalAction | null; lastComment: string | null }> {
  const row = await workflow.loadContent(id, adWorkflow);
  await workflow.assertCanRead(db, row, actor, adWorkflow);
  const { role } = await workflow.loadActor(db, actor);
  const decision = workflow.redactForRole(await getLastDecision(id), role);
  return {
    ...toAd(row),
    lastAction: decision?.action ?? null,
    lastComment: decision?.comment ?? null,
  };
}

export async function listMediaForAd(adId: number): Promise<MediaRow[]> {
  return liveMedia(db, adId);
}

/**
 * Create an ad under a campaign. The ad inherits the campaign's agencyId
 * so a reviewer acting on it only ever compares against the row
 * in front of them — no join back to the parent.
 *
 * Only allowed while the campaign is DRAFT: once a campaign is submitted its
 * package is frozen, so reviewers always decide on exactly what they saw.
 *
 * Ownership is checked the same way every other authoring action does (see
 * `workflow.assertIsOwner`): only the campaign's own creator, or admin, may
 * add ads to it — without this any creator could inject ads into another
 * creator's draft campaign.
 */
export async function createAd(input: {
  campaignId: number;
  title: string;
  body?: string;
  actor: Actor;
}): Promise<Ad> {
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .select(workflow.contentColumns)
      .from(content)
      .where(eq(content.id, input.campaignId));

    if (campaign?.type !== "campaign") throw new NotFoundError("Campaign not found");

    if (!isEditable(campaign.status)) {
      throw new UnprocessableError(
        `Ads can only be added while the campaign is DRAFT (campaign is ${campaign.status})`
      );
    }

    if (campaign.createdBy !== input.actor.id) {
      const { role } = await workflow.loadActor(tx, input.actor);
      if (role !== "admin") {
        throw new ForbiddenError("Only the creator of this campaign may add ads to it");
      }
    }

    const [result] = await tx.insert(content).values({
      type: "ad",
      parentId: input.campaignId,
      title: input.title,
      body: input.body ?? null,
      createdBy: input.actor.id,
      agencyId: campaign.agencyId,
    });

    const [row] = await tx
      .select(workflow.contentColumns)
      .from(content)
      .where(eq(content.id, result.insertId));
    return toAd(row!);
  });
}

export async function updateAd(input: {
  adId: number;
  title?: string;
  body?: string | null;
  expectedVersion?: number;
  actor: Actor;
}): Promise<Ad> {
  return toAd(
    await workflow.updateContent({
      id: input.adId,
      title: input.title,
      body: input.body,
      expectedVersion: input.expectedVersion,
      actor: input.actor,
      config: adWorkflow,
    })
  );
}

/** DRAFT -> PENDING_MARKETING_REVIEW, writing a version snapshot. */
export async function submitAd(input: {
  adId: number;
  expectedVersion?: number;
  comment?: string;
  actor: Actor;
}): Promise<Ad> {
  return toAd(
    await workflow.submitContent({
      id: input.adId,
      expectedVersion: input.expectedVersion,
      comment: input.comment,
      actor: input.actor,
      config: adWorkflow,
    })
  );
}

/** Marketing decision: approve -> APPROVED, reject -> DRAFT. */
export async function decideAd(input: {
  adId: number;
  action: "approve" | "reject";
  expectedVersion?: number;
  comment?: string;
  actor: Actor;
}): Promise<Ad> {
  return toAd(
    await workflow.decideContent({
      id: input.adId,
      action: input.action,
      expectedVersion: input.expectedVersion,
      comment: input.comment,
      actor: input.actor,
      config: adWorkflow,
    })
  );
}

/**
 * APPROVED -> DRAFT so the creator can fix an ad a campaign-level reviewer
 * objected to. Gated on the parent campaign still being DRAFT.
 */
export async function reopenAd(input: {
  adId: number;
  expectedVersion?: number;
  actor: Actor;
}): Promise<Ad> {
  return toAd(
    await workflow.reopenContent({
      id: input.adId,
      expectedVersion: input.expectedVersion,
      actor: input.actor,
      config: adWorkflow,
    })
  );
}

/** Attach media to an ad. Media is mutable only while the ad is DRAFT. */
export async function attachMedia(input: {
  adId: number;
  mediaType: MediaType;
  url: string;
  position?: number;
  actor: Actor;
}): Promise<MediaRow> {
  return db.transaction(async (tx) => {
    const row = await workflow.lockContent(tx, input.adId, adWorkflow);
    assertMediaMutable(row.status);
    await workflow.assertIsOwner(tx, row, input.actor, adWorkflow);

    const [result] = await tx.insert(media).values({
      contentId: row.id,
      mediaType: input.mediaType,
      url: input.url,
      position: input.position ?? 0,
    });

    const [created] = await tx.select().from(media).where(eq(media.id, result.insertId));
    return created!;
  });
}

/** Remove a media row. Same DRAFT-only rule as attaching. */
export async function removeMedia(mediaId: number, actor: Actor): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(media).where(eq(media.id, mediaId));
    if (!row) throw new NotFoundError("Media not found");

    const ad = await workflow.lockContent(tx, row.contentId, adWorkflow);
    assertMediaMutable(ad.status);
    await workflow.assertIsOwner(tx, ad, actor, adWorkflow);

    await tx.delete(media).where(eq(media.id, mediaId));
  });
}

/**
 * Hard-deletes the row and everything scoped to it (media, approval history,
 * version snapshots) — there's no soft-delete or undo. That's a deliberate
 * scope call: this is the creator discarding their own not-yet-committed
 * work, not editing someone else's audit trail after the fact.
 */
export async function removeAd(adId: number, actor: Actor): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await workflow.lockContent(tx, adId, adWorkflow);
    if (!isEditable(row.status)) {
      throw new UnprocessableError(
        `An ad can only be removed while it is DRAFT (current state: ${row.status})`
      );
    }
    await workflow.assertIsOwner(tx, row, actor, adWorkflow);

    // Child rows first — no ON DELETE CASCADE on these FKs (the audit tables
    // are meant to be immutable in the ordinary course of things; cascading
    // by default would make that too easy to lose by accident elsewhere).
    const versions = await tx
      .select({ id: contentVersions.id })
      .from(contentVersions)
      .where(eq(contentVersions.contentId, adId));
    const versionIds = versions.map((v) => v.id);
    if (versionIds.length > 0) {
      await tx
        .delete(contentVersionMedia)
        .where(inArray(contentVersionMedia.versionId, versionIds));
    }
    await tx.delete(contentVersions).where(eq(contentVersions.contentId, adId));
    await tx.delete(media).where(eq(media.contentId, adId));
    await tx.delete(approvalHistory).where(eq(approvalHistory.contentId, adId));
    await tx.delete(content).where(eq(content.id, adId));
  });
}

export async function listHistory(adId: number, actor: Actor) {
  await getAdById(adId, actor); // 404/403 for an unreadable id before returning []
  return db
    .select()
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, adId))
    .orderBy(desc(approvalHistory.createdAt), desc(approvalHistory.id));
}

export async function listVersions(adId: number, actor: Actor) {
  await getAdById(adId, actor);
  return db
    .select({
      id: contentVersions.id,
      versionNo: contentVersions.versionNo,
      title: contentVersions.title,
      payloadHash: contentVersions.payloadHash,
      createdAt: contentVersions.createdAt,
    })
    .from(contentVersions)
    .where(eq(contentVersions.contentId, adId))
    .orderBy(desc(contentVersions.versionNo));
}

/** One version's frozen title/body plus the media set as it was at submit*/
export async function getVersion(adId: number, versionNo: number, actor: Actor) {
  await getAdById(adId, actor);

  const [version] = await db
    .select()
    .from(contentVersions)
    .where(
      and(eq(contentVersions.contentId, adId), eq(contentVersions.versionNo, versionNo))
    );
  if (!version) throw new NotFoundError("Version not found");

  const frozenMedia = await db
    .select()
    .from(contentVersionMedia)
    .where(eq(contentVersionMedia.versionId, version.id))
    .orderBy(asc(contentVersionMedia.position), asc(contentVersionMedia.id));

  return { ...version, media: frozenMedia };
}

export interface LastDecision {
  action: ApprovalAction;
  /** Set on reject (required there); may be present or absent on approve. */
  comment: string | null;
}

/** The most recent approval-history action + comment for one ad, or null if it has none yet. */
export async function getLastDecision(adId: number): Promise<LastDecision | null> {
  const [row] = await db
    .select({ action: approvalHistory.action, comment: approvalHistory.comment })
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, adId))
    .orderBy(desc(approvalHistory.id))
    .limit(1);
  return row ?? null;
}

export interface AdQueueItem extends Ad {
  campaignTitle: string;
  agencyName: string | null;
  /** Latest approval-history action, so the client can tell a fresh draft
   *  apart from one bounced back by reject without an extra request. */
  lastAction: ApprovalAction | null;
  lastComment: string | null;
}

/**
 * The marketing reviewer's queue: every ad in their agency (optionally
 * filtered by status), with just enough campaign + audit context to render
 * Pending / Approved / Rejected tabs from a single request. Replaces what
 * used to be a full campaigns fetch on the client, one campaign-detail call
 * per agency campaign, and one history call per draft ad.
 */
export async function listReviewQueue(input: {
  actor: Actor;
  status?: ContentStatus;
}): Promise<AdQueueItem[]> {
  const { role, agencyId } = await workflow.loadActor(db, input.actor);
  if (role !== "marketing_reviewer" && role !== "admin") {
    throw new ForbiddenError("Only marketing reviewers may list the review queue");
  }
  // A reviewer with no agency assigned yet has nothing to see, not an error.
  if (role === "marketing_reviewer" && agencyId === null) return [];

  const conditions = [eq(content.type, "ad")];
  if (input.status) conditions.push(eq(content.status, input.status));
  if (role === "marketing_reviewer") conditions.push(eq(content.agencyId, agencyId!));

  const ads = await db
    .select(workflow.contentColumns)
    .from(content)
    .where(and(...conditions))
    .orderBy(asc(content.id));

  if (ads.length === 0) return [];

  // Batch the campaign + latest-history lookups instead of one query per ad.
  const campaignIds = [
    ...new Set(ads.map((a) => a.parentId).filter((id): id is number => id !== null)),
  ];
  const campaigns = campaignIds.length
    ? await db
        .select({ id: content.id, title: content.title, agencyName: agencies.name })
        .from(content)
        .leftJoin(agencies, eq(content.agencyId, agencies.id))
        .where(inArray(content.id, campaignIds))
    : [];
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));

  const history = await db
    .select({
      contentId: approvalHistory.contentId,
      action: approvalHistory.action,
      comment: approvalHistory.comment,
    })
    .from(approvalHistory)
    .where(inArray(approvalHistory.contentId, ads.map((a) => a.id)))
    .orderBy(desc(approvalHistory.id));

  const lastByAd = new Map<number, { action: ApprovalAction; comment: string | null }>();
  for (const h of history) {
    if (!lastByAd.has(h.contentId)) {
      lastByAd.set(h.contentId, { action: h.action, comment: h.comment });
    }
  }

  return ads.map((row) => {
    const ad = toAd(row);
    const campaign = campaignById.get(ad.parentId);
    const last = lastByAd.get(ad.id);
    return {
      ...ad,
      campaignTitle: campaign?.title ?? `Campaign #${ad.parentId}`,
      agencyName: campaign?.agencyName ?? null,
      lastAction: last?.action ?? null,
      lastComment: last?.comment ?? null,
    };
  });
}

function assertMediaMutable(status: ContentStatus): void {
  if (!isEditable(status)) {
    throw new UnprocessableError(
      `Media may only be changed while the ad is DRAFT (current state: ${status})`
    );
  }
}
