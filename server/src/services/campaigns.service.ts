// Campaigns = the main content (SPEC.md §2.2). Two review steps: once every ad
// has cleared marketing, the assembled package goes to brand, then compliance.

import { asc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { approvalHistory, content, contentVersions } from "../db/schema";
import { desc } from "drizzle-orm";
import type { ContentStatus } from "../db/constants";
import { getAgencyById } from "./agencies.service";
import { BadRequestError, NotFoundError, UnprocessableError } from "../utils/errors";
import { fingerprintCampaign } from "../utils/fingerprint";
import * as workflow from "./workflow.service";
import type { Actor, ContentRow, Tx } from "./workflow.service";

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
  /** true when the campaign is eligible to be submitted for review */
  readyForReview: boolean;
  /** human-readable progress, e.g. "3/5 ads approved" */
  progress: string;
}

export interface CampaignWithAggregate extends Campaign {
  aggregate: CampaignAggregate;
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

  return {
    totalAds,
    approvedAds,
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
}): Promise<Campaign> {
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
  return toCampaign(await workflow.loadContent(result.insertId, campaignWorkflow));
}

/** List campaigns, each with its ad-progress aggregate (§3.2). */
export async function listCampaigns(): Promise<CampaignWithAggregate[]> {
  const campaigns = await db
    .select(workflow.contentColumns)
    .from(content)
    .where(eq(content.type, "campaign"))
    .orderBy(asc(content.id));

  if (campaigns.length === 0) return [];

  // one query for every child ad, then group in memory — avoids N+1 across
  // the list view, which is the page most likely to grow.
  const ads = await db
    .select({ parentId: content.parentId, status: content.status })
    .from(content)
    .where(
      inArray(
        content.parentId,
        campaigns.map((c) => c.id)
      )
    );

  const adsByCampaign = new Map<number, { status: ContentStatus }[]>();
  for (const ad of ads) {
    if (ad.parentId === null) continue;
    const bucket = adsByCampaign.get(ad.parentId) ?? [];
    bucket.push({ status: ad.status });
    adsByCampaign.set(ad.parentId, bucket);
  }

  return campaigns.map((row) => ({
    ...toCampaign(row),
    aggregate: aggregateStatus(adsByCampaign.get(row.id) ?? []),
  }));
}

/** Campaign detail: the campaign, its ads, and the ad-progress aggregate. */
export async function getCampaignById(
  id: number
): Promise<CampaignWithAggregate & { ads: unknown[] }> {
  const campaign = toCampaign(await workflow.loadContent(id, campaignWorkflow));
  const adRows = await childAds(db, id);

  const ads = adRows.map((ad) => ({ ...ad, type: "ad" as const, parentId: ad.parentId! }));

  return { ...campaign, ads, aggregate: aggregateStatus(ads) };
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
  actor: Actor;
}): Promise<Campaign> {
  return toCampaign(
    await workflow.submitContent({
      id: input.campaignId,
      expectedVersion: input.expectedVersion,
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

export async function listCampaignHistory(campaignId: number) {
  await workflow.loadContent(campaignId, campaignWorkflow);
  return db
    .select()
    .from(approvalHistory)
    .where(eq(approvalHistory.contentId, campaignId))
    .orderBy(desc(approvalHistory.createdAt), desc(approvalHistory.id));
}

export async function listCampaignVersions(campaignId: number) {
  await workflow.loadContent(campaignId, campaignWorkflow);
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
