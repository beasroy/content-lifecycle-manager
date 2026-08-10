import { asc, eq, like, sql, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import { agencies } from "../db/schema";
import { paginated, type Paginated } from "../validators/pagination.validators";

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

const agencyColumns = {
  id: agencies.id,
  name: agencies.name,
  createdAt: agencies.createdAt,
};

/**
 * Search + page agencies. Backs both the admin sidebar list and the reviewer
 * agency picker.
 *
 * `q` matches as a *prefix* (`LIKE 'zen%'`), which uses the UNIQUE index on
 * name. A substring match (`%zen%`) would be friendlier to type but degrades to
 * a full scan — worth revisiting with a FULLTEXT index if that becomes the
 * complaint.
 */
export async function listAgencies(input: {
  page: number;
  limit: number;
  q?: string;
}): Promise<Paginated<Agency>> {
  const where = input.q ? like(agencies.name, `${input.q}%`) : undefined;
  const offset = (input.page - 1) * input.limit;

  const [rows, [countRow]] = await Promise.all([
    db
      .select(agencyColumns)
      .from(agencies)
      .where(where)
      .orderBy(asc(agencies.name))
      .limit(input.limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(agencies).where(where),
  ]);

  return paginated(rows, Number(countRow?.count ?? 0), input);
}

export async function getAgencyById(id: number): Promise<Agency | null> {
  const [row] = await db
    .select({ id: agencies.id, name: agencies.name, createdAt: agencies.createdAt })
    .from(agencies)
    .where(eq(agencies.id, id));
  return row ?? null;
}
