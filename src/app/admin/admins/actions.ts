"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { requireSuperAdmin } from "@/lib/admin";
import { appBaseUrl, sendEmail } from "@/lib/email";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";

export type AddAdminState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<string, string>>;
  error?: ErrorInfo;
};

const AddSchema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name").max(80),
  lastName: z.string().trim().min(1, "Enter a last name").max(80),
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email"),
  sendEmail: z.string().optional(),
});

/** Add a Super Admin: creates the account if needed, grants access, optionally emails a sign-in link. */
export async function addSuperAdmin(_prev: AddAdminState, formData: FormData): Promise<AddAdminState> {
  const parsed = AddSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors };
  }
  const { firstName, lastName, email } = parsed.data;
  try {
    const me = await requireSuperAdmin();
    const db = getDb();
    let [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (user?.isSample) throw new AppError("SAMPLE", "That email belongs to a sample record.");
    if (user?.platformRole === "super_admin") return { ok: true, message: `${user.firstName} ${user.lastName} is already a Super Admin.` };

    if (user) {
      await db.update(schema.users).set({ platformRole: "super_admin" }).where(eq(schema.users.id, user.id));
    } else {
      [user] = await db
        .insert(schema.users)
        .values({ email, firstName, lastName, platformRole: "super_admin" })
        .returning();
    }

    let emailNote = "";
    if (parsed.data.sendEmail === "on") {
      const link = `${appBaseUrl()}/admin/login?email=${encodeURIComponent(email)}`;
      const sent = await sendEmail({
        to: email,
        subject: "You're now a SkillLadder Super Admin",
        text: `Hi ${user.firstName},\n\n${me.firstName} ${me.lastName} has made you a Super Admin on SkillLadder. You can manage cohorts, people, questions and results.\n\nSign in here (we'll email you a 6-digit code, no password needed):\n${link}`,
        html: `<p>Hi ${escapeHtml(user.firstName)},</p><p>${escapeHtml(`${me.firstName} ${me.lastName}`)} has made you a <strong>Super Admin</strong> on SkillLadder. You can manage cohorts, people, questions and results.</p><p><a href="${link}" style="display:inline-block;background:#0267ba;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Sign in</a></p><p>We'll email you a 6-digit code. No password needed.</p>`,
      });
      emailNote = sent.delivered ? " A sign-in email is on its way." : ` The email couldn't be sent${sent.error ? ` (Error ID ${sent.error.id})` : ""}; they can sign in at /admin/login.`;
    }
    revalidatePath("/admin/admins");
    return { ok: true, message: `${user.firstName} ${user.lastName} is now a Super Admin.${emailNote}` };
  } catch (err) {
    if (err instanceof AppError) return { errors: { email: err.userMessage } };
    return { error: reportError("add-super-admin", err) };
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
