export const ROLES = [
  "admin",
  "creator",
  "brand_reviewer",
  "compliance_reviewer",
] as const;
export type Role = (typeof ROLES)[number];


// roles that review content and are routed by agency (users.agency_id /
// content.agency_id) — creator/admin are never agency-scoped
export const REVIEWER_ROLES = ["brand_reviewer", "compliance_reviewer"] as const;
export type ReviewerRole = (typeof REVIEWER_ROLES)[number];

// Roles a caller may self-assign via POST /auth/signup. REVIEWER_ROLES are
// deliberately excluded: they carry real agency-scoped approve/reject power,
// and self-signup has no way to verify a claimed agency affiliation — an
// unverified signup could self-assign as reviewer for an agency it has
// nothing to do with. Reviewer accounts are created by an admin instead
// (POST /users, which already requires agencyId).
//
// SEAM: to open reviewer self-signup later without redesigning this, add an
// invite-token flow — admin issues a single-use token scoped to {agencyId,
// role}, POST /auth/signup accepts a `token` instead of a free-choice role,
// and the token (not the caller) determines role + agencyId. At that point
// REVIEWER_ROLES would move into a token-gated signup path, not this list.
export const SIGNUP_ROLES = ["creator"] as const;
export type SignupRole = (typeof SIGNUP_ROLES)[number];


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
