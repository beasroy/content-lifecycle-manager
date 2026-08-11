import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import {
  approveCampaignHandler,
  createAdHandler,
  createCampaignHandler,
  getCampaignHandler,
  listCampaignHistoryHandler,
  listCampaignVersionsHandler,
  listCampaignsHandler,
  rejectCampaignHandler,
  submitCampaignHandler,
  updateCampaignHandler,
} from "../controllers/campaigns.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.use(authenticate);

// Reads: any authenticated role may call these, but the service scopes what
// comes back — creator's own campaigns, reviewer's own agency, admin all
// (see `workflow.assertCanRead`). Both include the ad-progress aggregate (§3.2).
router.get("/", asyncHandler(listCampaignsHandler));
router.get("/:id", asyncHandler(getCampaignHandler));
router.get("/:id/history", asyncHandler(listCampaignHistoryHandler));
router.get("/:id/versions", asyncHandler(listCampaignVersionsHandler));

// Authoring. Adding an ad is refused unless the campaign is DRAFT — once it is
// submitted the package is frozen, so reviewers decide on exactly what they saw.
router.post("/", requireRole("creator", "admin"), asyncHandler(createCampaignHandler));
router.post("/:id/ads", requireRole("creator", "admin"), asyncHandler(createAdHandler));
router.patch("/:id", requireRole("creator", "admin"), asyncHandler(updateCampaignHandler));
router.post(
  "/:id/submit",
  requireRole("creator", "admin"),
  asyncHandler(submitCampaignHandler)
);

// Campaigns are reviewed in TWO steps. Tier 1 lets both roles through; the
// transition table decides which is valid for the current stage and whether
// they're in the right agency (§1a, §1b). Admin is deliberately absent.
router.post(
  "/:id/approve",
  requireRole("brand_reviewer", "compliance_reviewer"),
  asyncHandler(approveCampaignHandler)
);
router.post(
  "/:id/reject",
  requireRole("brand_reviewer", "compliance_reviewer"),
  asyncHandler(rejectCampaignHandler)
);

export default router;
