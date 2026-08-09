import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/jwt";
import { AUTH_COOKIE_NAME } from "../config/cookie";

export function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const token = bearer ?? req.cookies?.[AUTH_COOKIE_NAME];

  if (!token) {
    return res.status(401).json({ error: "Missing or invalid token" });
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: "Missing or invalid token" });
  }
}
