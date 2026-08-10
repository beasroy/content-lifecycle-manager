import { BadRequestError } from "../utils/errors";

/**
 * Parse a positive integer route param, or 400.
 *
 * A non-numeric `:id` is a malformed request, not a missing resource — so it
 *'s 400 rather than 404, and it never reaches the DB as NaN.
 */
export function parseId(raw: string | undefined, name = "id"): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new BadRequestError(`Invalid ${name}`);
  }
  return value;
}
