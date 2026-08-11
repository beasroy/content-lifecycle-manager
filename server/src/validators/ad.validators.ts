import { z } from "zod";
import { CONTENT_STATUSES, MEDIA_TYPES } from "../db/constants";

export const createAdSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(65_535).optional(),
});


export const updateAdSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().max(65_535).nullable().optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine((data) => data.title !== undefined || data.body !== undefined, {
    message: "at least one of title or body must be provided",
  });

export const submitAdSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  // Required when resubmitting after a reject — enforced in workflow.service
  // (it knows whether the last action was a reject; the schema can't).
  comment: z.string().trim().max(65_535).optional(),
});

export const approveAdSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  comment: z.string().trim().max(65_535).optional(),
});

export const rejectAdSchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  comment: z.string().trim().min(1).max(65_535),
});

export const attachMediaSchema = z.object({
  type: z.enum(MEDIA_TYPES),
  url: z.string().trim().url().max(500),
  position: z.number().int().min(0).optional(),
});

export const listReviewQueueSchema = z.object({
  status: z.enum(CONTENT_STATUSES).optional(),
});

export type CreateAdInput = z.infer<typeof createAdSchema>;
export type UpdateAdInput = z.infer<typeof updateAdSchema>;
export type SubmitAdInput = z.infer<typeof submitAdSchema>;
export type ApproveAdInput = z.infer<typeof approveAdSchema>;
export type RejectAdInput = z.infer<typeof rejectAdSchema>;
export type AttachMediaInput = z.infer<typeof attachMediaSchema>;
export type ListReviewQueueInput = z.infer<typeof listReviewQueueSchema>;
