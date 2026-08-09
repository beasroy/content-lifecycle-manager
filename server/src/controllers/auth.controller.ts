
import type { Request, Response } from "express";
import * as authService from "../services/auth.service";
import {
  isNonEmptyString,
  isValidEmail,
  isValidSignupRole,
} from "../validators/auth.validators";
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME, AUTH_COOKIE_OPTIONS } from "../config/cookie";

function setAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
}

export async function loginHandler(req: Request, res: Response) {
  const { email, password } = req.body ?? {};

  if (!isValidEmail(email) || !isNonEmptyString(password)) {
    return res.status(400).json({ error: "email and password are required" });
  }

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
  const { name, email, password, role } = req.body ?? {};

  if (
    !isNonEmptyString(name) ||
    !isValidEmail(email) ||
    !isNonEmptyString(password, 8) ||
    !isValidSignupRole(role)
  ) {
    return res.status(400).json({
      error:
        "name, email, password (min 8 chars), and role (creator | brand_reviewer | compliance_reviewer) are required",
    });
  }

  try {
    const { token, user } = await authService.signup({ name, email, password, role });
    setAuthCookie(res, token);
    return res.status(201).json({ token, user });
  } catch (err) {
    if (err instanceof authService.EmailInUseError) {
      return res.status(400).json({ error: "Email already in use" });
    }
    throw err;
  }
}

// No DB/session state to invalidate — JWTs are stateless, so "logout" is
// just clearing the cookie server-side (a client can't clear an httpOnly
// cookie itself). If the client also stored the token elsewhere (e.g. kept
// the response body's `token` in memory for the Authorization header), it's
// the client's job to discard that on logout too.
export async function logoutHandler(_req: Request, res: Response) {
  res.clearCookie(AUTH_COOKIE_NAME, AUTH_COOKIE_OPTIONS);
  return res.status(200).json({ message: "Logged out" });
}
