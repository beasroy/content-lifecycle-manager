export const ROLES = [
  "admin",
  "creator",
  // reviews individual ads (sub-content) — one step, before the campaign
  // package goes to brand/compliance
  "marketing_reviewer",
  "brand_reviewer",
  "compliance_reviewer",
] as const;
export type Role = (typeof ROLES)[number];


// roles that review content and are routed by agency (users.agency_id /
// content.agency_id) — creator/admin are never agency-scoped
export const REVIEWER_ROLES = [
  "marketing_reviewer",
  "brand_reviewer",
  "compliance_reviewer",
] as const;
export type ReviewerRole = (typeof REVIEWER_ROLES)[number];

export const SIGNUP_ROLES = ["creator"] as const;
export type SignupRole = (typeof SIGNUP_ROLES)[number];


export const CONTENT_TYPES = ["campaign", "ad"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];


// Shared by both content types, but each type only ever visits a subset:
// ads    → DRAFT, PENDING_MARKETING_REVIEW, APPROVED           (one review step)
// campaigns → DRAFT, PENDING_BRAND_REVIEW,
//             PENDING_COMPLIANCE_REVIEW, APPROVED               (two review steps)
export const CONTENT_STATUSES = [
  "DRAFT",
  "PENDING_MARKETING_REVIEW",
  "PENDING_BRAND_REVIEW",
  "PENDING_COMPLIANCE_REVIEW",
  "APPROVED",
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

// `reopen` un-approves an ad so it can be fixed after a campaign-level
// reviewer objects to it — permitted only while the parent campaign is still
// DRAFT, so an APPROVED campaign stays genuinely terminal.
export const APPROVAL_ACTIONS = ["submit", "approve", "reject", "reopen"] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];


export const MEDIA_TYPES = ["image", "video"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const MEDIA_STATUSES = ["ready", "pending_upload"] as const; 
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
