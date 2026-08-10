import { api } from "./client";
import type { Agency, Paginated } from "../types";

export type ListAgenciesParams = {
  page?: number;
  limit?: number;
  /** prefix match on name, server-side */
  q?: string;
};

export function listAgencies(params: ListAgenciesParams = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return api<Paginated<Agency>>(`/agencies${qs ? `?${qs}` : ""}`);
}

export function createAgency(name: string) {
  return api<Agency>("/agencies", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}
