import { z } from "zod";
import { ROLES, SIGNUP_ROLES, REVIEWER_ROLES } from "../db/constants";

export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

// brand_reviewer/compliance_reviewer must carry an agencyId (it's what routes
// review to them); creator/admin must not.
function requireAgencyIdForReviewers(
  data: { role: string; agencyId?: number },
  ctx: z.RefinementCtx
) {
  const isReviewer = (REVIEWER_ROLES as readonly string[]).includes(data.role);
  if (isReviewer && data.agencyId === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["agencyId"],
      message: "agencyId is required for brand_reviewer/compliance_reviewer",
    });
  }
  if (!isReviewer && data.agencyId !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["agencyId"],
      message: "agencyId is only valid for brand_reviewer/compliance_reviewer",
    });
  }
}

export const signupSchema = z
  .object({
    name: z.string().trim().min(1),
    email: z.email(),
    password: z.string().min(8),
    role: z.enum(SIGNUP_ROLES),
    agencyId: z.number().int().positive().optional(),
  })
  .superRefine(requireAgencyIdForReviewers);

export const createUserSchema = z
  .object({
    name: z.string().trim().min(1),
    email: z.email(),
    password: z.string().min(8),
    role: z.enum(ROLES),
    agencyId: z.number().int().positive().optional(),
  })
  .superRefine(requireAgencyIdForReviewers);

export const updateUserRoleSchema = z.object({
  role: z.enum(ROLES),
});

export const updateUserAgencySchema = z.object({
  agencyId: z.number().int().positive(),
});

/** Extra filters on GET /users, on top of the shared pagination params. */
export const listUsersQuerySchema = z.object({
  role: z.enum(ROLES).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type UpdateUserAgencyInput = z.infer<typeof updateUserAgencySchema>;
