import type { Request, Response } from "express";
import * as campaignsService from "../services/campaigns.service";
import * as adsService from "../services/ads.service";
import {
  approveCampaignSchema,
  createCampaignSchema,
  rejectCampaignSchema,
  submitCampaignSchema,
  updateCampaignSchema,
} from "../validators/campaign.validators";
import { createAdSchema } from "../validators/ad.validators";
import { BadRequestError } from "../utils/errors";
import { parseId } from "./helpers";
import type { Actor } from "../services/workflow.service";

/**
 * req.user is guaranteed by `authenticate`. Only the id is passed down — the
 * service re-reads role and agency from the DB so a long-lived token can't act
 * on stale privileges (see `Actor` in workflow.service).
 */
function actorFrom(req: Request): Actor {
  return { id: req.user!.sub };
}

export async function createCampaignHandler(req: Request, res: Response) {
  const parsed = createCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "name is required (max 200 chars); agencyId is required; description is optional"
    );
  }

  const campaign = await campaignsService.createCampaign({
    name: parsed.data.name,
    description: parsed.data.description,
    agencyId: parsed.data.agencyId,
    createdBy: req.user!.sub,
  });

  return res.status(201).json(campaign);
}

export async function listCampaignsHandler(req: Request, res: Response) {
  const campaigns = await campaignsService.listCampaigns(actorFrom(req));
  return res.status(200).json(campaigns);
}

export async function getCampaignHandler(req: Request, res: Response) {
  const campaign = await campaignsService.getCampaignById(
    parseId(req.params.id),
    actorFrom(req)
  );
  return res.status(200).json(campaign);
}

export async function updateCampaignHandler(req: Request, res: Response) {
  const parsed = updateCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "at least one of name (max 200 chars) or description must be provided"
    );
  }

  const campaign = await campaignsService.updateCampaign({
    campaignId: parseId(req.params.id),
    title: parsed.data.name,
    body: parsed.data.description,
    expectedVersion: parsed.data.expectedVersion,
    actor: actorFrom(req),
  });

  return res.status(200).json(campaign);
}

export async function submitCampaignHandler(req: Request, res: Response) {
  const parsed = submitCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "comment is required (what you built or changed); expectedVersion must be a positive integer if provided"
    );
  }

  const campaign = await campaignsService.submitCampaign({
    campaignId: parseId(req.params.id),
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(campaign);
}

export async function approveCampaignHandler(req: Request, res: Response) {
  const parsed = approveCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("expectedVersion must be a positive integer if provided");
  }

  const campaign = await campaignsService.decideCampaign({
    campaignId: parseId(req.params.id),
    action: "approve",
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(campaign);
}

export async function rejectCampaignHandler(req: Request, res: Response) {
  const parsed = rejectCampaignSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("comment is required when rejecting");
  }

  const campaign = await campaignsService.decideCampaign({
    campaignId: parseId(req.params.id),
    action: "reject",
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(campaign);
}

export async function listCampaignHistoryHandler(req: Request, res: Response) {
  const history = await campaignsService.listCampaignHistory(
    parseId(req.params.id),
    actorFrom(req)
  );
  return res.status(200).json(history);
}

export async function listCampaignVersionsHandler(req: Request, res: Response) {
  const versions = await campaignsService.listCampaignVersions(
    parseId(req.params.id),
    actorFrom(req)
  );
  return res.status(200).json(versions);
}

export async function createAdHandler(req: Request, res: Response) {
  const parsed = createAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("title is required (max 200 chars); body is optional");
  }

  const ad = await adsService.createAd({
    campaignId: parseId(req.params.id),
    title: parsed.data.title,
    body: parsed.data.body,
    actor: actorFrom(req),
  });

  // A freshly created ad has no approval-history rows yet, so lastAction and
  // lastComment are trivially null — keeps this response shape-compatible
  // with every other place an Ad is returned.
  return res.status(201).json({ ...ad, lastAction: null, lastComment: null });
}
