import type { Request, Response } from "express";
import * as adsService from "../services/ads.service";
import {
  approveAdSchema,
  attachMediaSchema,
  listReviewQueueSchema,
  rejectAdSchema,
  submitAdSchema,
  updateAdSchema,
} from "../validators/ad.validators";
import { BadRequestError } from "../utils/errors";
import { parseId } from "./helpers";

/**
 * req.user is guaranteed by `authenticate`. Only the id is passed down — the
 * service re-reads role and agency from the DB so a long-lived token can't act
 * on stale privileges (see `Actor` in ads.service).
 */
function actorFrom(req: Request): adsService.Actor {
  return { id: req.user!.sub };
}

export async function getAdHandler(req: Request, res: Response) {
  const adId = parseId(req.params.id);
  // getAdById enforces the read scope (own / same agency / admin) and already
  // carries lastAction/lastComment, redacted per viewer role — resolve it
  // first so an unauthorized caller never triggers the media read either.
  const ad = await adsService.getAdById(adId, actorFrom(req));
  const media = await adsService.listMediaForAd(adId);
  return res.status(200).json({ ...ad, media });
}

export async function listReviewQueueHandler(req: Request, res: Response) {
  const parsed = listReviewQueueSchema.safeParse(req.query ?? {});
  if (!parsed.success) {
    throw new BadRequestError("status, if provided, must be a valid content status");
  }

  const items = await adsService.listReviewQueue({
    actor: actorFrom(req),
    status: parsed.data.status,
  });
  return res.status(200).json(items);
}

export async function updateAdHandler(req: Request, res: Response) {
  const parsed = updateAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "at least one of title (max 200 chars) or body must be provided"
    );
  }

  const ad = await adsService.updateAd({
    adId: parseId(req.params.id),
    title: parsed.data.title,
    body: parsed.data.body,
    expectedVersion: parsed.data.expectedVersion,
    actor: actorFrom(req),
  });

  return res.status(200).json(ad);
}

export async function submitAdHandler(req: Request, res: Response) {
  const parsed = submitAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "expectedVersion must be a positive integer if provided; comment must be a string if provided"
    );
  }

  const ad = await adsService.submitAd({
    adId: parseId(req.params.id),
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(ad);
}

export async function approveAdHandler(req: Request, res: Response) {
  const parsed = approveAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("expectedVersion must be a positive integer if provided");
  }

  const ad = await adsService.decideAd({
    adId: parseId(req.params.id),
    action: "approve",
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(ad);
}

export async function rejectAdHandler(req: Request, res: Response) {
  const parsed = rejectAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("comment is required when rejecting");
  }

  const ad = await adsService.decideAd({
    adId: parseId(req.params.id),
    action: "reject",
    expectedVersion: parsed.data.expectedVersion,
    comment: parsed.data.comment,
    actor: actorFrom(req),
  });

  return res.status(200).json(ad);
}

export async function reopenAdHandler(req: Request, res: Response) {
  const parsed = submitAdSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError("expectedVersion must be a positive integer if provided");
  }

  const ad = await adsService.reopenAd({
    adId: parseId(req.params.id),
    expectedVersion: parsed.data.expectedVersion,
    actor: actorFrom(req),
  });

  return res.status(200).json(ad);
}

export async function attachMediaHandler(req: Request, res: Response) {
  const parsed = attachMediaSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new BadRequestError(
      "type must be image|video and url must be a valid URL (max 500 chars)"
    );
  }

  const media = await adsService.attachMedia({
    adId: parseId(req.params.id),
    mediaType: parsed.data.type,
    url: parsed.data.url,
    position: parsed.data.position,
    actor: actorFrom(req),
  });

  return res.status(201).json(media);
}

export async function removeMediaHandler(req: Request, res: Response) {
  await adsService.removeMedia(parseId(req.params.id, "media id"), actorFrom(req));
  return res.status(204).send();
}

export async function removeAdHandler(req: Request, res: Response) {
  await adsService.removeAd(parseId(req.params.id), actorFrom(req));
  return res.status(204).send();
}

export async function listHistoryHandler(req: Request, res: Response) {
  const history = await adsService.listHistory(parseId(req.params.id), actorFrom(req));
  return res.status(200).json(history);
}

export async function listVersionsHandler(req: Request, res: Response) {
  const versions = await adsService.listVersions(parseId(req.params.id), actorFrom(req));
  return res.status(200).json(versions);
}

export async function getVersionHandler(req: Request, res: Response) {
  const version = await adsService.getVersion(
    parseId(req.params.id),
    parseId(req.params.versionNo, "version number"),
    actorFrom(req)
  );
  return res.status(200).json(version);
}
