import { NextResponse } from "next/server";
import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { isErrorMode, reportError } from "@/lib/errors";
import { emailConfigStatus } from "@/lib/email";

/**
 * GET /api/health
 * Always: { ok, database: "ok" | "error" }.
 * With ERROR_MODE on: also env-var presence (never values), DB latency,
 * table row counts, deployment info, and full error details.
 */
const TABLES = [
  "subjects", "levels", "topics", "skills", "questions", "question_options", "resources",
  "organizations", "cohorts", "job_functions", "users", "enrollments", "class_groups",
  "class_sessions", "attendance", "attempts", "responses", "feedback", "events",
] as const;

export async function GET() {
  await connection();
  const debug = isErrorMode();
  const checks: Record<string, unknown> = {};
  let ok = true;

  if (debug) {
    checks.env = {
      DATABASE_URL: process.env.DATABASE_URL
        ? process.env.DATABASE_URL.includes("-pooler")
          ? "set (pooled)"
          : "set (NOT pooled — consider the -pooler connection string)"
        : "MISSING",
      ERROR_MODE: process.env.ERROR_MODE ?? "(unset)",
      NODE_ENV: process.env.NODE_ENV,
      VERCEL_ENV: process.env.VERCEL_ENV ?? "(local)",
    };
    checks.email = emailConfigStatus();
    checks.deployment = {
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "(local)",
      branch: process.env.VERCEL_GIT_COMMIT_REF ?? "(local)",
      region: process.env.VERCEL_REGION ?? "(local)",
    };
  }

  try {
    const db = getDb();
    const t0 = Date.now();
    await db.execute(sql`select 1`);
    const latencyMs = Date.now() - t0;

    if (debug) {
      const existing = await db.execute<{ table_name: string }>(
        sql`select table_name from information_schema.tables where table_schema = 'public'`,
      );
      const have = new Set(existing.rows.map((r) => r.table_name));
      const missing = TABLES.filter((t) => !have.has(t));
      const counts: Record<string, number> = {};
      for (const t of TABLES.filter((t) => have.has(t))) {
        const r = await db.execute<{ n: number }>(sql.raw(`select count(*)::int as n from "${t}"`));
        counts[t] = r.rows[0]?.n ?? 0;
      }
      checks.database = { status: "ok", latencyMs, missingTables: missing, rowCounts: counts };
      if (missing.length) {
        ok = false;
        checks.hint = "Some tables are missing. Run setup/01-schema.sql in the Neon SQL Editor.";
      } else if (!counts.subjects) {
        checks.hint = "Tables exist but are empty. Run setup/02-seed.sql in the Neon SQL Editor.";
      }
    }
    return NextResponse.json({ ok, database: "ok", errorMode: debug, ...checks }, { status: ok ? 200 : 500 });
  } catch (err) {
    const info = reportError("health-check", err);
    return NextResponse.json(
      { ok: false, database: "error", errorId: info.id, errorMode: debug, ...checks, ...(info.debug ? { error: { code: info.code, ...info.debug, stack: undefined } } : {}) },
      { status: 500 },
    );
  }
}
