import { statusLabel, type ContentStatus } from "../types";
import type { ApprovalAction, ReviewStage } from "../types/content";

/** Distinct chips so Draft / Approved / pending stages read at a glance. */
const TONE: Record<ContentStatus, string> = {
  DRAFT: "bg-stone-200 text-stone-800 ring-1 ring-stone-300/80",
  PENDING_MARKETING_REVIEW: "bg-amber-400/90 text-amber-950 ring-1 ring-amber-500/40",
  PENDING_BRAND_REVIEW: "bg-sky-500 text-white ring-1 ring-sky-600/30",
  PENDING_COMPLIANCE_REVIEW: "bg-emerald-600 text-white ring-1 ring-emerald-700/30",
  APPROVED: "bg-teal text-white ring-1 ring-teal/40",
};

const CHIP =
  "inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold tracking-wide";

export function StatusBadge({ status }: Readonly<{ status: ContentStatus }>) {
  return <span className={`${CHIP} ${TONE[status]}`}>{statusLabel(status)}</span>;
}

/** Reject → DRAFT: surface as Reopen so creators know this needs a fix + resubmit. */
export function ReopenBadge() {
  return (
    <span className={`${CHIP} bg-danger text-white ring-1 ring-danger/40`}>Reopen</span>
  );
}

/**
 * Draft after a marketing (or package) reject — last gate decision was reject.
 * Once the creator edits and resubmits, `lastAction` moves on and this clears.
 * The server now computes `lastAction` alongside the row itself, so this is a
 * plain field comparison — no separate history fetch needed to answer it.
 */
export function isRejectedDraft(
  status: ContentStatus,
  lastAction: ApprovalAction | null | undefined
): boolean {
  return status === "DRAFT" && lastAction === "reject";
}

/** Status chip that swaps Draft → Reopen when the ad was sent back. */
export function AdStatusBadge({
  status,
  lastAction,
}: Readonly<{
  status: ContentStatus;
  lastAction?: ApprovalAction | null;
}>) {
  if (isRejectedDraft(status, lastAction)) return <ReopenBadge />;
  return <StatusBadge status={status} />;
}

/** "Rejected by Brand" / "Rejected by Compliance" — which stage sent a
 *  campaign back to DRAFT. The comment itself may or may not be visible
 *  (see `workflow.redactForRole` server-side) but which stage rejected it
 *  never is. */
export function rejectedByLabel(stage: ReviewStage | null | undefined): string {
  if (stage === "compliance") return "Rejected by Compliance";
  if (stage === "brand") return "Rejected by Brand";
  if (stage === "marketing") return "Rejected by Marketing";
  return "Rejected";
}

/** Chip form of `rejectedByLabel`, for list rows. */
export function RejectedByBadge({
  stage,
}: Readonly<{ stage: ReviewStage | null | undefined }>) {
  return (
    <span className={`${CHIP} bg-danger text-white ring-1 ring-danger/40`}>
      {rejectedByLabel(stage)}
    </span>
  );
}
