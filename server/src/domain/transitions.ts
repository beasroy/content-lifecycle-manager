
// Two review tracks, because reviewing every ad *and* the assembled campaign
// with the same two reviewers means each of them signs off the same work twice:
//
//   ad       DRAFT → PENDING_MARKETING_REVIEW → APPROVED        (one step)
//   campaign DRAFT → PENDING_BRAND_REVIEW
//                  → PENDING_COMPLIANCE_REVIEW → APPROVED       (two steps)
//
// Marketing does per-ad QC; brand and compliance sign off the finished package
// once. A campaign can only be submitted when every one of its ads has cleared
// marketing 

import type {
  ApprovalAction,
  ContentStatus,
  ContentType,
  Role,
} from "../db/constants";
import { ForbiddenError, UnprocessableError } from "../utils/errors";

/** Which review stage a pending state represents; null for non-review actions. */
export type Stage = "marketing" | "brand" | "compliance";

interface TransitionRule {
  readonly type: ContentType;
  readonly from: ContentStatus;
  readonly action: ApprovalAction;
  readonly requiredRole: Role;
  readonly to: ContentStatus;
  readonly stage: Stage | null;
  /** reject must carry a reason; submit/approve need not. */
  readonly requiresComment: boolean;
}

// Any (type, state, action, role) combination absent from this table is
// rejected. Admin appears nowhere, which *is* the separation-of-duties
// guarantee : no single role can clear more than one gate.
const TRANSITIONS: readonly TransitionRule[] = [
  // -- ads: one review step (marketing) -------------------------------------
  {
    type: "ad",
    from: "DRAFT",
    action: "submit",
    requiredRole: "creator",
    to: "PENDING_MARKETING_REVIEW",
    stage: null,
    requiresComment: false,
  },
  {
    type: "ad",
    from: "PENDING_MARKETING_REVIEW",
    action: "approve",
    requiredRole: "marketing_reviewer",
    to: "APPROVED",
    stage: "marketing",
    requiresComment: false,
  },
  {
    type: "ad",
    from: "PENDING_MARKETING_REVIEW",
    action: "reject",
    requiredRole: "marketing_reviewer",
    to: "DRAFT",
    stage: "marketing",
    requiresComment: true,
  },
  // An APPROVED ad can be re-opened for editing, but *only* while its parent
  // campaign is still DRAFT — that precondition is enforced in the service,
  // and it's what keeps an APPROVED campaign genuinely terminal. Without this
  // there'd be no way to fix an ad that a campaign-level reviewer objects to.
  {
    type: "ad",
    from: "APPROVED",
    action: "reopen",
    requiredRole: "creator",
    to: "DRAFT",
    stage: null,
    requiresComment: false,
  },

  // -- campaigns: two review steps (brand → compliance) ---------------------
  {
    type: "campaign",
    from: "DRAFT",
    action: "submit",
    requiredRole: "creator",
    to: "PENDING_BRAND_REVIEW",
    stage: null,
    requiresComment: false,
  },
  {
    type: "campaign",
    from: "PENDING_BRAND_REVIEW",
    action: "approve",
    requiredRole: "brand_reviewer",
    to: "PENDING_COMPLIANCE_REVIEW",
    stage: "brand",
    requiresComment: false,
  },
  {
    type: "campaign",
    from: "PENDING_BRAND_REVIEW",
    action: "reject",
    requiredRole: "brand_reviewer",
    to: "DRAFT",
    stage: "brand",
    requiresComment: true,
  },
  {
    type: "campaign",
    from: "PENDING_COMPLIANCE_REVIEW",
    action: "approve",
    requiredRole: "compliance_reviewer",
    to: "APPROVED",
    stage: "compliance",
    requiresComment: false,
  },
  {
    type: "campaign",
    from: "PENDING_COMPLIANCE_REVIEW",
    action: "reject",
    requiredRole: "compliance_reviewer",
    to: "DRAFT",
    stage: "compliance",
    requiresComment: true,
  },
  // APPROVED is terminal for a campaign: no rule leaves it, so every action
  // from there is 422 — and since an ad can only be reopened while its parent
  // campaign is DRAFT, nothing underneath it can be touched either.
];

export interface TransitionActor {
  role: Role;
  /** set only for reviewer roles; null for creator/admin */
  agencyId: number | null;
}

export interface TransitionOutcome {
  to: ContentStatus;
  stage: Stage | null;
}

/**
 * Resolve `(type, currentState, action, actor)` against the transition table.
 *
 * Returns the next state + stage, or throws the error the API contract
 * assigns to that failure:
 *
 * - `422` the action is invalid from this state for anyone (e.g. approving an
 *   APPROVED campaign, or submitting something already under review)
 * - `403` the action is valid from this state, but not for this actor's role,
 *   or not for a reviewer outside the content's agency
 *
 * The 422-before-403 order matters: "you can't do that here" is a property of
 * the content, and answering it first avoids leaking whose role would have
 * worked to a caller who was never going to be allowed to act.
 */
export function resolve(
  type: ContentType,
  currentState: ContentStatus,
  action: ApprovalAction,
  actor: TransitionActor,
  contentAgencyId: number
): TransitionOutcome {
  const validFromState = TRANSITIONS.filter(
    (rule) =>
      rule.type === type && rule.from === currentState && rule.action === action
  );

  if (validFromState.length === 0) {
    throw new UnprocessableError(
      `Cannot ${action} a ${type} in state ${currentState}`
    );
  }

  const rule = validFromState.find((r) => r.requiredRole === actor.role);
  if (!rule) {
    throw new ForbiddenError(
      `Role ${actor.role} may not ${action} a ${type} in state ${currentState}`
    );
  }

  // Agency scoping applies to reviewer decisions only — a creator
  // submitting or reopening their own draft is not agency-scoped (their
  // agencyId is null).
  if (rule.stage !== null && actor.agencyId !== contentAgencyId) {
    throw new ForbiddenError(
      "Reviewer is not assigned to the agency that reviews this content"
    );
  }

  return { to: rule.to, stage: rule.stage };
}

/** Whether a reject-style action needs a comment. */
export function requiresComment(
  type: ContentType,
  currentState: ContentStatus,
  action: ApprovalAction
): boolean {
  return TRANSITIONS.some(
    (rule) =>
      rule.type === type &&
      rule.from === currentState &&
      rule.action === action &&
      rule.requiresComment
  );
}

/** Editing (PATCH) and media mutation are allowed only in DRAFT. */
export function isEditable(status: ContentStatus): boolean {
  return status === "DRAFT";
}
