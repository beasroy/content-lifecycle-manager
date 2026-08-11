import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema";
import { env } from "../config/env";

export const pool = mysql.createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  // The DB sits behind a proxy (Railway); a pooled connection left idle long
  // enough gets silently dropped at the network layer, and the *next* query
  // to reuse it just hangs until the OS's TCP read timeout fires (ETIMEDOUT,
  // often a minute or more later) instead of failing fast or reconnecting.
  // Keep-alive pings catch a dead socket before the app tries to reuse it;
  // connectTimeout caps how long a genuinely unreachable host can hang for.
  enableKeepAlive: true,
  keepAliveInitialDelay: 10_000,
  connectTimeout: 10_000,
});

export const db = drizzle(pool, { schema, mode: "default" });
