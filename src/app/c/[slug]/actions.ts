"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";
import { isValidSlug } from "@/lib/cohorts";
import { CODE_MINUTES, createAndSendCode } from "@/lib/login-codes";

export type RegisterState = {
  ok: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo; // unexpected failure; includes debug details when ERROR_MODE is on
  values?: Record<string, string>; // echo back so the form isn't wiped on error
  // After success: confirm the email with a sign-in code.
  email?: string;
  devCode?: string;
  sentNotice?: string;
};

const RegisterSchema = z.object({
  cohortSlug: z.string().refine(isValidSlug, "Invalid program link"),
  firstName: z.string().trim().min(1, "Please enter your first name").max(80, "Too long"),
  lastName: z.string().trim().min(1, "Please enter your last name").max(80, "Too long"),
  email: z.string().trim().toLowerCase().max(254).email("Please enter a valid email"),
  jobFunctionId: z.string().uuid("Please choose your job function"),
  title: z.string().trim().max(120, "Keep this under 120 characters").optional(),
  consent: z.literal("on", { message: "Please confirm you've read this" }),
});

function echo(formData: FormData): Record<string, string> {
  const keep = ["firstName", "lastName", "email", "jobFunctionId", "title"];
  const out: Record<string, string> = {};
  for (const k of keep) {
    const v = formData.get(k);
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function isUniqueViolation(err: unknown): boolean {
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === "object"; i++) {
    if ((e as { code?: unknown }).code === "23505") return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

export async function register(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const values = echo(formData);

  const parsed = RegisterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= issue.message;
    }
    return { ok: false, errors, values };
  }
  const input = parsed.data;

  try {
    const db = getDb();

    const [cohort] = await db
      .select()
      .from(schema.cohorts)
      .where(eq(schema.cohorts.slug, input.cohortSlug))
      .limit(1);
    if (!cohort) {
      throw new AppError("COHORT_NOT_FOUND", "We couldn't find this program. Please check your link.", {
        details: { cohortSlug: input.cohortSlug },
      });
    }
    if (!(cohort.status === "registration" || cohort.status === "active")) {
      return { ok: false, message: "Registration for this program isn't open.", values };
    }

    // Job function must belong to this cohort (keeps cohorts siloed).
    const [jf] = await db
      .select()
      .from(schema.jobFunctions)
      .where(
        and(
          eq(schema.jobFunctions.id, input.jobFunctionId),
          eq(schema.jobFunctions.cohortId, cohort.id),
        ),
      )
      .limit(1);
    if (!jf) return { ok: false, errors: { jobFunctionId: "Please choose your job function" }, values };

    const [existing] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, input.email))
      .limit(1);
    if (existing) {
      return {
        ok: false,
        errors: { email: "An account with this email already exists. Please sign in instead." },
        values,
      };
    }

    let userId: string;
    try {
      const [user] = await db
        .insert(schema.users)
        .values({
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
        })
        .returning({ id: schema.users.id });
      userId = user.id;
    } catch (err) {
      // Two submissions at once with the same email.
      if (isUniqueViolation(err)) {
        return {
          ok: false,
          errors: { email: "An account with this email already exists. Please sign in instead." },
          values,
        };
      }
      throw err;
    }

    // The neon-http driver has no multi-statement transactions; if this
    // insert fails, remove the user we just created so they can retry cleanly.
    let enrollmentId: string;
    try {
      const [enrollment] = await db
        .insert(schema.enrollments)
        .values({
          userId,
          cohortId: cohort.id,
          jobFunctionId: jf.id,
          title: input.title || null,
          consentAt: new Date(),
        })
        .returning({ id: schema.enrollments.id });
      enrollmentId = enrollment.id;
    } catch (err) {
      await db.delete(schema.users).where(eq(schema.users.id, userId)).catch(() => {});
      throw new AppError("ENROLLMENT_FAILED", "We couldn't finish setting up your profile. Please try again.", {
        cause: err,
        details: { cohortId: cohort.id },
      });
    }

    // Activity log is non-critical: log failures but don't fail registration.
    await db
      .insert(schema.events)
      .values({ cohortId: cohort.id, enrollmentId, type: "registered" })
      .catch((err) => reportError("register-event-log", err, { enrollmentId }));

    // Confirm the email with a sign-in code (no passwords).
    const sent = await createAndSendCode({
      userId,
      email: input.email,
      firstName: input.firstName,
      cohortSlug: cohort.slug,
      cohortName: cohort.name,
    });
    return {
      ok: true,
      email: input.email,
      devCode: sent.devCode,
      error: sent.delivered ? undefined : sent.error,
      sentNotice: `Almost done! We sent a 6-digit code to ${input.email} to confirm it's you. It expires in ${CODE_MINUTES} minutes.`,
    };
  } catch (err) {
    const info = reportError("register-action", err, {
      cohortSlug: input.cohortSlug,
      email: input.email.replace(/^(.).*(@.*)$/, "$1***$2"), // masked
    });
    return { ok: false, error: info, values };
  }
}
