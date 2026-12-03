import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzleNeon<typeof schema>>;

let _db: Db | null = null;

/**
 * Lazily connect so builds work without DATABASE_URL.
 * Production uses Neon's HTTP driver. For a local/plain Postgres (development
 * and tests), set DATABASE_DRIVER=pg to use node-postgres instead.
 */
export function getDb(): Db {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        "DATABASE_URL is not set. Add Neon to the Vercel project or put it in .env.local.",
      );
    }
    if (process.env.DATABASE_DRIVER === "pg") {
      const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 5) });
      // Same query API; cast so callers see one type.
      _db = drizzlePg(pool, { schema }) as unknown as Db;
    } else {
      _db = drizzleNeon(neon(url), { schema });
    }
  }
  return _db;
}

export { schema };
