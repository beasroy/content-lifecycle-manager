/**
 * One-time baseline: mark committed migrations as applied WITHOUT running SQL.
 *
 * Use when the schema already exists (e.g. from `drizzle-kit push`) but
 * `__drizzle_migrations` is empty — otherwise `db:migrate` fails with
 * ER_TABLE_EXISTS_ERROR on CREATE TABLE.
 *
 * Safe to rerun: skips rows whose hash is already present.
 * After this succeeds once, use `npm run db:migrate` on every deploy.
 */
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

type Journal = {
  entries: Array<{ tag: string; when: number }>;
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Missing required env var: DATABASE_URL");
  }

  const migrationsFolder = path.join(__dirname, "..", "..", "drizzle");
  const journal = JSON.parse(
    fs.readFileSync(path.join(migrationsFolder, "meta/_journal.json"), "utf8")
  ) as Journal;

  const connection = await mysql.createConnection({
    uri: url,
    connectTimeout: 15_000,
  });

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`__drizzle_migrations\` (
        id serial primary key,
        hash text not null,
        created_at bigint
      )
    `);

    const [existingRows] = await connection.query(
      "SELECT hash FROM `__drizzle_migrations`"
    );
    const existing = new Set(
      (existingRows as Array<{ hash: string }>).map((r) => r.hash)
    );

    for (const entry of journal.entries) {
      const sql = fs.readFileSync(
        path.join(migrationsFolder, `${entry.tag}.sql`),
        "utf8"
      );
      const hash = crypto.createHash("sha256").update(sql).digest("hex");

      if (existing.has(hash)) {
        console.log(`[baseline] already recorded: ${entry.tag}`);
        continue;
      }

      await connection.query(
        "INSERT INTO `__drizzle_migrations` (`hash`, `created_at`) VALUES (?, ?)",
        [hash, entry.when]
      );
      console.log(`[baseline] recorded: ${entry.tag}`);
    }

    console.log("[baseline] done — future deploys can use npm run db:migrate");
  } finally {
    await connection.end();
  }
}

main().catch((err) => {
  console.error("[baseline] failed:", err);
  process.exit(1);
});
