import type { ContentStatus, MediaType } from "../types";

export type CampaignAggregate = {
  totalAds: number;
  approvedAds: number;
  /** Ads currently PENDING_MARKETING_REVIEW — distinct from "not approved
   *  yet", which also covers ads still sitting untouched in DRAFT. */
  pendingMarketingAds: number;
  readyForReview: boolean;
  progress: string;
};

export type ApprovalAction = "submit" | "approve" | "reject" | "reopen";
export type ReviewStage = "marketing" | "brand" | "compliance";

export type Campaign = {
  id: number;
  type: "campaign";
  title: string;
  body: string | null;
  status: ContentStatus;
  currentVersion: number;
  createdBy: number;
  agencyId: number;
  /** Joined server-side on list/detail */
  agencyName: string | null;
  /** Joined server-side on list/detail only — who created this campaign.
   *  Mainly for admin's cross-agency view, where campaigns from many
   *  different creators are mixed into one list. */
  createdByName?: string | null;
  createdByEmail?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  aggregate: CampaignAggregate;
  /** Present on list/detail responses only (not on plain update/submit/decide
   *  responses). `lastComment` is only ever populated for the creator/admin
   *  when the action was a reviewer decision — a reviewer's feedback reaches
   *  the creator, never a different review stage. */
  lastAction?: ApprovalAction | null;
  lastComment?: string | null;
  lastStage?: ReviewStage | null;
  /** Only meaningful when `lastAction === "reject"`: has the campaign or any
   *  of its ads actually changed since that rejection? `aggregate.readyForReview`
   *  alone can't distinguish "the creator fixed it" from "nothing has
   *  happened since it bounced back" — this can. */
  changedSinceRejection?: boolean;
};

export type Ad = {
  id: number;
  type: "ad";
  parentId: number;
  title: string;
  body: string | null;
  status: ContentStatus;
  currentVersion: number;
  createdBy: number;
  agencyId: number;
  createdAt: string | null;
  updatedAt: string | null;
  /** Present on list/detail responses only. Same creator-only redaction rule
   *  as `Campaign.lastComment` — see there. */
  lastAction?: ApprovalAction | null;
  lastComment?: string | null;
};

export type CampaignDetail = Campaign & {
  /** Every ad's full creative (title/body/media), not just its status — a
   *  brand/compliance reviewer needs to see everything in the package. */
  ads: AdDetail[];
};

export type Media = {
  id: number;
  contentId: number;
  mediaType: MediaType;
  url: string;
  storageKey: string | null;
  status: string;
  position: number;
  createdAt: string | null;
};

export type AdDetail = Ad & {
  media: Media[];
};

/** One item in the marketing reviewer's queue (`GET /ads`) — an ad plus just
 *  enough campaign + audit context to render the inbox without extra calls. */
export type AdQueueItem = Ad & {
  campaignTitle: string;
  agencyName: string | null;
};

export type ApprovalHistoryRow = {
  id: number;
  contentId: number;
  actorId: number;
  action: ApprovalAction;
  fromState: string;
  toState: string;
  stage: string | null;
  comment: string | null;
  createdAt: string | null;
};
