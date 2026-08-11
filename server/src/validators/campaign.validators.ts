import { z } from "zod";

export const createCampaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(65_535).optional(),
  // the agency (and thus its brand_reviewer/compliance_reviewer members)
  // routed to review this campaign and every ad created under it
  agencyId: z.number().int().positive(),
});

// Campaign edits mirror ad edits: at least one field, empty PATCH is a 400.
export const updateCampaignSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(65_535).nullable().optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: "at least one of name or description must be provided",
  });

// Every submit — first time or a resubmit — must say what was built or
// changed. It's the one note that's allowed to reach whichever reviewer
// looks at this next (see workflow.redactForRole); a reviewer's own
// approve/reject comment never does.
export const submitCampaignSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  comment: z.string().trim().min(1).max(65_535),
});

export const approveCampaignSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  comment: z.string().trim().max(65_535).optional(),
});

// reject requires a reason — the audit log has to record *why* a package was
// bounced back, since that's what tells the creator what to fix.
export const rejectCampaignSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  comment: z.string().trim().min(1).max(65_535),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
export type SubmitCampaignInput = z.infer<typeof submitCampaignSchema>;
export type ApproveCampaignInput = z.infer<typeof approveCampaignSchema>;
export type RejectCampaignInput = z.infer<typeof rejectCampaignSchema>;
