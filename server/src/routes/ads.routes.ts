import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import {
  approveAdHandler,
  attachMediaHandler,
  getAdHandler,
  getVersionHandler,
  listHistoryHandler,
  listReviewQueueHandler,
  listVersionsHandler,
  rejectAdHandler,
  removeAdHandler,
  reopenAdHandler,
  submitAdHandler,
  updateAdHandler,
} from "../controllers/ads.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.use(authenticate);

// The marketing reviewer's queue — every ad in their agency, across all
// statuses, in one call. Agency scoping happens inside the service (see
// listReviewQueue); admin may also call it to see everything.
router.get(
  "/",
  requireRole("marketing_reviewer", "admin"),
  asyncHandler(listReviewQueueHandler)
);

// Reads: any authenticated role may request a specific id, but the service
// scopes what comes back — creator's own, reviewer's own agency, admin all.
router.get("/:id", asyncHandler(getAdHandler));
router.get("/:id/history", asyncHandler(listHistoryHandler));
router.get("/:id/versions", asyncHandler(listVersionsHandler));
router.get("/:id/versions/:versionNo", asyncHandler(getVersionHandler));

// Authoring: creator (ownership re-checked in the service), admin as the
// management role. Editing is refused outside DRAFT by the service.
router.patch("/:id", requireRole("creator", "admin"), asyncHandler(updateAdHandler));
router.post("/:id/media", requireRole("creator", "admin"), asyncHandler(attachMediaHandler));
router.post("/:id/submit", requireRole("creator", "admin"), asyncHandler(submitAdHandler));

// Re-open an APPROVED ad so it can be fixed after a campaign-level reviewer
// objects to it — the service refuses unless the parent campaign is DRAFT.
router.post("/:id/reopen", requireRole("creator", "admin"), asyncHandler(reopenAdHandler));

// Permanently remove an ad from its campaign — DRAFT only (which, per
// reopen's own precondition, also means the parent campaign is DRAFT
router.delete("/:id", requireRole("creator", "admin"), asyncHandler(removeAdHandler));

// Ads are reviewed in ONE step, by marketing. Brand and compliance review the
// assembled campaign instead (SPEC.md §1) — they are not accepted here, and
// neither is admin.
router.post(
  "/:id/approve",
  requireRole("marketing_reviewer"),
  asyncHandler(approveAdHandler)
);
router.post(
  "/:id/reject",
  requireRole("marketing_reviewer"),
  asyncHandler(rejectAdHandler)
);

export default router;
