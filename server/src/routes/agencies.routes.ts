import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import {
  createAgencyHandler,
  listAgenciesHandler,
} from "../controllers/agencies.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.use(authenticate);

// any authenticated role can list agencies (creators need this to populate
// the agency picker at campaign-creation time)
router.get("/", asyncHandler(listAgenciesHandler));

// creating agencies is a management action
router.post("/", requireRole("admin"), asyncHandler(createAgencyHandler));

export default router;
