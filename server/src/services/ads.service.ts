// Ads = sub-content. One review step: a marketing reviewer QCs


import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import {
  approvalHistory,
  content,
  contentVersionMedia,
  contentVersions,
  media,
} from "../db/schema";
import type { ContentStatus, MediaType } from "../db/constants";
import { isEditable } from "../domain/transitions";
import { fingerprintAd } from "../utils/fingerprint";
import { NotFoundError, UnprocessableError } from "../utils/errors";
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

/** Load an ad by id, or 404. Campaign rows are not addressable as ads. */
export async function getAdById(id: number): Promise<Ad> {
  return toAd(await workflow.loadContent(id, adWorkflow));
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
 */
export async function createAd(input: {
  campaignId: number;
  title: string;
  body?: string;
  createdBy: number;
}): Promise<Ad> {
  const [campaign] = await db
    .select(workflow.contentColumns)
    .from(content)
    .where(eq(content.id, input.campaignId));

  if (campaign?.type !== "campaign") throw new NotFoundError("Campaign not found");

  if (!isEditable(campaign.status)) {
    throw new UnprocessableError(
      `Ads can only be added while the campaign is DRAFT (campaign is ${campaign.status})`
    );
  }

  const [result] = await db.insert(content).values({
    type: "ad",
    parentId: input.campaignId,
    title: input.title,
    body: input.body ?? null,
    createdBy: input.createdBy,
    agencyId: campaign.agencyId,
  });

  return getAdById(result.insertId);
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
  actor: Actor;
}): Promise<Ad> {
  return toAd(
    await workflow.submitContent({
      id: input.adId,
      expectedVersion: input.expectedVersion,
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

export async function listHistory(adId: number) {
  await getAdById(adId); // 404 for an unknown/non-ad id before returning []
  return db
    .select()
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, adId))
    .orderBy(desc(approvalHistory.createdAt), desc(approvalHistory.id));
}

export async function listVersions(adId: number) {
  await getAdById(adId);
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
export async function getVersion(adId: number, versionNo: number) {
  await getAdById(adId);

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

function assertMediaMutable(status: ContentStatus): void {
  if (!isEditable(status)) {
    throw new UnprocessableError(
      `Media may only be changed while the ad is DRAFT (current state: ${status})`
    );
  }
}
