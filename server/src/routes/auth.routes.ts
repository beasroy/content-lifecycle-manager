import { Router } from "express";
import { loginHandler, logoutHandler, signupHandler } from "../controllers/auth.controller";
import { asyncHandler } from "../utils/asyncHandler";

const router = Router();

router.post("/login", asyncHandler(loginHandler));
router.post("/signup", asyncHandler(signupHandler));
router.post("/logout", asyncHandler(logoutHandler));

export default router;