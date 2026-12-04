import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";

/** Cohorts with their organization and job functions (for the invite form). */
export async function listCohortsForAdmin() {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.cohorts.id,
      slug: schema.cohorts.slug,
      name: schema.cohorts.name,
      status: schema.cohorts.status,
      orgName: schema.organizations.name,
    })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .orderBy(asc(schema.organizations.name), asc(schema.cohorts.name));
  const jfs = rows.length
    ? await db
        .select()
        .from(schema.jobFunctions)
        .where(inArray(schema.jobFunctions.cohortId, rows.map((r) => r.id)))
        .orderBy(asc(schema.jobFunctions.sort))
    : [];
  return rows.map((r) => ({
    ...r,
    jobFunctions: jfs.filter((j) => j.cohortId === r.id).map((j) => ({ id: j.id, name: j.name })),
  }));
}

export type PersonStatus =
  | { key: "assessed"; label: string }
  | { key: "assessing"; label: string }
  | { key: "ready"; label: string }
  | { key: "signed_in"; label: string }
  | { key: "invited"; label: string }
  | { key: "added"; label: string };

/** Everyone enrolled (optionally in one cohort), with where they are in the process. */
export async function listPeople(cohortId?: string) {
  const db = getDb();
  const rows = await db
    .select({
      enrollmentId: schema.enrollments.id,
      role: schema.enrollments.role,
      title: schema.enrollments.title,
      consentAt: schema.enrollments.consentAt,
      invitedAt: schema.enrollments.invitedAt,
      inviteSentAt: schema.enrollments.inviteSentAt,
      enrolledAt: schema.enrollments.createdAt,
      suggestedLevelId: schema.enrollments.suggestedLevelId,
      userId: schema.users.id,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      email: schema.users.email,
      lastLoginAt: schema.users.lastLoginAt,
      isSample: schema.users.isSample,
      platformRole: schema.users.platformRole,
      cohortId: schema.cohorts.id,
      cohortName: schema.cohorts.name,
      cohortSlug: schema.cohorts.slug,
      orgName: schema.organizations.name,
      jobFunction: schema.jobFunctions.name,
      levelName: schema.levels.name,
    })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.enrollments.userId, schema.users.id))
    .innerJoin(schema.cohorts, eq(schema.enrollments.cohortId, schema.cohorts.id))
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .leftJoin(schema.jobFunctions, eq(schema.enrollments.jobFunctionId, schema.jobFunctions.id))
    .leftJoin(schema.levels, eq(schema.enrollments.suggestedLevelId, schema.levels.id))
    .where(cohortId ? eq(schema.enrollments.cohortId, cohortId) : undefined)
    .orderBy(desc(schema.enrollments.createdAt))
    .limit(1000);

  const attempts = rows.length
    ? await db
        .select({ enrollmentId: schema.attempts.enrollmentId, completedAt: schema.attempts.completedAt })
        .from(schema.attempts)
        .where(and(inArray(schema.attempts.enrollmentId, rows.map((r) => r.enrollmentId)), eq(schema.attempts.kind, "pre")))
    : [];
  const attemptBy = new Map(attempts.map((a) => [a.enrollmentId, a]));

  const fmt = (d: Date | null) =>
    d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" }) : "";

  return rows.map((r) => {
    const a = attemptBy.get(r.enrollmentId);
    let status: PersonStatus;
    if (a?.completedAt) status = { key: "assessed", label: `Assessment done${r.levelName ? ` · ${r.levelName}` : ""}` };
    else if (a) status = { key: "assessing", label: "Assessment in progress" };
    else if (r.consentAt) status = { key: "ready", label: "Profile done · not assessed yet" };
    else if (r.lastLoginAt) status = { key: "signed_in", label: "Signed in · profile not finished" };
    else if (r.invitedAt) status = { key: "invited", label: `Invited${r.inviteSentAt ? ` ${fmt(r.inviteSentAt)}` : ""} · not signed in yet` };
    else status = { key: "added", label: "Added (no invite sent)" };
    return { ...r, status };
  });
}
