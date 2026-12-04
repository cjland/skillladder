"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSuperAdmin } from "@/lib/admin";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";

export type CohortFormState = {
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo;
  message?: string;
  values?: Record<string, string>;
};

const SLUG = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const HEX = /^#(?:[0-9a-fA-F]{3}){1,2}$/;
const RESERVED = new Set(["admin", "api", "login", "demo-reserved"]);

const CohortSchema = z
  .object({
    orgMode: z.enum(["existing", "new"]),
    orgId: z.string().optional(),
    orgName: z.string().trim().max(120).optional(),
    primaryColor: z.string().trim().optional(),
    logoUrl: z.string().trim().max(500).optional(),
    subjectId: z.string().uuid("Choose a subject"),
    name: z.string().trim().min(3, "Give the cohort a name").max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(SLUG, "Use 3–64 lowercase letters, numbers and dashes (e.g. hope-food-bank-2027)")
      .refine((s) => !RESERVED.has(s), "That link name is reserved"),
    status: z.enum(["draft", "registration", "active", "closed"]),
    welcomeMessage: z.string().trim().max(1000).optional(),
    jobFunctions: z.string().max(2000),
    showLevelToLearner: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.orgMode === "existing" && !z.string().uuid().safeParse(v.orgId).success) {
      ctx.addIssue({ code: "custom", path: ["orgId"], message: "Choose an organization" });
    }
    if (v.orgMode === "new" && (!v.orgName || v.orgName.length < 2)) {
      ctx.addIssue({ code: "custom", path: ["orgName"], message: "Enter the organization's name" });
    }
    if (v.primaryColor && !HEX.test(v.primaryColor)) {
      ctx.addIssue({ code: "custom", path: ["primaryColor"], message: "Use a color like #0f766e" });
    }
    if (v.logoUrl && !/^https?:\/\/\S+$/i.test(v.logoUrl)) {
      ctx.addIssue({ code: "custom", path: ["logoUrl"], message: "Use a full https:// link to an image" });
    }
  });

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export async function createCohort(_prev: CohortFormState, formData: FormData): Promise<CohortFormState> {
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = CohortSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values };
  }
  const v = parsed.data;
  const jobFunctions = Array.from(
    new Set(
      v.jobFunctions
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.slice(0, 80)),
    ),
  );
  if (!jobFunctions.length) return { errors: { jobFunctions: "Add at least one job function" }, values };
  if (jobFunctions.length > 20) return { errors: { jobFunctions: "Keep it to 20 or fewer" }, values };

  let slug: string;
  try {
    await requireSuperAdmin();
    const db = getDb();
    const [taken] = await db.select({ id: schema.cohorts.id }).from(schema.cohorts).where(eq(schema.cohorts.slug, v.slug)).limit(1);
    if (taken) return { errors: { slug: "That link is already used by another cohort" }, values };
    const [subject] = await db.select().from(schema.subjects).where(eq(schema.subjects.id, v.subjectId)).limit(1);
    if (!subject) return { errors: { subjectId: "Choose a subject" }, values };

    let orgId: string;
    if (v.orgMode === "existing") {
      const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, v.orgId!)).limit(1);
      if (!org) return { errors: { orgId: "Choose an organization" }, values };
      orgId = org.id;
      // Optional branding updates for an existing org.
      const patch: Partial<typeof schema.organizations.$inferInsert> = {};
      if (v.primaryColor) patch.primaryColor = v.primaryColor;
      if (v.logoUrl) patch.logoUrl = v.logoUrl;
      if (Object.keys(patch).length) await db.update(schema.organizations).set(patch).where(eq(schema.organizations.id, org.id));
    } else {
      let orgSlug = slugify(v.orgName!) || "org";
      const [clash] = await db.select({ id: schema.organizations.id }).from(schema.organizations).where(eq(schema.organizations.slug, orgSlug)).limit(1);
      if (clash) orgSlug = `${orgSlug}-${Math.random().toString(36).slice(2, 6)}`;
      const [org] = await db
        .insert(schema.organizations)
        .values({
          slug: orgSlug,
          name: v.orgName!,
          primaryColor: v.primaryColor || "#0267ba",
          logoUrl: v.logoUrl || null,
        })
        .returning({ id: schema.organizations.id });
      orgId = org.id;
    }

    const [cohort] = await db
      .insert(schema.cohorts)
      .values({
        orgId,
        subjectId: subject.id,
        slug: v.slug,
        name: v.name,
        status: v.status,
        welcomeMessage: v.welcomeMessage || null,
        visibilityNotice: "Your organization's program administrators will be able to see your assessment results and progress.",
        showLevelToLearner: v.showLevelToLearner === "on",
      })
      .returning({ id: schema.cohorts.id, slug: schema.cohorts.slug });
    await db.insert(schema.jobFunctions).values(jobFunctions.map((name, i) => ({ cohortId: cohort.id, name, sort: i })));
    slug = cohort.slug;
  } catch (err) {
    return { error: reportError("create-cohort", err), values };
  }
  redirect(`/admin/cohorts?notice=${encodeURIComponent(`Cohort created. Its link is /c/${slug}`)}`);
}

/** Change a cohort's status (draft / registration / active / closed). */
export async function setCohortStatus(formData: FormData) {
  let msg: string;
  let key: "notice" | "problem" = "notice";
  try {
    await requireSuperAdmin();
    const cohortId = z.string().uuid().parse(formData.get("cohortId"));
    const status = z.enum(["draft", "registration", "active", "closed"]).parse(formData.get("status"));
    const gone = await getDb()
      .update(schema.cohorts)
      .set({ status })
      .where(eq(schema.cohorts.id, cohortId))
      .returning({ name: schema.cohorts.name });
    if (!gone.length) throw new AppError("NOT_FOUND", "Cohort not found.");
    msg = `${gone[0].name}: status set to ${status}.`;
  } catch (err) {
    const info = reportError("set-cohort-status", err);
    key = "problem";
    msg = err instanceof AppError ? err.userMessage : `Something went wrong (Error ID ${info.id})`;
  }
  redirect(`/admin/cohorts?${key}=${encodeURIComponent(msg)}`);
}
