import type { Request, Response } from "express";
import * as authService from "../services/auth.service";
import { loginSchema, signupSchema } from "../validators/auth.validators";
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME, AUTH_COOKIE_OPTIONS } from "../config/cookie";

function setAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
}

export async function loginHandler(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "email and password are required" });
  }

  const { email, password } = parsed.data;

  try {
    const { token, user } = await authService.login(email, password);
    setAuthCookie(res, token);
    return res.status(200).json({ token, user });
  } catch (err) {
    if (err instanceof authService.InvalidCredentialsError) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    throw err;
  }
}

export async function signupHandler(req: Request, res: Response) {
  const parsed = signupSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error:
        "name, email, password (min 8 chars), and role are required; self-signup only " +
        "supports role: 'creator' — brand_reviewer/compliance_reviewer accounts are " +
        "created by an admin via POST /users",
    });
  }

  try {
    const { token, user } = await authService.signup(parsed.data);
    setAuthCookie(res, token);
    return res.status(201).json({ token, user });
  } catch (err) {
    if (err instanceof authService.EmailInUseError) {
      return res.status(400).json({ error: "Email already in use" });
    }
    if (err instanceof authService.AgencyNotFoundError) {
      return res.status(400).json({ error: "Agency not found" });
    }
    throw err;
  }
}


/**
 * Who am I? The browser can't read the httpOnly auth cookie, so this is how a
 * freshly-loaded page recovers its session: the cookie rides along
 * automatically, and the server answers with the current user. Without it the
 * client would have to keep a copy of the token in JS-readable storage, which
 * would defeat the point of httpOnly entirely.
 */
export async function meHandler(req: Request, res: Response) {
  const user = await authService.getUserById(req.user!.sub);
  if (!user) {
    // valid token, deleted account — clear the cookie so the client stops retrying
    res.clearCookie(AUTH_COOKIE_NAME, AUTH_COOKIE_OPTIONS);
    return res.status(401).json({ error: "Account no longer exists" });
  }
  return res.status(200).json({ user });
}

export async function logoutHandler(_req: Request, res: Response) {
  res.clearCookie(AUTH_COOKIE_NAME, AUTH_COOKIE_OPTIONS);
  return res.status(200).json({ message: "Logged out" });
}
