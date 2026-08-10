import { Router } from "express";
import {
  loginHandler,
  logoutHandler,
  meHandler,
  signupHandler,
} from "../controllers/auth.controller";
import { authenticate } from "../middleware/authenticate";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.post("/login", asyncHandler(loginHandler));
router.post("/signup", asyncHandler(signupHandler));
router.post("/logout", asyncHandler(logoutHandler));

// Session recovery for cookie-based clients: 401 when there's no valid cookie,
// which is how the SPA learns it's logged out.
router.get("/me", authenticate, asyncHandler(meHandler));

export default router;