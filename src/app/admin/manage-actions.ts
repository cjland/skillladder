"use server";

import { and, count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSuperAdmin } from "@/lib/admin";
import { AppError, reportError } from "@/lib/errors";
import { generateSamples, removeAllSamples } from "@/lib/samples";

/**
 * Admin management actions. Each one redirects back to the page it came from
 * with ?notice=… (success) or ?problem=… (failure) so the result is visible.
 */

const uuid = z.string().uuid();

function back(formData: FormData, fallback: string) {
  const to = String(formData.get("returnTo") ?? "");
  return to.startsWith("/admin") ? to : fallback;
}
function withMsg(path: string, key: "notice" | "problem", msg: string) {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.delete("notice");
  params.delete("problem");
  params.set(key, msg);
  return `${base}?${params.toString()}`;
}

async function run(formData: FormData, fallback: string, where: string, fn: () => Promise<string>) {
  let to: string;
  try {
    const msg = await fn();
    to = withMsg(back(formData, fallback), "notice", msg);
  } catch (err) {
    const info = reportError(where, err);
    const msg = err instanceof AppError ? err.userMessage : `Something went wrong (Error ID ${info.id})`;
    to = withMsg(back(formData, fallback), "problem", msg);
  }
  redirect(to);
}

/** Make someone a Super Admin (manages the full system), or remove that access. */
export async function setAdmin(formData: FormData) {
  await run(formData, "/admin/people", "set-admin", async () => {
    const me = await requireSuperAdmin();
    const userId = uuid.parse(formData.get("userId"));
    const makeAdmin = formData.get("makeAdmin") === "true";
    if (!makeAdmin && userId === me.id) {
      throw new AppError("SELF_DEMOTE", "You can't remove your own Super Admin access. Ask another Super Admin to do it.");
    }
    const db = getDb();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!u) throw new AppError("NOT_FOUND", "Person not found.");
    if (u.isSample && makeAdmin) throw new AppError("SAMPLE", "Sample records can't be Super Admins.");
    if (!makeAdmin) {
      const [{ n }] = await db.select({ n: count() }).from(schema.users).where(eq(schema.users.platformRole, "super_admin"));
      if (n <= 1) throw new AppError("LAST_ADMIN", "There must be at least one Super Admin.");
    }
    await db.update(schema.users).set({ platformRole: makeAdmin ? "super_admin" : "user" }).where(eq(schema.users.id, userId));
    return makeAdmin ? `${u.firstName} is now a Super Admin.` : `${u.firstName} is no longer a Super Admin.`;
  });
}

/** Change someone's role in one cohort. */
export async function setEnrollmentRole(formData: FormData) {
  await run(formData, "/admin/people", "set-enrollment-role", async () => {
    await requireSuperAdmin();
    const enrollmentId = uuid.parse(formData.get("enrollmentId"));
    const role = z.enum(["learner", "org_admin", "instructor"]).parse(formData.get("role"));
    await getDb().update(schema.enrollments).set({ role }).where(eq(schema.enrollments.id, enrollmentId));
    return "Role updated.";
  });
}

/** Delete someone's Skills Assessment in a cohort so they can take it again. */
export async function resetAssessmentFor(formData: FormData) {
  await run(formData, "/admin/people", "admin-reset-assessment", async () => {
    await requireSuperAdmin();
    const enrollmentId = uuid.parse(formData.get("enrollmentId"));
    const db = getDb();
    await db.delete(schema.attempts).where(and(eq(schema.attempts.enrollmentId, enrollmentId), eq(schema.attempts.kind, "pre")));
    await db.update(schema.enrollments).set({ suggestedLevelId: null, placedLevelId: null }).where(eq(schema.enrollments.id, enrollmentId));
    return "Assessment reset. They can take it again.";
  });
}

/** Remove someone from one cohort (their answers in that cohort are deleted too). */
export async function removeFromCohort(formData: FormData) {
  await run(formData, "/admin/people", "remove-from-cohort", async () => {
    await requireSuperAdmin();
    const enrollmentId = uuid.parse(formData.get("enrollmentId"));
    if (formData.get("confirm") !== "on") throw new AppError("CONFIRM", "Tick the confirmation box first.");
    const gone = await getDb().delete(schema.enrollments).where(eq(schema.enrollments.id, enrollmentId)).returning({ id: schema.enrollments.id });
    if (!gone.length) throw new AppError("NOT_FOUND", "They're not in that cohort anymore.");
    return "Removed from the cohort, along with their answers there.";
  });
}

/** Delete a person and all their data. Never allowed for Super Admins. */
export async function deletePerson(formData: FormData) {
  let to = "/admin/people";
  try {
    const me = await requireSuperAdmin();
    const userId = uuid.parse(formData.get("userId"));
    if (formData.get("confirm") !== "on") throw new AppError("CONFIRM", "Tick the confirmation box first.");
    const db = getDb();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!u) throw new AppError("NOT_FOUND", "Person not found.");
    if (u.id === me.id || u.platformRole === "super_admin") {
      throw new AppError("ADMIN", "Super Admins can't be deleted.");
    }
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    to = withMsg("/admin/people", "notice", `${u.firstName} ${u.lastName} and all their data were deleted.`);
  } catch (err) {
    const info = reportError("delete-person", err);
    const msg = err instanceof AppError ? err.userMessage : `Something went wrong (Error ID ${info.id})`;
    to = withMsg(back(formData, "/admin/people"), "problem", msg);
  }
  redirect(to);
}

/** Add sample learners to a cohort (for demos and dashboards). */
export async function addSamples(formData: FormData) {
  await run(formData, "/admin/results", "add-samples", async () => {
    await requireSuperAdmin();
    const cohortId = uuid.parse(formData.get("cohortId"));
    const n = Number(formData.get("count") ?? 0);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new AppError("BAD_COUNT", "Choose between 1 and 100.");
    const { created } = await generateSamples(cohortId, n);
    return `Added ${created} sample learners.`;
  });
}

/** Remove every sample record in the system. */
export async function removeSamples(formData: FormData) {
  await run(formData, "/admin/results", "remove-samples", async () => {
    await requireSuperAdmin();
    if (formData.get("confirm") !== "on") throw new AppError("CONFIRM", "Tick the confirmation box first.");
    const { removed } = await removeAllSamples();
    return removed ? `Removed ${removed} sample records.` : "There were no sample records.";
  });
}
