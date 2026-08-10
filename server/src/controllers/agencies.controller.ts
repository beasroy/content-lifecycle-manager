import type { Request, Response } from "express";
import * as agenciesService from "../services/agencies.service";
import { createAgencySchema } from "../validators/agency.validators";
import { paginationSchema } from "../validators/pagination.validators";
import { BadRequestError } from "../utils/errors";

export async function listAgenciesHandler(req: Request, res: Response) {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new BadRequestError(
      "page and limit must be positive integers (limit max 100)"
    );
  }

  const list = await agenciesService.listAgencies(parsed.data);
  return res.status(200).json(list);
}

export async function createAgencyHandler(req: Request, res: Response) {
  const parsed = createAgencySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "name is required (max 120 chars)" });
  }

  try {
    const agency = await agenciesService.createAgency(parsed.data);
    return res.status(201).json(agency);
  } catch (err) {
    if (err instanceof agenciesService.AgencyNameInUseError) {
      return res.status(400).json({ error: "Agency name already in use" });
    }
    throw err;
  }
}
