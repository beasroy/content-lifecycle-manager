import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import { removeMediaHandler } from "../controllers/ads.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

// DELETE /media/:id — removal is addressed by media id, not ad id, so it gets
// its own mount point (SPEC.md §4.1). The service still enforces that the
// owning ad is DRAFT and the caller owns it.
router.delete(
  "/:id",
  authenticate,
  requireRole("creator", "admin"),
  asyncHandler(removeMediaHandler)
);

export default router;
