import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

/** Load a cohort with its organization branding and job functions by public slug. */
export async function getCohortBySlug(slug: string) {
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

  return { ...rows[0], jobFunctions };
}
