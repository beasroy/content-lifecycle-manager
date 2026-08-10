import { eq, type InferSelectModel } from "drizzle-orm";
import { db } from "../db/client";
import { content } from "../db/schema";
import { getAgencyById } from "./agencies.service";

export class AgencyNotFoundError extends Error {}

// content rows are shared with ads; a campaign is the subset with parent_id
// always null, so that column is dropped and `type` narrowed to the literal.
type ContentRow = InferSelectModel<typeof content>;
export type Campaign = Omit<ContentRow, "parentId"> & { type: "campaign" };

export async function createCampaign(input: {
  name: string;
  description?: string;
  createdBy: number;
  agencyId: number;
}): Promise<Campaign> {
  const agency = await getAgencyById(input.agencyId);
  if (!agency) throw new AgencyNotFoundError();

  const [result] = await db.insert(content).values({
    type: "campaign",
    parentId: null,
    title: input.name,
    body: input.description ?? null,
    createdBy: input.createdBy,
    agencyId: input.agencyId,
  });

  const [row] = await db
    .select({
      id: content.id,
      type: content.type,
      title: content.title,
      body: content.body,
      status: content.status,
      currentVersion: content.currentVersion,
      createdBy: content.createdBy,
      agencyId: content.agencyId,
      createdAt: content.createdAt,
      updatedAt: content.updatedAt,
    })
    .from(content)
    .where(eq(content.id, result.insertId));

  // insertId is always set for a successful AUTO_INCREMENT insert; re-select
  // so the response includes DB defaults (status, currentVersion, timestamps).
  if (row?.type !== "campaign") {
    throw new Error("Failed to load created campaign");
  }

  return {
    id: row.id,
    type: "campaign",
    title: row.title,
    body: row.body,
    status: row.status,
    currentVersion: row.currentVersion,
    createdBy: row.createdBy,
    agencyId: row.agencyId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
