import { api } from "./client";
import type { Campaign, CampaignDetail } from "../types/content";

export function listCampaigns() {
  return api<Campaign[]>("/campaigns");
}

export function getCampaign(id: number) {
  return api<CampaignDetail>(`/campaigns/${id}`);
}

export function createCampaign(input: {
  name: string;
  description?: string;
  agencyId: number;
}) {
  return api<Omit<Campaign, "aggregate">>("/campaigns", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateCampaign(
  id: number,
  input: {
    name?: string;
    description?: string | null;
    expectedVersion?: number;
  }
) {
  return api<Omit<Campaign, "aggregate">>(`/campaigns/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** `comment` (what was built or changed) is required on every submit, first
 *  time or a resubmit — it's what the next reviewer sees. */
export function submitCampaign(id: number, comment: string, expectedVersion?: number) {
  return api<Omit<Campaign, "aggregate">>(`/campaigns/${id}/submit`, {
    method: "POST",
    body: JSON.stringify({ comment, expectedVersion }),
  });
}

export function approveCampaign(
  id: number,
  input: { expectedVersion?: number; comment?: string } = {}
) {
  return api<Omit<Campaign, "aggregate">>(`/campaigns/${id}/approve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function rejectCampaign(
  id: number,
  input: { expectedVersion?: number; comment: string }
) {
  return api<Omit<Campaign, "aggregate">>(`/campaigns/${id}/reject`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createAd(
  campaignId: number,
  input: { title: string; body?: string }
) {
  return api<import("../types/content").Ad>(`/campaigns/${campaignId}/ads`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
