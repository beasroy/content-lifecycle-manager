// config/cookie.ts — single source of truth for the auth cookie's name and
// options. Both auth.controller.ts (sets/clears it) and
// middleware/authenticate.ts (reads it) need to agree on the name; clearing
// also needs the same httpOnly/secure/sameSite the cookie was set with, since
// browsers match on those attributes too, not just the name.

import { env } from "./env";

export const AUTH_COOKIE_NAME = "token";

export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
};

export const AUTH_COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // browser-side hint only; the JWT's own `exp` is what's enforced
