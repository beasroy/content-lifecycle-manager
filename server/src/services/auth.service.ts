import { and, asc, eq, like, or, sql, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import { agencies, users } from "../db/schema";
import { hashPassword, verifyPassword } from "../utils/password";
import { signToken } from "../utils/jwt";
import { REVIEWER_ROLES, type Role, type SignupRole } from "../db/constants";
import { getAgencyById } from "./agencies.service";
import { paginated, type Paginated } from "../validators/pagination.validators";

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

/**
 * A user as the admin table needs it: the public columns plus the *name* of
 * their agency.
 *
 * The name is joined in rather than left for the client to resolve from a
 * separate agency list. Once agencies are themselves paginated, a client-side
 * lookup would miss any agency outside the current page and the table would
 * show "Agency #57" instead of its name — the join makes that impossible.
 */
export interface AdminUser extends PublicUser {
  agencyName: string | null;
}

export async function listUsers(input: {
  page: number;
  limit: number;
  q?: string;
  role?: Role;
}): Promise<Paginated<AdminUser>> {
  const filters = [];

  if (input.q) {
    // Substring match can't use the email index, but an admin user list is
    // small and admin-only — clarity wins over a prefix-only search here.
    const term = `%${input.q}%`;
    filters.push(or(like(users.name, term), like(users.email, term)));
  }
  if (input.role) filters.push(eq(users.role, input.role));

  const where = filters.length > 0 ? and(...filters) : undefined;
  const offset = (input.page - 1) * input.limit;

  const [rows, [countRow]] = await Promise.all([
    db
      .select({ ...publicUserColumns, agencyName: agencies.name })
      .from(users)
      .leftJoin(agencies, eq(users.agencyId, agencies.id))
      .where(where)
      .orderBy(asc(users.id))
      .limit(input.limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(users).where(where),
  ]);

  return paginated(rows, Number(countRow?.count ?? 0), input);
}

/**
 * The current user behind a token/cookie. Read fresh from the DB rather than
 * echoing the JWT payload — a token minted before an admin changed someone's
 * role or agency would otherwise report stale privileges to the UI, and the
 * client would render buttons the API then refuses. Same reasoning as the
 * workflow layer re-reading the actor per action.
 */
export async function getUserById(id: number): Promise<PublicUser | null> {
  const [row] = await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  return row ?? null;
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
