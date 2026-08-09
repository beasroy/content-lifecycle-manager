import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";
import { hashPassword, verifyPassword } from "../utils/password";
import { signToken } from "../utils/jwt";
import type { Role, SignupRole } from "../db/constants";

export class InvalidCredentialsError extends Error {}
export class EmailInUseError extends Error {}

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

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
  };
  return { token, user: publicUser };
}

export async function signup(input: {
  name: string;
  email: string;
  password: string;
  role: SignupRole;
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
}): Promise<PublicUser> {
  const [existing] = await db.select().from(users).where(eq(users.email, input.email));
  if (existing) throw new EmailInUseError();

  const passwordHash = await hashPassword(input.password);
  const [result] = await db.insert(users).values({
    name: input.name,
    email: input.email,
    passwordHash,
    role: input.role,
  });

  return { id: result.insertId, name: input.name, email: input.email, role: input.role };
}

export async function listUsers(): Promise<PublicUser[]> {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users);
}

export async function updateUserRole(id: number, role: Role): Promise<PublicUser | null> {
  const [result] = await db.update(users).set({ role }).where(eq(users.id, id));
  if (result.affectedRows === 0) return null;

  const [updated] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, id));
  return updated ?? null;
}
