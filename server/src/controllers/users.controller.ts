// controllers/users.controller.ts — admin-only user management (SPEC.md §4.1:
// GET /users, POST /users, PATCH /users/:id/role). Route-level `admin` gate is
// applied in routes/users.routes.ts, not here.

import type { Request, Response } from "express";
import * as authService from "../services/auth.service";
import { isNonEmptyString, isValidEmail, isValidRole } from "../validators/auth.validators";

export async function listUsersHandler(_req: Request, res: Response) {
  const list = await authService.listUsers();
  return res.status(200).json(list);
}

export async function createUserHandler(req: Request, res: Response) {
  const { name, email, password, role } = req.body ?? {};

  if (
    !isNonEmptyString(name) ||
    !isValidEmail(email) ||
    !isNonEmptyString(password, 8) ||
    !isValidRole(role)
  ) {
    return res.status(400).json({
      error: "name, email, password (min 8 chars), and a valid role are required",
    });
  }

  try {
    const user = await authService.createUser({ name, email, password, role });
    return res.status(201).json(user);
  } catch (err) {
    if (err instanceof authService.EmailInUseError) {
      return res.status(400).json({ error: "Email already in use" });
    }
    throw err;
  }
}

export async function updateUserRoleHandler(req: Request, res: Response) {
  const id = Number(req.params.id);
  const { role } = req.body ?? {};

  if (!Number.isInteger(id) || !isValidRole(role)) {
    return res.status(400).json({ error: "a valid role is required" });
  }

  const updated = await authService.updateUserRole(id, role);
  if (!updated) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.status(200).json(updated);
}
