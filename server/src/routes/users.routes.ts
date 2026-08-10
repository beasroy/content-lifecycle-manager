import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requireRole } from "../middleware/requireRole";
import {
  createUserHandler,
  listUsersHandler,
  updateUserRoleHandler,
  updateUserAgencyHandler,
} from "../controllers/users.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

// Every route here is admin-only 
router.use(authenticate, requireRole("admin"));

router.get("/", asyncHandler(listUsersHandler));
router.post("/", asyncHandler(createUserHandler));
router.patch("/:id/role", asyncHandler(updateUserRoleHandler));
router.patch("/:id/agency", asyncHandler(updateUserAgencyHandler));

export default router;
