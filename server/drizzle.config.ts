// drizzle.config.ts — drives `drizzle-kit generate|push|studio`.
// Schema in src/db/schema.ts is the source of truth; migrations land in ./drizzle.

import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  strict: true,
  verbose: true,
});
