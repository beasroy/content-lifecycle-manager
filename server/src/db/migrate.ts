/**
 * Programmatic migrator for deploys (Railway pre-deploy / start).
 *
 * `drizzle-kit migrate` often hangs forever in non-TTY containers on the
 * "applying migrations..." spinner — Railway then kills the step with
 * "Stopping Container". The ORM migrator exits cleanly once the pool is closed.
 *
 * Already-applied files are skipped via `__drizzle_migrations`.
 */
import "dotenv/config";
import path from "node:path";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Missing required env var: DATABASE_URL");
  }

  const connection = await mysql.createConnection({
    uri: url,
    connectTimeout: 15_000,
  });

  const db = drizzle(connection);
  const migrationsFolder = path.join(__dirname, "..", "..", "drizzle");

  console.log(`[migrate] applying from ${migrationsFolder}`);
  await migrate(db, { migrationsFolder });
  console.log("[migrate] done");

  await connection.end();
}

main().catch((err) => {
  console.error("[migrate] failed:", err);
  process.exit(1);
});
