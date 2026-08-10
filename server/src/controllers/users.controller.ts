// controllers/users.controller.ts — admin-only user management:


import type { Request, Response } from "express";
import * as authService from "../services/auth.service";
import {
  createUserSchema,
  updateUserRoleSchema,
  updateUserAgencySchema,
} from "../validators/auth.validators";
import { paginationSchema } from "../validators/pagination.validators";
import { listUsersQuerySchema } from "../validators/auth.validators";
import { BadRequestError } from "../utils/errors";

export async function listUsersHandler(req: Request, res: Response) {
  const parsed = paginationSchema.and(listUsersQuerySchema).safeParse(req.query);
  if (!parsed.success) {
    throw new BadRequestError(
      "page and limit must be positive integers (limit max 100); role must be a valid role"
    );
  }

  const list = await authService.listUsers(parsed.data);
  return res.status(200).json(list);
}

export async function createUserHandler(req: Request, res: Response) {
  const parsed = createUserSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: "name, email, password (min 8 chars), and a valid role are required",
    });
  }

  try {
    const user = await authService.createUser(parsed.data);
    return res.status(201).json(user);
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

export async function updateUserRoleHandler(req: Request, res: Response) {
  const id = Number(req.params.id);
  const parsed = updateUserRoleSchema.safeParse(req.body ?? {});

  if (!Number.isInteger(id) || !parsed.success) {
    return res.status(400).json({ error: "a valid role is required" });
  }

  const updated = await authService.updateUserRole(id, parsed.data.role);
  if (!updated) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.status(200).json(updated);
}

export async function updateUserAgencyHandler(req: Request, res: Response) {
  const id = Number(req.params.id);
  const parsed = updateUserAgencySchema.safeParse(req.body ?? {});

  if (!Number.isInteger(id) || !parsed.success) {
    return res.status(400).json({ error: "a valid agencyId is required" });
  }

  try {
    const updated = await authService.updateUserAgency(id, parsed.data.agencyId);
    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.status(200).json(updated);
  } catch (err) {
    if (err instanceof authService.NotAReviewerError) {
      return res.status(400).json({
        error: "Only brand_reviewer/compliance_reviewer users can be assigned an agency",
      });
    }
    if (err instanceof authService.AgencyNotFoundError) {
      return res.status(400).json({ error: "Agency not found" });
    }
    throw err;
  }
}
