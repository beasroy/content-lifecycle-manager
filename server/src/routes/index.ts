import { Router } from "express";
import authRoutes from "./auth.routes";
import usersRoutes from "./users.routes";
import campaignsRoutes from "./campaigns.routes";
import agenciesRoutes from "./agencies.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/campaigns", campaignsRoutes);
router.use("/agencies", agenciesRoutes);

export default router;
