import { Router } from "express";
import authRoutes from "./auth.routes";
import usersRoutes from "./users.routes";
import campaignsRoutes from "./campaigns.routes";
import agenciesRoutes from "./agencies.routes";
import adsRoutes from "./ads.routes";
import mediaRoutes from "./media.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/campaigns", campaignsRoutes);
router.use("/agencies", agenciesRoutes);
router.use("/ads", adsRoutes);
router.use("/media", mediaRoutes);

export default router;
