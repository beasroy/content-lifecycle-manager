import { eq, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import { agencies } from "../db/schema";

export class AgencyNameInUseError extends Error {}

export type Agency = InferSelectModel<typeof agencies>;

export async function createAgency(input: { name: string }): Promise<Agency> {
  const [existing] = await db
    .select()
    .from(agencies)
    .where(eq(agencies.name, input.name));
  if (existing) throw new AgencyNameInUseError();

  const [result] = await db.insert(agencies).values({ name: input.name });

  return { id: result.insertId, name: input.name, createdAt: null };
}

export async function listAgencies(): Promise<Agency[]> {
  return db
    .select({ id: agencies.id, name: agencies.name, createdAt: agencies.createdAt })
    .from(agencies);
}

export async function getAgencyById(id: number): Promise<Agency | null> {
  const [row] = await db
    .select({ id: agencies.id, name: agencies.name, createdAt: agencies.createdAt })
    .from(agencies)
    .where(eq(agencies.id, id));
  return row ?? null;
}
