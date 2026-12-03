import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let _db: NeonHttpDatabase<typeof schema> | null = null;

/** Lazily connect so builds work without DATABASE_URL. */
export function getDb() {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        "DATABASE_URL is not set. Add Neon to the Vercel project or put it in .env.local.",
      );
    }
    _db = drizzle(neon(url), { schema });
  }
  return _db;
}

export { schema };
