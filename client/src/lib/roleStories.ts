import type { Role } from "../types";
import { DEMO_PASSWORD } from "./demoAccounts";

export type RoleStory = {
  role: Role;
  slug: string;
  label: string;
  navLabel: string;
  email: string;
  password: string;
  eyebrow: string;
  title: string;
  body: string;
  beats: string[];
  accent: string;
  wash: string;
};

/**
 * Copy + visual tokens for the role-aware login panel.
 * Demo emails match server seed (`npm run db:seed`).
 */
export const ROLE_STORIES: RoleStory[] = [
  {
    role: "creator",
    slug: "creator",
    label: "Creator",
    navLabel: "Login as Creator",
    email: "creator@x.com",
    password: DEMO_PASSWORD,
    eyebrow: "Authoring",
    title: "Build the package. Ship when every ad is ready.",
    body: "Draft campaigns, attach media, and submit ads for marketing QC. The campaign only moves forward when the whole set is approved.",
    beats: [
      "Create campaigns & ads in draft",
      "Attach image or video URLs",
      "Submit ads, then the full campaign",
    ],
    accent: "#1f6f5b",
    wash: "linear-gradient(145deg, #0d2a22 0%, #1f6f5b 48%, #3d8b6e 100%)",
  },
  {
    role: "marketing_reviewer",
    slug: "marketing",
    label: "Marketing",
    navLabel: "Login as Marketing",
    email: "marketing@x.com",
    password: DEMO_PASSWORD,
    eyebrow: "Ad QC",
    title: "Clear each ad once. Never rubber-stamp the package.",
    body: "You review individual ads — copy, creative, readiness — before brand and compliance ever see the assembled campaign.",
    beats: [
      "Inbox of ads awaiting marketing review",
      "Approve or reject with a required reason",
      "Agency-scoped — only your clients",
    ],
    accent: "#c45c26",
    wash: "linear-gradient(145deg, #2a1810 0%, #8a3d18 45%, #c45c26 100%)",
  },
  {
    role: "brand_reviewer",
    slug: "brand",
    label: "Brand",
    navLabel: "Login as Brand",
    email: "brand@x.com",
    password: DEMO_PASSWORD,
    eyebrow: "Campaign · stage 1",
    title: "Sign off the finished story, not every draft.",
    body: "Brand reviews the campaign package after marketing has cleared every ad — one editorial decision on the assembled work.",
    beats: [
      "See campaigns ready for brand review",
      "Approve into compliance, or bounce to draft",
      "Rejection comment reaches the creator",
    ],
    accent: "#2f5d8a",
    wash: "linear-gradient(145deg, #0f1c2a 0%, #1e4a6e 50%, #3a7ab0 100%)",
  },
  {
    role: "compliance_reviewer",
    slug: "compliance",
    label: "Compliance",
    navLabel: "Login as Compliance",
    email: "compliance@x.com",
    password: DEMO_PASSWORD,
    eyebrow: "Campaign · stage 2",
    title: "Final gate. Then the campaign is terminal.",
    body: "Compliance is the last signature. Approve and the campaign locks; reject and creators reopen only what needs fixing.",
    beats: [
      "Act only after brand approval",
      "Approve → terminal APPROVED",
      "Reject returns the package to draft",
    ],
    accent: "#3d5c4a",
    wash: "linear-gradient(145deg, #0e1a14 0%, #243d32 48%, #4a6b58 100%)",
  },
  {
    role: "admin",
    slug: "admin",
    label: "Admin",
    navLabel: "Login as Admin",
    email: "admin@x.com",
    password: DEMO_PASSWORD,
    eyebrow: "Operations",
    title: "People and agencies — not approvals.",
    body: "Admins create reviewer accounts, assign agencies, and keep the system running. Separation of duties: you never approve content.",
    beats: [
      "Create users & set roles",
      "Manage review agencies",
      "View everything — approve nothing",
    ],
    accent: "#10231c",
    wash: "linear-gradient(145deg, #07120e 0%, #10231c 40%, #2a4338 100%)",
  },
];

export function roleStoryFromSlug(slug: string | null | undefined): RoleStory {
  const found = ROLE_STORIES.find((s) => s.slug === slug || s.role === slug);
  return found ?? ROLE_STORIES[0];
}
