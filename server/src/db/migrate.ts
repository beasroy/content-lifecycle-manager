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
  try {
    await migrate(db, { migrationsFolder });
  } catch (err) {
    const cause = err instanceof Error && "cause" in err ? err.cause : null;
    const code =
      cause && typeof cause === "object" && "code" in cause
        ? String((cause as { code: unknown }).code)
        : "";
    if (code === "ER_TABLE_EXISTS_ERROR") {
      console.error(
        "[migrate] Schema already exists but migration history is missing.\n" +
          "  One-time fix: set Pre-deploy to `npm run db:baseline`, deploy once,\n" +
          "  then switch Pre-deploy back to `npm run db:migrate`."
      );
    }
    throw err;
  }
  console.log("[migrate] done");

  await connection.end();
}

main().catch((err) => {
  console.error("[migrate] failed:", err);
  process.exit(1);
});
