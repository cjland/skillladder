"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";
import { isCohortOpen, isValidSlug } from "@/lib/cohorts";
import { clientIp, createSession, destroySession, getCurrentUser } from "@/lib/session";
import { isRateLimited, recordAttempt, RATE_LIMIT_MINUTES } from "@/lib/rate-limit";
import { CODE_MINUTES, createAndSendCode, verifyCode } from "@/lib/login-codes";

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo;
  values?: Record<string, string>;
};

export type CodeRequestState = FormState & {
  step?: "email" | "code";
  email?: string;
  noAccount?: boolean;
  devCode?: string; // ERROR_MODE only, when the email couldn't be sent
  sentNotice?: string;
};

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const errors: Record<string, string> = {};
  for (const issue of issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

const slugField = z.string().refine((s) => s === "" || isValidSlug(s), "Invalid program link");
const emailField = z.string().trim().toLowerCase().max(254).email("Please enter a valid email");

/* ------------------------------------------------------------------ */
/* Step 1: send a sign-in code                                         */
/* ------------------------------------------------------------------ */

const RequestSchema = z.object({ cohortSlug: slugField, email: emailField });

export async function requestCode(_prev: CodeRequestState, formData: FormData): Promise<CodeRequestState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = RequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { step: "email", errors: fieldErrors(parsed.error.issues), values };
  const { cohortSlug, email } = parsed.data;
  const adminMode = cohortSlug === "";

  try {
    const ip = await clientIp();
    if (await isRateLimited("code_request", email, ip)) {
      return {
        step: "email",
        message: `Too many codes requested. Please wait ${RATE_LIMIT_MINUTES} minutes and try again.`,
        values,
      };
    }
    await recordAttempt("code_request", email, ip, true);

    const db = getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);

    // Admin sign-in never reveals whether an email exists or is an admin.
    const adminNotice = `If ${email} belongs to an administrator, we've sent a 6-digit code. It expires in ${CODE_MINUTES} minutes.`;
    if (adminMode && (!user || user.platformRole !== "super_admin")) {
      return { step: "code", email, sentNotice: adminNotice };
    }
    if (!user) {
      // Learners: say so plainly, with a way to create a profile (typos happen).
      return { step: "email", noAccount: true, values };
    }

    let cohortName: string | undefined;
    if (!adminMode) {
      const [c] = await db
        .select({ name: schema.cohorts.name })
        .from(schema.cohorts)
        .where(eq(schema.cohorts.slug, cohortSlug))
        .limit(1);
      cohortName = c?.name;
    }
    const sent = await createAndSendCode({
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      cohortSlug: adminMode ? null : cohortSlug,
      cohortName,
    });
    return {
      step: "code",
      email,
      devCode: sent.devCode,
      error: sent.delivered ? undefined : sent.error,
      sentNotice: adminMode
        ? adminNotice
        : `We sent a 6-digit code to ${email}. It expires in ${CODE_MINUTES} minutes. Check your spam folder if you don't see it.`,
    };
  } catch (err) {
    return { step: "email", error: reportError("request-code", err, { cohortSlug: cohortSlug || "(admin)" }), values };
  }
}

/* ------------------------------------------------------------------ */
/* Step 2: check the code and sign in                                  */
/* ------------------------------------------------------------------ */

const VerifySchema = z.object({
  cohortSlug: slugField,
  email: emailField,
  code: z.string().trim().regex(/^\d[\d\s-]{4,8}\d$/, "Enter the 6-digit code from the email"),
});

export async function verifyLoginCode(_prev: CodeRequestState, formData: FormData): Promise<CodeRequestState> {
  const email = String(formData.get("email") ?? "");
  const parsed = VerifySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { step: "code", email, errors: fieldErrors(parsed.error.issues) };
  const { cohortSlug, code } = parsed.data;
  const adminMode = cohortSlug === "";

  let destination: string;
  try {
    const ip = await clientIp();
    if (await isRateLimited("code_verify", parsed.data.email, ip)) {
      return {
        step: "code",
        email,
        message: `Too many wrong codes. Please wait ${RATE_LIMIT_MINUTES} minutes and request a new code.`,
      };
    }
    const db = getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email)).limit(1);
    const result = user ? await verifyCode(user.id, code) : ({ ok: false, reason: "wrong" } as const);
    if (!result.ok || !user || (adminMode && user.platformRole !== "super_admin")) {
      await recordAttempt("code_verify", parsed.data.email, ip, false);
      const msg =
        result.ok === false && result.reason === "expired"
          ? "That code has expired. Please request a new one."
          : result.ok === false && result.reason === "too_many"
            ? "Too many wrong tries for this code. Please request a new one."
            : "That code isn't right. Check the email and try again.";
      return { step: "code", email, errors: { code: msg } };
    }
    await recordAttempt("code_verify", parsed.data.email, ip, true);
    await createSession(user.id);
    await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));

    if (adminMode) {
      destination = "/admin";
    } else {
      const [row] = await db
        .select({ enrollment: schema.enrollments })
        .from(schema.enrollments)
        .innerJoin(schema.cohorts, eq(schema.enrollments.cohortId, schema.cohorts.id))
        .where(and(eq(schema.cohorts.slug, cohortSlug), eq(schema.enrollments.userId, user.id)))
        .limit(1);
      // Invited people (or anyone missing the profile step) finish their profile first.
      destination = row?.enrollment.consentAt ? `/c/${cohortSlug}/me` : `/c/${cohortSlug}/join`;
      if (row && !row.enrollment.consentAt) {
        await db
          .insert(schema.events)
          .values({ cohortId: row.enrollment.cohortId, enrollmentId: row.enrollment.id, type: "first_sign_in" })
          .catch(() => {});
      }
    }
  } catch (err) {
    return { step: "code", email, error: reportError("verify-code", err, { cohortSlug: cohortSlug || "(admin)" }) };
  }
  redirect(destination);
}

/* ------------------------------------------------------------------ */
/* Sign out                                                            */
/* ------------------------------------------------------------------ */

export async function logout(formData: FormData): Promise<void> {
  const slug = String(formData.get("cohortSlug") ?? "");
  try {
    await destroySession();
  } catch (err) {
    reportError("logout-action", err);
  }
  redirect(slug && isValidSlug(slug) ? `/c/${slug}/login?signedOut=1` : "/admin/login?signedOut=1");
}

/* ------------------------------------------------------------------ */
/* Join a cohort / finish an invited profile                           */
/* ------------------------------------------------------------------ */

const JoinSchema = z.object({
  cohortSlug: z.string().refine(isValidSlug, "Invalid program link"),
  jobFunctionId: z.string().uuid("Please choose your job function"),
  title: z.string().trim().max(120, "Keep this under 120 characters").optional(),
  consent: z.literal("on", { message: "Please confirm you've read this" }),
});

export async function joinCohort(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    jobFunctionId: String(formData.get("jobFunctionId") ?? ""),
    title: String(formData.get("title") ?? ""),
  };
  const parsed = JoinSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues), values };
  const input = parsed.data;

  try {
    const user = await getCurrentUser();
    if (!user) return { message: "Your session has ended. Please sign in again.", values };

    const db = getDb();
    const [cohort] = await db.select().from(schema.cohorts).where(eq(schema.cohorts.slug, input.cohortSlug)).limit(1);
    if (!cohort) throw new AppError("COHORT_NOT_FOUND", "We couldn't find this program.", { details: input });

    const [existing] = await db
      .select()
      .from(schema.enrollments)
      .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.cohortId, cohort.id)))
      .limit(1);
    // New joiners need the cohort to be open; invited people can always finish their profile.
    if (!existing && !isCohortOpen(cohort.status)) return { message: "Registration for this program isn't open.", values };

    const [jf] = await db
      .select()
      .from(schema.jobFunctions)
      .where(and(eq(schema.jobFunctions.id, input.jobFunctionId), eq(schema.jobFunctions.cohortId, cohort.id)))
      .limit(1);
    if (!jf) return { errors: { jobFunctionId: "Please choose your job function" }, values };

    if (existing) {
      await db
        .update(schema.enrollments)
        .set({ jobFunctionId: jf.id, title: input.title || existing.title, consentAt: new Date() })
        .where(eq(schema.enrollments.id, existing.id));
      await db
        .insert(schema.events)
        .values({ cohortId: cohort.id, enrollmentId: existing.id, type: "profile_completed" })
        .catch((err) => reportError("join-event-log", err));
    } else {
      const [inserted] = await db
        .insert(schema.enrollments)
        .values({ userId: user.id, cohortId: cohort.id, jobFunctionId: jf.id, title: input.title || null, consentAt: new Date() })
        .returning({ id: schema.enrollments.id });
      await db
        .insert(schema.events)
        .values({ cohortId: cohort.id, enrollmentId: inserted.id, type: "joined_cohort" })
        .catch((err) => reportError("join-event-log", err));
    }
  } catch (err) {
    return { error: reportError("join-cohort-action", err, { cohortSlug: input.cohortSlug }), values };
  }
  redirect(`/c/${input.cohortSlug}/me?welcome=1`);
}
