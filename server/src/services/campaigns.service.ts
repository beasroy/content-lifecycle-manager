// Campaigns = the main content (SPEC.md §2.2). Two review steps: once every ad
// has cleared marketing, the assembled package goes to brand, then compliance.

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { agencies, approvalHistory, content, contentVersions, media, users } from "../db/schema";
import { desc } from "drizzle-orm";
import type { ApprovalAction, ContentStatus } from "../db/constants";
import type { Stage } from "../domain/transitions";
import { getAgencyById } from "./agencies.service";
import { BadRequestError, NotFoundError, UnprocessableError } from "../utils/errors";
import { fingerprintCampaign } from "../utils/fingerprint";
import * as workflow from "./workflow.service";
import type { Actor, ContentRow, MediaRow, Tx } from "./workflow.service";

// content rows are shared with ads; a campaign is the subset with parent_id
// always null, so that column is dropped and `type` narrowed to the literal.
export type Campaign = Omit<ContentRow, "parentId"> & { type: "campaign" };

/**
 * Progress across a campaign's ads (SPEC.md §3.2). Reported alongside the
 * campaign's own review status so a reader can see both "where is the package
 * in review" and "how much of it has cleared marketing".
 */
export interface CampaignAggregate {
  totalAds: number;
  approvedAds: number;
  /** Ads currently PENDING_MARKETING_REVIEW — distinct from "not yet
   *  approved", which also covers ads still sitting in DRAFT that the
   *  creator hasn't submitted at all. Only a nonzero count here means
   *  marketing actually has something of this campaign's to look at. */
  pendingMarketingAds: number;
  /** true when the campaign is eligible to be submitted for review */
  readyForReview: boolean;
  /** human-readable progress, e.g. "3/5 ads approved" */
  progress: string;
}

export interface CampaignWithAggregate extends Campaign {
  aggregate: CampaignAggregate;
  /** Joined from agencies — avoids a second client lookup once lists grow. */
  agencyName: string | null;
  /** Joined from users — lets admin's cross-agency campaign list show whose
   *  campaign each row is without a second lookup per row. */
  createdByName: string | null;
  createdByEmail: string | null;
  /** Latest approval-history action + which stage made it, without a separate
   *  history fetch. `lastComment` is redacted to null for anyone but the
   *  creator/admin when the action is a reviewer decision (approve/reject) —
   *  see `workflow.redactForRole`; a creator's own submit/reopen note is
   *  never redacted, since its purpose is to inform whichever reviewer is
   *  up next. */
  lastAction: ApprovalAction | null;
  lastComment: string | null;
  lastStage: Stage | null;
  /** Only meaningful when `lastAction === "reject"`: has the campaign itself
   *  or any of its ads been touched (edited, reopened, resubmitted,
   *  re-approved — anything that bumps `updated_at`) since that rejection?
   *  `readyForReview` alone can't answer this — it's trivially true right
   *  after almost any reject, since rejecting the campaign never changes an
   *  ad's status. This is what actually tells the creator "you fixed
   *  something," as opposed to "nothing has happened yet." */
  changedSinceRejection: boolean;
}

/** Has anything in `rows` changed since `referenceAt`? Every transition
 *  (reopen, resubmit, re-approve) or plain edit bumps a row's `updatedAt`
 *  via MySQL's ON UPDATE CURRENT_TIMESTAMP, so this is a cheap way to answer
 *  "did the creator do something after this point" without reconstructing
 *  version deltas. */
function changedSince(
  referenceAt: Date | null,
  rows: readonly { updatedAt: Date | null }[]
): boolean {
  if (!referenceAt) return false;
  return rows.some((r) => r.updatedAt !== null && r.updatedAt > referenceAt);
}

const adColumns = { ...workflow.contentColumns };

function toCampaign(row: ContentRow): Campaign {
  if (row.type !== "campaign") throw new NotFoundError("Campaign not found");
  const { parentId, ...rest } = row;
  return { ...rest, type: "campaign" };
}

async function childAds(tx: Tx | typeof db, campaignId: number) {
  return tx
    .select(adColumns)
    .from(content)
    .where(eq(content.parentId, campaignId))
    .orderBy(asc(content.id));
}

export function aggregateStatus(
  ads: readonly { status: ContentStatus }[]
): CampaignAggregate {
  const totalAds = ads.length;
  const approvedAds = ads.filter((ad) => ad.status === "APPROVED").length;
  const pendingMarketingAds = ads.filter(
    (ad) => ad.status === "PENDING_MARKETING_REVIEW"
  ).length;

  return {
    totalAds,
    approvedAds,
    pendingMarketingAds,
    readyForReview: totalAds > 0 && approvedAds === totalAds,
    progress: `${approvedAds}/${totalAds} ads approved`,
  };
}

const campaignWorkflow: workflow.WorkflowConfig = {
  type: "campaign",
  label: "Campaign",

  /**
   * A campaign's reviewable payload is its own text *plus the identity and
   * version of every ad in the package*. The ad set is load-bearing: after a
   * campaign is rejected over one of its ads, the creator fixes that ad and
   * resubmits — the campaign's own title/body never changed, so without the ad
   * versions in the hash the no-op guard would wrongly refuse the resubmit.
   */
  buildPayload: async (tx, row) => {
    const ads = await childAds(tx, row.id);
    return {
      payloadHash: fingerprintCampaign(row.title, row.body, ads),
      media: [], // media belongs to ads, never to a campaign
    };
  },

  /**
   * The gate: a campaign may only be submitted once it has at least one ad and
   * every one of them has cleared marketing review. This is what makes the
   * two-track model coherent — brand and compliance review a finished package,
   * not a work in progress.
   */
  beforeSubmit: async (tx, row) => {
    const ads = await childAds(tx, row.id);

    if (ads.length === 0) {
      throw new UnprocessableError(
        "Campaign has no ads; add at least one and get it approved before submitting"
      );
    }

    const pending = ads.filter((ad) => ad.status !== "APPROVED");
    if (pending.length > 0) {
      const detail = pending.map((ad) => `#${ad.id} (${ad.status})`).join(", ");
      throw new UnprocessableError(
        `All ads must be approved before the campaign can be submitted. Still pending: ${detail}`
      );
    }
  },
};

export async function createCampaign(input: {
  name: string;
  description?: string;
  createdBy: number;
  agencyId: number;
}): Promise<Campaign & { agencyName: string }> {
  const agency = await getAgencyById(input.agencyId);
  if (!agency) throw new BadRequestError("Agency not found");

  const [result] = await db.insert(content).values({
    type: "campaign",
    parentId: null,
    title: input.name,
    body: input.description ?? null,
    createdBy: input.createdBy,
    agencyId: input.agencyId,
  });

  // insertId is always set for a successful AUTO_INCREMENT insert; re-select
  // so the response includes DB defaults (status, currentVersion, timestamps).
  const created = toCampaign(await workflow.loadContent(result.insertId, campaignWorkflow));
  return { ...created, agencyName: agency.name };
}

/**
 * List campaigns, each with its ad-progress aggregate (§3.2), scoped to what
 * the caller may see: a creator gets only their own, a reviewer only their
 * agency's, admin gets everything. Mirrors `workflow.assertCanRead`, applied
 * at the list level instead of per-row since filtering happens in the query.
 */
export async function listCampaigns(actor: Actor): Promise<CampaignWithAggregate[]> {
  const { role, agencyId } = await workflow.loadActor(db, actor);

  const conditions = [eq(content.type, "campaign")];
  if (role === "creator") {
    conditions.push(eq(content.createdBy, actor.id));
  } else if (role !== "admin") {
    if (agencyId === null) return [];
    conditions.push(eq(content.agencyId, agencyId));
  }

  const campaigns = await db
    .select({
      ...workflow.contentColumns,
      agencyName: agencies.name,
      createdByName: users.name,
      createdByEmail: users.email,
    })
    .from(content)
    .leftJoin(agencies, eq(content.agencyId, agencies.id))
    .leftJoin(users, eq(content.createdBy, users.id))
    .where(and(...conditions))
    .orderBy(asc(content.id));

  if (campaigns.length === 0) return [];

  // one query for every child ad, then group in memory — avoids N+1 across
  // the list view, which is the page most likely to grow.
  const ads = await db
    .select({
      parentId: content.parentId,
      status: content.status,
      updatedAt: content.updatedAt,
    })
    .from(content)
    .where(
      inArray(
        content.parentId,
        campaigns.map((c) => c.id)
      )
    );

  const adsByCampaign = new Map<
    number,
    { status: ContentStatus; updatedAt: Date | null }[]
  >();
  for (const ad of ads) {
    if (ad.parentId === null) continue;
    const bucket = adsByCampaign.get(ad.parentId) ?? [];
    bucket.push({ status: ad.status, updatedAt: ad.updatedAt });
    adsByCampaign.set(ad.parentId, bucket);
  }

  const lastDecisionByCampaign = await lastDecisionsByContentId(
    campaigns.map((c) => c.id)
  );

  return campaigns.map(({ agencyName, createdByName, createdByEmail, ...row }) => {
    const last = workflow.redactForRole(lastDecisionByCampaign.get(row.id), role);
    const campaignAds = adsByCampaign.get(row.id) ?? [];
    return {
      ...toCampaign(row),
      agencyName: agencyName ?? null,
      createdByName: createdByName ?? null,
      createdByEmail: createdByEmail ?? null,
      aggregate: aggregateStatus(campaignAds),
      lastAction: last?.action ?? null,
      lastComment: last?.comment ?? null,
      lastStage: last?.stage ?? null,
      changedSinceRejection:
        last?.action === "reject"
          ? changedSince(last.at, [{ updatedAt: row.updatedAt }, ...campaignAds])
          : false,
    };
  });
}

/** An ad as it appears embedded in a campaign's detail response. */
export type AdSummary = Omit<ContentRow, "parentId"> & {
  type: "ad";
  parentId: number;
  /** Latest approval-history action, without a per-ad history fetch.
   *  `lastComment` is redacted for anyone but the creator/admin when the
   *  action is marketing's own approve/reject — see `workflow.redactForRole`. */
  lastAction: ApprovalAction | null;
  lastComment: string | null;
  /** So a brand/compliance reviewer can see every ad's full creative — title,
   *  body, and media — from the one campaign-detail call, the same as a
   *  standalone `GET /ads/:id` would show. */
  media: MediaRow[];
};

interface LastDecision {
  action: ApprovalAction;
  comment: string | null;
  stage: Stage | null;
  at: Date | null;
}

/** Batch "what was the last thing that happened to each of these" lookup. */
async function lastDecisionsByContentId(
  ids: readonly number[]
): Promise<Map<number, LastDecision>> {
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({
      contentId: approvalHistory.contentId,
      action: approvalHistory.action,
      comment: approvalHistory.comment,
      stage: approvalHistory.stage,
      createdAt: approvalHistory.createdAt,
    })
    .from(approvalHistory)
    .where(inArray(approvalHistory.contentId, [...ids]))
    .orderBy(desc(approvalHistory.id));

  const map = new Map<number, LastDecision>();
  for (const row of rows) {
    if (!map.has(row.contentId)) {
      map.set(row.contentId, {
        action: row.action,
        comment: row.comment,
        stage: row.stage as Stage | null,
        at: row.createdAt,
      });
    }
  }
  return map;
}

/**
 * Campaign detail: the campaign, its ads, and the ad-progress aggregate.
 * `actor` gates the read the same way `listCampaigns` does (see
 * `workflow.assertCanRead`) — reading by id had no such check before.
 */
export async function getCampaignById(
  id: number,
  actor: Actor
): Promise<CampaignWithAggregate & { ads: AdSummary[] }> {
  const row = await workflow.loadContent(id, campaignWorkflow);
  await workflow.assertCanRead(db, row, actor, campaignWorkflow);
  const campaign = toCampaign(row);

  const adRows = await childAds(db, id);
  const adIds = adRows.map((a) => a.id);

  const [{ role }, agency, creator, lastDecisions, adMedia] = await Promise.all([
    workflow.loadActor(db, actor),
    getAgencyById(campaign.agencyId),
    db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, campaign.createdBy))
      .then((rows) => rows[0] ?? null),
    // One query covers the campaign's own last decision and every ad's.
    lastDecisionsByContentId([id, ...adIds]),
    adIds.length
      ? db
          .select()
          .from(media)
          .where(inArray(media.contentId, adIds))
          .orderBy(asc(media.position), asc(media.id))
      : Promise.resolve([] as MediaRow[]),
  ]);

  const mediaByAd = new Map<number, MediaRow[]>();
  for (const m of adMedia) {
    const bucket = mediaByAd.get(m.contentId) ?? [];
    bucket.push(m);
    mediaByAd.set(m.contentId, bucket);
  }

  // A reviewer's approve/reject comment reaches the creator only, never
  // another review stage — see `workflow.redactForRole`.
  const ads: AdSummary[] = adRows.map((ad) => {
    const last = workflow.redactForRole(lastDecisions.get(ad.id), role);
    return {
      ...ad,
      type: "ad" as const,
      parentId: ad.parentId!,
      lastAction: last?.action ?? null,
      lastComment: last?.comment ?? null,
      media: mediaByAd.get(ad.id) ?? [],
    };
  });

  const campaignLast = workflow.redactForRole(lastDecisions.get(id), role);

  return {
    ...campaign,
    ads,
    agencyName: agency?.name ?? null,
    createdByName: creator?.name ?? null,
    createdByEmail: creator?.email ?? null,
    aggregate: aggregateStatus(ads),
    lastAction: campaignLast?.action ?? null,
    lastComment: campaignLast?.comment ?? null,
    lastStage: campaignLast?.stage ?? null,
    changedSinceRejection:
      campaignLast?.action === "reject"
        ? changedSince(campaignLast.at, [{ updatedAt: campaign.updatedAt }, ...adRows])
        : false,
  };
}

export async function updateCampaign(input: {
  campaignId: number;
  title?: string;
  body?: string | null;
  expectedVersion?: number;
  actor: Actor;
}): Promise<Campaign> {
  return toCampaign(
    await workflow.updateContent({
      id: input.campaignId,
      title: input.title,
      body: input.body,
      expectedVersion: input.expectedVersion,
      actor: input.actor,
      config: campaignWorkflow,
    })
  );
}

/** DRAFT -> PENDING_BRAND_REVIEW, gated on every ad being approved. */
export async function submitCampaign(input: {
  campaignId: number;
  expectedVersion?: number;
  comment?: string;
  actor: Actor;
}): Promise<Campaign> {
  return toCampaign(
    await workflow.submitContent({
      id: input.campaignId,
      expectedVersion: input.expectedVersion,
      comment: input.comment,
      actor: input.actor,
      config: campaignWorkflow,
    })
  );
}

/** Brand or compliance decision, depending on the campaign's current stage. */
export async function decideCampaign(input: {
  campaignId: number;
  action: "approve" | "reject";
  expectedVersion?: number;
  comment?: string;
  actor: Actor;
}): Promise<Campaign> {
  return toCampaign(
    await workflow.decideContent({
      id: input.campaignId,
      action: input.action,
      expectedVersion: input.expectedVersion,
      comment: input.comment,
      actor: input.actor,
      config: campaignWorkflow,
    })
  );
}

export async function listCampaignHistory(campaignId: number, actor: Actor) {
  const row = await workflow.loadContent(campaignId, campaignWorkflow);
  await workflow.assertCanRead(db, row, actor, campaignWorkflow);
  return db
    .select()
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, campaignId))
    .orderBy(desc(approvalHistory.createdAt), desc(approvalHistory.id));
}

export async function listCampaignVersions(campaignId: number, actor: Actor) {
  const row = await workflow.loadContent(campaignId, campaignWorkflow);
  await workflow.assertCanRead(db, row, actor, campaignWorkflow);
  return db
    .select({
      id: contentVersions.id,
      versionNo: contentVersions.versionNo,
      title: contentVersions.title,
      payloadHash: contentVersions.payloadHash,
      createdAt: contentVersions.createdAt,
    })
    .from(contentVersions)
    .where(eq(contentVersions.contentId, campaignId))
    .orderBy(desc(contentVersions.versionNo));
}
