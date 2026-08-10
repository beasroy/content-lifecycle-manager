import { z } from "zod";

export const createCampaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(65_535).optional(),
  // the agency (and thus its brand_reviewer/compliance_reviewer members)
  // routed to review this campaign and every ad created under it
  agencyId: z.number().int().positive(),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
