"use server";

import { and, eq, gt, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { AppError, isErrorMode, reportError, type ErrorInfo } from "@/lib/errors";
import { isCohortOpen, isValidSlug } from "@/lib/cohorts";
import {
  clientIp,
  createSession,
  destroyAllSessionsFor,
  destroySession,
  getCurrentUser,
  newToken,
  sha256,
} from "@/lib/session";
import { isRateLimited, recordAttempt, RATE_LIMIT_MINUTES } from "@/lib/rate-limit";
import { appBaseUrl, sendEmail } from "@/lib/email";

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo;
  values?: Record<string, string>;
  devLink?: string; // reset link shown on screen when ERROR_MODE is on and email isn't configured
};

const BAD_LOGIN = "That email and password don't match. Please try again.";
// Used when the email doesn't exist so failed logins take about the same time.
const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "0".repeat(128);

function fieldErrors(issues: z.core.$ZodIssue[]) {
  const errors: Record<string, string> = {};
  for (const issue of issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return errors;
}

const slugField = z.string().refine((s) => s === "" || isValidSlug(s), "Invalid program link");
const emailField = z.string().trim().toLowerCase().max(254).email("Please enter a valid email");
const passwordField = z.string().min(8, "Use at least 8 characters").max(200, "That password is too long");

/* ------------------------------------------------------------------ */
/* Sign in                                                             */
/* ------------------------------------------------------------------ */

const LoginSchema = z.object({
  cohortSlug: slugField, // "" when signing in to /admin
  email: emailField,
  password: z.string().min(1, "Please enter your password").max(200),
});

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues), values };
  const { cohortSlug, email, password } = parsed.data;
  const adminMode = cohortSlug === "";

  let destination: string;
  try {
    const ip = await clientIp();
    if (await isRateLimited("login", email, ip)) {
      return {
        message: `Too many sign-in attempts. Please wait ${RATE_LIMIT_MINUTES} minutes, or reset your password.`,
        values,
      };
    }

    const db = getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) {
      await recordAttempt("login", email, ip, false);
      return { errors: { password: BAD_LOGIN }, values };
    }

    if (adminMode && user.platformRole !== "super_admin") {
      await recordAttempt("login", email, ip, false);
      return { message: "This account doesn't have admin access.", values };
    }

    await recordAttempt("login", email, ip, true);
    await createSession(user.id);

    if (adminMode) {
      destination = "/admin";
    } else {
      const [cohort] = await db.select().from(schema.cohorts).where(eq(schema.cohorts.slug, cohortSlug)).limit(1);
      if (!cohort) throw new AppError("COHORT_NOT_FOUND", "We couldn't find this program.", { details: { cohortSlug } });
      const [enr] = await db
        .select({ id: schema.enrollments.id })
        .from(schema.enrollments)
        .where(and(eq(schema.enrollments.userId, user.id), eq(schema.enrollments.cohortId, cohort.id)))
        .limit(1);
      destination = enr ? `/c/${cohortSlug}/me` : `/c/${cohortSlug}/join`;
    }
  } catch (err) {
    return { error: reportError("login-action", err, { cohortSlug: cohortSlug || "(admin)" }), values };
  }
  redirect(destination); // outside try: redirect() works by throwing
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
/* Forgot password                                                     */
/* ------------------------------------------------------------------ */

const ForgotSchema = z.object({ cohortSlug: slugField, email: emailField });
const RESET_MINUTES = 60;

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = ForgotSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues), values };
  const { cohortSlug, email } = parsed.data;

  // Same message whether or not the account exists (don't reveal who's registered).
  const done: FormState = {
    ok: true,
    message: `If an account exists for ${email}, we've sent a link to reset the password. It expires in ${RESET_MINUTES} minutes. Check your spam folder if you don't see it.`,
  };

  try {
    const ip = await clientIp();
    if (await isRateLimited("reset_request", email, ip)) {
      return { message: `Too many reset requests. Please wait ${RATE_LIMIT_MINUTES} minutes and try again.`, values };
    }
    await recordAttempt("reset_request", email, ip, true);

    const db = getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (!user) return done;

    const token = newToken();
    await db.insert(schema.passwordResetTokens).values({
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
      cohortSlug: cohortSlug || null,
    });

    const path = cohortSlug ? `/c/${cohortSlug}/reset/${token}` : `/admin/reset/${token}`;
    const link = `${appBaseUrl()}${path}`;
    const sent = await sendEmail({
      to: user.email,
      subject: "Reset your SkillLadder password",
      text: `Hi ${user.firstName},\n\nUse this link to set a new password (it expires in ${RESET_MINUTES} minutes):\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
      html: `<p>Hi ${escapeHtml(user.firstName)},</p><p><a href="${link}">Set a new password</a> (this link expires in ${RESET_MINUTES} minutes).</p><p>If you didn't ask for this, you can ignore this email.</p>`,
    });

    if (!sent.delivered && isErrorMode()) return { ...done, devLink: path, error: sent.error };
    return done;
  } catch (err) {
    return { error: reportError("forgot-password-action", err, { cohortSlug }), values };
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/* ------------------------------------------------------------------ */
/* Reset password                                                      */
/* ------------------------------------------------------------------ */

const ResetSchema = z
  .object({
    token: z.string().min(20).max(200),
    password: passwordField,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

/** Look up a usable (unexpired, unused) reset token. Used by the page and the action. */
export async function findResetToken(token: string) {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .select()
    .from(schema.passwordResetTokens)
    .where(
      and(
        eq(schema.passwordResetTokens.tokenHash, sha256(token)),
        isNull(schema.passwordResetTokens.usedAt),
        gt(schema.passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = ResetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues) };
  const { token, password } = parsed.data;

  let destination: string;
  try {
    const row = await findResetToken(token);
    if (!row) {
      return { message: "This reset link has expired or was already used. Please request a new one." };
    }
    const db = getDb();
    // Mark used first so the same link can't be used twice in parallel.
    const claimed = await db
      .update(schema.passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.passwordResetTokens.id, row.id), isNull(schema.passwordResetTokens.usedAt)))
      .returning({ id: schema.passwordResetTokens.id });
    if (!claimed.length) {
      return { message: "This reset link was already used. Please request a new one." };
    }

    await db
      .update(schema.users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(schema.users.id, row.userId));
    await destroyAllSessionsFor(row.userId); // sign out other devices
    await createSession(row.userId);

    destination = row.cohortSlug ? `/c/${row.cohortSlug}/me` : "/admin";
  } catch (err) {
    return { error: reportError("reset-password-action", err) };
  }
  redirect(destination);
}

/* ------------------------------------------------------------------ */
/* Join a cohort with an existing account                              */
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
    if (!isCohortOpen(cohort.status)) return { message: "Registration for this program isn't open.", values };

    const [jf] = await db
      .select()
      .from(schema.jobFunctions)
      .where(and(eq(schema.jobFunctions.id, input.jobFunctionId), eq(schema.jobFunctions.cohortId, cohort.id)))
      .limit(1);
    if (!jf) return { errors: { jobFunctionId: "Please choose your job function" }, values };

    const inserted = await db
      .insert(schema.enrollments)
      .values({
        userId: user.id,
        cohortId: cohort.id,
        jobFunctionId: jf.id,
        title: input.title || null,
        consentAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: schema.enrollments.id });

    if (inserted.length) {
      await db
        .insert(schema.events)
        .values({ cohortId: cohort.id, enrollmentId: inserted[0].id, type: "joined_cohort" })
        .catch((err) => reportError("join-event-log", err));
    }
  } catch (err) {
    return { error: reportError("join-cohort-action", err, { cohortSlug: input.cohortSlug }), values };
  }
  redirect(`/c/${input.cohortSlug}/me`);
}
