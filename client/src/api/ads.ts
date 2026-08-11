import { api } from "./client";
import type { Ad, AdDetail, AdQueueItem, ApprovalHistoryRow, Media } from "../types/content";
import type { ContentStatus, MediaType } from "../types";

export function getAd(id: number) {
  return api<AdDetail>(`/ads/${id}`);
}

/**
 * The marketing reviewer's queue: every ad in their agency, across all
 * statuses (optionally narrowed with `status`), in one call. Agency scoping
 * and the last-action lookup both happen server-side.
 */
export function listReviewQueue(status?: ContentStatus) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return api<AdQueueItem[]>(`/ads${qs}`);
}

export function listAdHistory(id: number) {
  return api<ApprovalHistoryRow[]>(`/ads/${id}/history`);
}

export function updateAd(
  id: number,
  input: {
    title?: string;
    body?: string | null;
    expectedVersion?: number;
  }
) {
  return api<Ad>(`/ads/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function submitAd(id: number, expectedVersion?: number) {
  return api<Ad>(`/ads/${id}/submit`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion }),
  });
}

export function reopenAd(id: number, expectedVersion?: number) {
  return api<Ad>(`/ads/${id}/reopen`, {
    method: "POST",
    body: JSON.stringify({ expectedVersion }),
  });
}

export function approveAd(
  id: number,
  input: { expectedVersion?: number; comment?: string } = {}
) {
  return api<Ad>(`/ads/${id}/approve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function rejectAd(
  id: number,
  input: { expectedVersion?: number; comment: string }
) {
  return api<Ad>(`/ads/${id}/reject`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function attachMedia(
  adId: number,
  input: { type: MediaType; url: string; position?: number }
) {
  return api<Media>(`/ads/${adId}/media`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteMedia(mediaId: number) {
  return api<void>(`/media/${mediaId}`, { method: "DELETE" });
}

/** Permanently remove an ad from its campaign — DRAFT only. */
export function removeAd(id: number) {
  return api<void>(`/ads/${id}`, { method: "DELETE" });
}
