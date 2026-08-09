export const ROLES = [
  "admin",
  "creator",
  "brand_reviewer",
  "compliance_reviewer",
] as const;
export type Role = (typeof ROLES)[number];


export const SIGNUP_ROLES = ROLES.filter((role) => role !== "admin");
export type SignupRole = Exclude<Role, "admin">;


export const CONTENT_TYPES = ["campaign", "ad"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];


export const CONTENT_STATUSES = [
  "DRAFT",
  "PENDING_BRAND_REVIEW",
  "PENDING_COMPLIANCE_REVIEW",
  "APPROVED",
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const APPROVAL_ACTIONS = ["submit", "approve", "reject"] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];


export const MEDIA_TYPES = ["image", "video"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const MEDIA_STATUSES = ["ready", "pending_upload"] as const; 
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
