import { api } from "./client";
import type { AuthResponse, PublicUser } from "../types";

export function login(email: string, password: string) {
  return api<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

/**
 * Self-service signup is creator-only — the API rejects any other role, since
 * reviewer accounts carry agency-scoped approve/reject power that an open
 * endpoint can't verify. Reviewers and admins are created by an admin.
 */
export function signup(input: { name: string; email: string; password: string }) {
  return api<AuthResponse>("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ ...input, role: "creator" }),
  });
}

export function logout() {
  return api<{ message: string }>("/auth/logout", { method: "POST" });
}

/** Recover the session from the httpOnly cookie. 401 when not logged in. */
export function me() {
  return api<{ user: PublicUser }>("/auth/me");
}
