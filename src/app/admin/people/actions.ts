"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";
import { sendInviteEmail } from "@/lib/login-codes";
import { parsePeople } from "@/lib/parse-people";

export type InviteResult = {
  line: string;
  email?: string;
  outcome: "invited" | "added" | "email_failed" | "already" | "error";
  detail: string;
};
export type InviteState = {
  results?: InviteResult[];
  message?: string;
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo;
};

const MAX_BATCH = 200;
const emailSchema = z.string().trim().toLowerCase().max(254).email();

async function requireSuperAdmin() {
  const user = await getCurrentUser();
  if (!user || user.platformRole !== "super_admin") {
    throw new AppError("NOT_ADMIN", "Only administrators can do this.");
  }
  return user;
}

const InviteSchema = z.object({
  cohortId: z.string().uuid("Choose a cohort"),
  role: z.enum(["learner", "instructor", "org_admin"]),
  jobFunctionId: z.union([z.literal(""), z.string().uuid()]).optional(),
  title: z.string().trim().max(120).optional(),
  mode: z.enum(["one", "many"]),
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  email: z.string().trim().optional(),
  people: z.string().max(50_000).optional(),
  sendEmail: z.string().optional(), // "on" when checked
});

export async function invitePeople(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const parsed = InviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors };
  }
  const input = parsed.data;
  const send = input.sendEmail === "on";

  try {
    const admin = await requireSuperAdmin();
    const db = getDb();

    const [cohort] = await db
      .select({ cohort: schema.cohorts, orgName: schema.organizations.name })
      .from(schema.cohorts)
      .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
      .where(eq(schema.cohorts.id, input.cohortId))
      .limit(1);
    if (!cohort) return { errors: { cohortId: "Choose a cohort" } };

    let jobFunctionId: string | null = null;
    if (input.jobFunctionId) {
      const [jf] = await db
        .select()
        .from(schema.jobFunctions)
        .where(and(eq(schema.jobFunctions.id, input.jobFunctionId), eq(schema.jobFunctions.cohortId, cohort.cohort.id)))
        .limit(1);
      if (!jf) return { errors: { jobFunctionId: "That job function isn't part of this cohort" } };
      jobFunctionId = jf.id;
    }

    // Build the list of people.
    let people: ReturnType<typeof parsePeople>;
    if (input.mode === "one") {
      const errors: Record<string, string> = {};
      if (!input.firstName) errors.firstName = "Enter a first name";
      if (!input.lastName) errors.lastName = "Enter a last name";
      const em = emailSchema.safeParse(input.email ?? "");
      if (!em.success) errors.email = "Enter a valid email";
      if (Object.keys(errors).length) return { errors };
      people = [{ line: `${input.firstName} ${input.lastName} <${em.data}>`, firstName: input.firstName, lastName: input.lastName, email: em.data }];
    } else {
      people = parsePeople(input.people ?? "");
      if (!people.length) return { errors: { people: "Paste at least one person (First, Last, email)" } };
      if (people.length > MAX_BATCH) return { errors: { people: `Please add at most ${MAX_BATCH} people at a time` } };
    }

    const inviterName = `${admin.firstName} ${admin.lastName}`.trim();
    const results: InviteResult[] = [];
    const seen = new Set<string>();

    for (const p of people) {
      if (p.problem || !p.email || !p.firstName) {
        results.push({ line: p.line, email: p.email, outcome: "error", detail: p.problem ?? "Couldn't read this line" });
        continue;
      }
      if (seen.has(p.email)) {
        results.push({ line: p.line, email: p.email, outcome: "error", detail: "Listed twice — skipped the repeat" });
        continue;
      }
      seen.add(p.email);
      try {
        // One login per person: reuse the account if they're already in the system.
        let [user] = await db.select().from(schema.users).where(eq(schema.users.email, p.email)).limit(1);
        if (!user) {
          [user] = await db
            .insert(schema.users)
            .values({ email: p.email, firstName: p.firstName, lastName: p.lastName ?? "-" })
            .onConflictDoNothing()
            .returning();
          if (!user) [user] = await db.select().from(schema.users).where(eq(schema.users.email, p.email)).limit(1);
        }

        const [existing] = await db
          .select()
          .from(schema.enrollments)
          .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.cohortId, cohort.cohort.id)))
          .limit(1);
        if (existing) {
          results.push({ line: p.line, email: p.email, outcome: "already", detail: "Already in this cohort (use Resend invite below if needed)" });
          continue;
        }

        const [enr] = await db
          .insert(schema.enrollments)
          .values({
            userId: user.id,
            cohortId: cohort.cohort.id,
            role: input.role,
            jobFunctionId,
            title: input.title || null,
            invitedAt: new Date(),
            invitedBy: admin.id,
          })
          .returning({ id: schema.enrollments.id });
        await db
          .insert(schema.events)
          .values({ cohortId: cohort.cohort.id, enrollmentId: enr.id, type: "invited", data: { by: admin.id } })
          .catch((err) => reportError("invite-event", err));

        if (send) {
          const sent = await sendInviteEmail({
            email: p.email,
            firstName: user.firstName,
            cohortSlug: cohort.cohort.slug,
            cohortName: cohort.cohort.name,
            orgName: cohort.orgName,
            inviterName,
          });
          if (sent.delivered) {
            await db.update(schema.enrollments).set({ inviteSentAt: new Date() }).where(eq(schema.enrollments.id, enr.id));
            results.push({ line: p.line, email: p.email, outcome: "invited", detail: "Added and invite emailed" });
          } else {
            results.push({
              line: p.line,
              email: p.email,
              outcome: "email_failed",
              detail: `Added, but the invite email failed${sent.error ? ` (Error ID ${sent.error.id})` : ""}. Use Resend invite.`,
            });
          }
        } else {
          results.push({ line: p.line, email: p.email, outcome: "added", detail: "Added (no email sent)" });
        }
      } catch (err) {
        const info = reportError("invite-person", err, { email: p.email.replace(/^(.).*(@.*)$/, "$1***$2") });
        results.push({ line: p.line, email: p.email, outcome: "error", detail: `Something went wrong (Error ID ${info.id})` });
      }
    }

    revalidatePath("/admin/people");
    const n = (o: InviteResult["outcome"]) => results.filter((r) => r.outcome === o).length;
    const added = n("invited") + n("added") + n("email_failed");
    const parts = [`${added} added`];
    if (send) parts.push(`${n("invited")} invite${n("invited") === 1 ? "" : "s"} emailed`);
    if (n("email_failed")) parts.push(`${n("email_failed")} email${n("email_failed") === 1 ? "" : "s"} failed`);
    if (n("already")) parts.push(`${n("already")} already in this cohort`);
    if (n("error")) parts.push(`${n("error")} line${n("error") === 1 ? "" : "s"} couldn't be used`);
    return { results, message: parts.join(" · ") };
  } catch (err) {
    return { error: reportError("invite-people", err) };
  }
}

/** Re-send the invite email for one enrollment. */
export async function resendInvite(_prev: { message?: string; ok?: boolean }, formData: FormData) {
  const enrollmentId = String(formData.get("enrollmentId") ?? "");
  try {
    const admin = await requireSuperAdmin();
    if (!z.string().uuid().safeParse(enrollmentId).success) return { ok: false, message: "Invalid person" };
    const db = getDb();
    const [row] = await db
      .select({ enrollment: schema.enrollments, user: schema.users, cohort: schema.cohorts, orgName: schema.organizations.name })
      .from(schema.enrollments)
      .innerJoin(schema.users, eq(schema.enrollments.userId, schema.users.id))
      .innerJoin(schema.cohorts, eq(schema.enrollments.cohortId, schema.cohorts.id))
      .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
      .where(eq(schema.enrollments.id, enrollmentId))
      .limit(1);
    if (!row) return { ok: false, message: "Person not found" };
    const sent = await sendInviteEmail({
      email: row.user.email,
      firstName: row.user.firstName,
      cohortSlug: row.cohort.slug,
      cohortName: row.cohort.name,
      orgName: row.orgName,
      inviterName: `${admin.firstName} ${admin.lastName}`.trim(),
    });
    if (!sent.delivered) return { ok: false, message: `Email failed${sent.error ? ` (Error ID ${sent.error.id})` : ""}` };
    await db
      .update(schema.enrollments)
      .set({ inviteSentAt: new Date(), invitedAt: row.enrollment.invitedAt ?? new Date(), invitedBy: row.enrollment.invitedBy ?? admin.id })
      .where(eq(schema.enrollments.id, enrollmentId));
    revalidatePath("/admin/people");
    return { ok: true, message: "Sent" };
  } catch (err) {
    const info = reportError("resend-invite", err, { enrollmentId });
    return { ok: false, message: `Failed (Error ID ${info.id})` };
  }
}
