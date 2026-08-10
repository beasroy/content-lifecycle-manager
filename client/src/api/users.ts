import { api } from "./client";
import type { AdminUser, Paginated, PublicUser, Role } from "../types";

export type ListUsersParams = {
  page?: number;
  limit?: number;
  q?: string;
  role?: Role;
};

function toQuery(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    // Skip empties so an blank search box doesn't send `q=` and get treated
    // as a filter that matches nothing.
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function listUsers(params: ListUsersParams = {}) {
  return api<Paginated<AdminUser>>(`/users${toQuery(params)}`);
}

export function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  agencyId?: number;
}) {
  return api<PublicUser>("/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateUserRole(id: number, role: Role) {
  return api<PublicUser>(`/users/${id}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export function updateUserAgency(id: number, agencyId: number) {
  return api<PublicUser>(`/users/${id}/agency`, {
    method: "PATCH",
    body: JSON.stringify({ agencyId }),
  });
}
