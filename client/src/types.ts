export const ROLES = [
  "admin",
  "creator",
  "marketing_reviewer",
  "brand_reviewer",
  "compliance_reviewer",
] as const;

export type Role = (typeof ROLES)[number];

export const REVIEWER_ROLES = [
  "marketing_reviewer",
  "brand_reviewer",
  "compliance_reviewer",
] as const;

export type ReviewerRole = (typeof REVIEWER_ROLES)[number];

export function isReviewerRole(role: Role): role is ReviewerRole {
  return (REVIEWER_ROLES as readonly string[]).includes(role);
}

export type PublicUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
  agencyId: number | null;
};

/**
 * A user as the admin list returns them — the agency *name* is joined in
 * server-side. Resolving it client-side from a separate agency list would break
 * as soon as agencies are paginated: any agency outside the current page would
 * render as "Agency #57" instead of its name.
 */
export type AdminUser = PublicUser & {
  agencyName: string | null;
};

/** Envelope returned by every paginated list endpoint. */
export type Paginated<T> = {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type Agency = {
  id: number;
  name: string;
  createdAt: string | null;
};

export type AuthResponse = {
  token: string;
  user: PublicUser;
};

export function roleLabel(role: Role): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "creator":
      return "Creator";
    case "marketing_reviewer":
      return "Marketing";
    case "brand_reviewer":
      return "Brand";
    case "compliance_reviewer":
      return "Compliance";
  }
}
