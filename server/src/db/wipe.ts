/**
 * Wipe app data while keeping the demo accounts (and Default Agency).
 *
 * Deletes: all campaigns/ads, media, versions, approval history, non-demo users,
 * and agencies other than "Default Agency".
 *
 * Keeps: admin@x.com, creator@x.com, marketing@x.com, brand@x.com, compliance@x.com
 * (+ Default Agency so reviewers stay routable).
 *
 * Usage: `npm run db:wipe` (from server/, with DATABASE_URL set)
 */
import { inArray, ne, notInArray, sql } from "drizzle-orm";
import { db, pool } from "./client";
import { agencies, users } from "./schema";

const DEMO_USER_EMAILS = [
  "admin@x.com",
  "creator@x.com",
  "marketing@x.com",
  "brand@x.com",
  "compliance@x.com",
] as const;

const KEEP_AGENCY_NAME = "Default Agency";

async function wipe() {
  const existingDemos = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(inArray(users.email, [...DEMO_USER_EMAILS]));

  if (existingDemos.length === 0) {
    console.warn(
      "warning: no demo users found — wipe will still clear content; re-run `npm run db:seed` after."
    );
  } else {
    console.log(
      `keeping ${existingDemos.length} demo user(s): ${existingDemos
        .map((u) => u.email)
        .join(", ")}`
    );
  }

  await db.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);

  try {
    const tables = [
      "content_version_media",
      "content_versions",
      "media",
      "approval_history",
      "content",
    ] as const;

    for (const table of tables) {
      await db.execute(sql.raw(`DELETE FROM \`${table}\``));
      console.log(`cleared ${table}`);
    }

    const deletedUsers = await db
      .delete(users)
      .where(notInArray(users.email, [...DEMO_USER_EMAILS]));
    console.log(`deleted non-demo users: ${deletedUsers[0]?.affectedRows ?? 0}`);

    const deletedAgencies = await db
      .delete(agencies)
      .where(ne(agencies.name, KEEP_AGENCY_NAME));
    console.log(
      `deleted extra agencies: ${deletedAgencies[0]?.affectedRows ?? 0} (kept "${KEEP_AGENCY_NAME}")`
    );
  } finally {
    await db.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);
  }

  console.log("\nwipe complete. Demo users retained.");
}

wipe()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
