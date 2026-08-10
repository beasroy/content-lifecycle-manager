import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { createCampaignHandler } from "../controllers/campaigns.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.post(
  "/",
  authenticate,
  requireRole("creator", "admin"),
  asyncHandler(createCampaignHandler)
);

export default router;
