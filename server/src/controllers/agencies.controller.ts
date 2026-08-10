import type { Request, Response } from "express";
import * as agenciesService from "../services/agencies.service";
import { createAgencySchema } from "../validators/agency.validators";

export async function listAgenciesHandler(_req: Request, res: Response) {
  const list = await agenciesService.listAgencies();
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
