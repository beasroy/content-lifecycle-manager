import { z } from "zod";

export const DEFAULT_PAGE_SIZE = 20;
/**
 * Hard ceiling on `limit`. Without it a caller could ask for a million rows and
 * turn one request into an outage — the cap is the cheapest protection there is.
 */
export const MAX_PAGE_SIZE = 100;

/** Query params arrive as strings, so coerce before validating. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  /** free-text search; empty string is treated as "no filter" */
  q: z.string().trim().max(190).optional(),
});

export type PaginationInput = z.infer<typeof paginationSchema>;

/** The envelope every list endpoint returns. */
export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  /** convenience for clients so they don't recompute the ceiling division */
  totalPages: number;
}

export function paginated<T>(
  data: T[],
  total: number,
  { page, limit }: { page: number; limit: number }
): Paginated<T> {
  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
