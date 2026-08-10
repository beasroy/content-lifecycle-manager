import { eq, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import { hashPassword, verifyPassword } from "../utils/password";
import { signToken } from "../utils/jwt";
import { REVIEWER_ROLES, type Role, type SignupRole } from "../db/constants";
import { getAgencyById } from "./agencies.service";

export class InvalidCredentialsError extends Error {}
export class EmailInUseError extends Error {}
export class AgencyNotFoundError extends Error {}
export class NotAReviewerError extends Error {}

function isReviewerRole(role: Role): boolean {
  return (REVIEWER_ROLES as readonly Role[]).includes(role);
}

// the user row minus secrets/bookkeeping that should never leave this layer
type UserRow = InferSelectModel<typeof users>;
export type PublicUser = Omit<UserRow, "passwordHash" | "createdAt">;

const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  agencyId: users.agencyId,
};

export async function login(email: string, password: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) throw new InvalidCredentialsError();

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new InvalidCredentialsError();

  const token = signToken({ sub: user.id, email: user.email, role: user.role });
  const publicUser: PublicUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    agencyId: user.agencyId,
  };
  return { token, user: publicUser };
}

export async function signup(input: {
  name: string;
  email: string;
  password: string;
  role: SignupRole;
  agencyId?: number;
}) {
  const user = await createUser(input);
  const token = signToken({ sub: user.id, email: user.email, role: user.role });
  return { token, user };
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  agencyId?: number;
}): Promise<PublicUser> {
  const [existing] = await db.select().from(users).where(eq(users.email, input.email));
  if (existing) throw new EmailInUseError();

  // validator already enforces agencyId is present iff role is a reviewer;
  // this just confirms the referenced agency actually exists
  if (input.agencyId !== undefined) {
    const agency = await getAgencyById(input.agencyId);
    if (!agency) throw new AgencyNotFoundError();
  }

  const passwordHash = await hashPassword(input.password);
  const [result] = await db.insert(users).values({
    name: input.name,
    email: input.email,
    passwordHash,
    role: input.role,
    agencyId: input.agencyId ?? null,
  });

  return {
    id: result.insertId,
    name: input.name,
    email: input.email,
    role: input.role,
    agencyId: input.agencyId ?? null,
  };
}

export async function listUsers(): Promise<PublicUser[]> {
  return db.select(publicUserColumns).from(users);
}

export async function updateUserRole(id: number, role: Role): Promise<PublicUser | null> {
  // agencyId only means anything for reviewer roles — clear it when a user is
  // moved off a reviewer role so it can't linger and imply routing that no
  // longer applies. Moving *onto* a reviewer role leaves agencyId null until
  // an admin explicitly assigns one via PATCH /users/:id/agency — such a
  // reviewer just can't act on anything until then.
  const patch = isReviewerRole(role) ? { role } : { role, agencyId: null };
  const [result] = await db.update(users).set(patch).where(eq(users.id, id));
  if (result.affectedRows === 0) return null;

  const [updated] = await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  return updated ?? null;
}

export async function updateUserAgency(
  id: number,
  agencyId: number
): Promise<PublicUser | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user) return null;
  if (!isReviewerRole(user.role)) throw new NotAReviewerError();

  const agency = await getAgencyById(agencyId);
  if (!agency) throw new AgencyNotFoundError();

  await db.update(users).set({ agencyId }).where(eq(users.id, id));

  const [updated] = await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  return updated ?? null;
}
