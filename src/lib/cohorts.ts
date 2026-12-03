import "server-only";
import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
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
 * Wrapped in React cache() so the layout and page share one lookup per request.
 */
export const getCohortBySlug = cache(async function getCohortBySlug(slug: string) {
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
});

export type CohortData = NonNullable<Awaited<ReturnType<typeof getCohortBySlug>>>;

export function isCohortOpen(status: string): boolean {
  return status === "registration" || status === "active";
}

/** A user's enrollment in a cohort, with display names for related rows. */
export async function getEnrollment(userId: string, cohortId: string) {
  const db = getDb();
  const rows = await db
    .select({
      enrollment: schema.enrollments,
      jobFunction: schema.jobFunctions.name,
    })
    .from(schema.enrollments)
    .leftJoin(schema.jobFunctions, eq(schema.enrollments.jobFunctionId, schema.jobFunctions.id))
    .where(and(eq(schema.enrollments.userId, userId), eq(schema.enrollments.cohortId, cohortId)))
    .limit(1);
  if (!rows.length) return null;
  const e = rows[0].enrollment;

  const levelName = async (levelId: string | null) => {
    if (!levelId) return null;
    const [l] = await db.select({ name: schema.levels.name }).from(schema.levels).where(eq(schema.levels.id, levelId));
    return l?.name ?? null;
  };
  const groupName = e.groupId
    ? (await db.select({ name: schema.classGroups.name }).from(schema.classGroups).where(eq(schema.classGroups.id, e.groupId)))[0]?.name ?? null
    : null;

  return {
    ...e,
    jobFunctionName: rows[0].jobFunction,
    suggestedLevelName: await levelName(e.suggestedLevelId),
    placedLevelName: await levelName(e.placedLevelId),
    groupName,
  };
}
