
import { eq } from "drizzle-orm";
import { db, pool } from "./client";
import { agencies, users } from "./schema";
import { hashPassword } from "../utils/password";
import { REVIEWER_ROLES, type Role } from "./constants";

const SEED_PASSWORD = process.env.SEED_USER_PASSWORD ?? "Password123!";
const SEED_AGENCY_NAME = "Default Agency";

const SEED_USERS: Array<{ name: string; email: string; role: Role }> = [
  { name: "Admin", email: "admin@x.com", role: "admin" },
  { name: "Creator", email: "creator@x.com", role: "creator" },
  // reviews individual ads (one step) before the campaign package moves on
  { name: "Marketing Reviewer", email: "marketing@x.com", role: "marketing_reviewer" },
  { name: "Brand Reviewer", email: "brand@x.com", role: "brand_reviewer" },
  { name: "Compliance Reviewer", email: "compliance@x.com", role: "compliance_reviewer" },
];

async function seed() {
  const passwordHash = await hashPassword(SEED_PASSWORD);

  // seeded brand/compliance reviewers need an agency (agency_id) to be
  // routable at all, and campaign creation needs at least one agency to pick
  let [agency] = await db.select().from(agencies).where(eq(agencies.name, SEED_AGENCY_NAME));
  if (!agency) {
    const [result] = await db.insert(agencies).values({ name: SEED_AGENCY_NAME });
    agency = { id: result.insertId, name: SEED_AGENCY_NAME, createdAt: null };
    console.log(`seeded agency: ${SEED_AGENCY_NAME} (id ${agency.id})`);
  } else {
    console.log(`skip (already exists): agency "${SEED_AGENCY_NAME}"`);
  }

  for (const seedUser of SEED_USERS) {
    const isReviewer = (REVIEWER_ROLES as readonly Role[]).includes(seedUser.role);
    const [existing] = await db.select().from(users).where(eq(users.email, seedUser.email));

    if (existing) {
      // backfill agency_id on reviewer accounts seeded before agencies existed
      if (isReviewer && existing.agencyId === null) {
        await db.update(users).set({ agencyId: agency.id }).where(eq(users.id, existing.id));
        console.log(`backfilled agency on: ${seedUser.email}`);
      } else {
        console.log(`skip (already exists): ${seedUser.email}`);
      }
      continue;
    }

    await db.insert(users).values({
      name: seedUser.name,
      email: seedUser.email,
      passwordHash,
      role: seedUser.role,
      agencyId: isReviewer ? agency.id : null,
    });
    console.log(`seeded: ${seedUser.email} (${seedUser.role})`);
  }

  console.log(`\nAll seeded users share the password: ${SEED_PASSWORD}`);
}

seed()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
