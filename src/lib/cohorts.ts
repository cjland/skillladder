import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AppError } from "@/lib/errors";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HEX_RE = /^#(?:[0-9a-fA-F]{3}){1,2}$/;

/** Only allow plain hex colors into inline CSS (blocks CSS injection via branding fields). */
export function safeColor(value: string | null | undefined, fallback: string): string {
  return value && HEX_RE.test(value) ? value : fallback;
}

/** Only allow http(s) logo URLs. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

/**
 * Load a cohort with its organization branding and job functions by public slug.
 * Returns null when no cohort matches (caller shows 404).
 */
export async function getCohortBySlug(slug: string) {
  if (!isValidSlug(slug)) return null;
  const db = getDb();

  const rows = await db
    .select({ cohort: schema.cohorts, org: schema.organizations })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .where(eq(schema.cohorts.slug, slug))
    .limit(1);
  if (!rows.length) return null;

  const jobFunctions = await db
    .select()
    .from(schema.jobFunctions)
    .where(eq(schema.jobFunctions.cohortId, rows[0].cohort.id))
    .orderBy(asc(schema.jobFunctions.sort));

  if (!jobFunctions.length) {
    // Setup problem, not a user problem — surface it clearly.
    throw new AppError(
      "COHORT_NO_JOB_FUNCTIONS",
      "This program isn't fully set up yet. Please check back soon.",
      { details: { cohortSlug: slug, fix: "Add job functions for this cohort in the admin (or seed data)." } },
    );
  }

  return { ...rows[0], jobFunctions };
}
