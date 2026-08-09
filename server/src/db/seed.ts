
import { eq } from "drizzle-orm";
import { db, pool } from "./client";
import { users } from "./schema";
import { hashPassword } from "../utils/password";
import type { Role } from "./constants";

const SEED_PASSWORD = process.env.SEED_USER_PASSWORD ?? "Password123!";

const SEED_USERS: Array<{ name: string; email: string; role: Role }> = [
  { name: "Admin", email: "admin@x.com", role: "admin" },
  { name: "Creator", email: "creator@x.com", role: "creator" },
  { name: "Brand Reviewer", email: "brand@x.com", role: "brand_reviewer" },
  { name: "Compliance Reviewer", email: "compliance@x.com", role: "compliance_reviewer" },
];

async function seed() {
  const passwordHash = await hashPassword(SEED_PASSWORD);

  for (const seedUser of SEED_USERS) {
    const [existing] = await db.select().from(users).where(eq(users.email, seedUser.email));
    if (existing) {
      console.log(`skip (already exists): ${seedUser.email}`);
      continue;
    }

    await db.insert(users).values({
      name: seedUser.name,
      email: seedUser.email,
      passwordHash,
      role: seedUser.role,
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
