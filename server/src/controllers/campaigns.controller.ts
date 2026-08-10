import type { Request, Response } from "express";
import * as campaignsService from "../services/campaigns.service";
import { createCampaignSchema } from "../validators/campaign.validators";

export async function createCampaignHandler(req: Request, res: Response) {
  const parsed = createCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error:
        "name is required (max 200 chars); agencyId is required; description is optional",
    });
  }

  // authenticate + requireRole("creator", "admin") guarantee req.user
  try {
    const campaign = await campaignsService.createCampaign({
      name: parsed.data.name,
      description: parsed.data.description,
      agencyId: parsed.data.agencyId,
      createdBy: req.user!.sub,
    });
    return res.status(201).json(campaign);
  } catch (err) {
    if (err instanceof campaignsService.AgencyNotFoundError) {
      return res.status(400).json({ error: "Agency not found" });
    }
    throw err;
  }
}
