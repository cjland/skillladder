"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { hashPassword } from "@/lib/password";

export type RegisterState = {
  ok: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
};

const RegisterSchema = z.object({
  cohortSlug: z.string().min(1),
  firstName: z.string().trim().min(1, "Please enter your first name"),
  lastName: z.string().trim().min(1, "Please enter your last name"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters"),
  jobFunctionId: z.string().uuid("Please choose your job function"),
  title: z.string().trim().max(120).optional(),
  consent: z.literal("on", { message: "Please confirm you've read this" }),
});

export async function register(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const parsed = RegisterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      errors[key] ??= issue.message;
    }
    return { ok: false, errors };
  }
  const input = parsed.data;
  const db = getDb();

  const [cohort] = await db
    .select()
    .from(schema.cohorts)
    .where(eq(schema.cohorts.slug, input.cohortSlug))
    .limit(1);
  if (!cohort || !(cohort.status === "registration" || cohort.status === "active")) {
    return { ok: false, message: "Registration for this program isn't open." };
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
  if (!jf) return { ok: false, errors: { jobFunctionId: "Please choose your job function" } };

  const [existing] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, input.email))
    .limit(1);
  if (existing) {
    // Don't reveal more than needed; sign-in flow will handle joining new cohorts.
    return {
      ok: false,
      message:
        "An account with this email already exists. Please sign in instead (or reset your password).",
    };
  }

  const [user] = await db
    .insert(schema.users)
    .values({
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      passwordHash: await hashPassword(input.password),
    })
    .returning({ id: schema.users.id });

  const [enrollment] = await db
    .insert(schema.enrollments)
    .values({
      userId: user.id,
      cohortId: cohort.id,
      jobFunctionId: jf.id,
      title: input.title || null,
      consentAt: new Date(),
    })
    .returning({ id: schema.enrollments.id });

  await db.insert(schema.events).values({
    cohortId: cohort.id,
    enrollmentId: enrollment.id,
    type: "registered",
  });

  return {
    ok: true,
    message: `Thanks, ${input.firstName}! Your profile is set up. Next step: a short skills check.`,
  };
}
