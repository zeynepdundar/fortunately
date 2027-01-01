import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { env } from "@/lib/env";
import { usesNeonHttp } from "./driver";
import * as schema from "./schema";

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
let db: Db | undefined;

/** Persistence is optional: without DATABASE_URL the app still runs, without saving. */
export function isDbEnabled(): boolean {
  return Boolean(env.DATABASE_URL);
}

/**
 * Lazily connect, so builds and tests do not need DATABASE_URL. Neon is reached over its
 * HTTP driver (serverless-friendly); any other Postgres, such as the Docker Compose one,
 * through node-postgres.
 */
export function getDb(): Db {
  if (db) return db;
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  db ??= usesNeonHttp(url)
    ? (drizzleNeon(neon(url), { schema }) as unknown as Db)
    : (drizzlePg(new Pool({ connectionString: url }), {
        schema,
      }) as unknown as Db);
  return db;
}

/**
 * Use another database, such as PGlite in memory, for the rest of the process. For
 * scripts only (the retrieval eval); tests mock this module instead.
 */
export function setDatabase(other: unknown): void {
  db = other as Db;
}
