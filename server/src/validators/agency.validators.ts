import { z } from "zod";

export const createAgencySchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export type CreateAgencyInput = z.infer<typeof createAgencySchema>;
