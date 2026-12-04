import "server-only";
import { createHash, randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appBaseUrl, sendEmail } from "@/lib/email";
import { isErrorMode, reportError, type ErrorInfo } from "@/lib/errors";

/**
 * Passwordless sign-in: a 6-digit code is emailed and must be entered within
 * CODE_MINUTES. Only a hash is stored; each code allows MAX_TRIES guesses and
 * is single-use. Requesting a new code doesn't cancel an older unexpired one,
 * so a slow email doesn't lock anyone out.
 */
export const CODE_MINUTES = 10;
const MAX_TRIES = 5;

function hashCode(codeId: string, code: string) {
  return createHash("sha256").update(`${codeId}:${code}`).digest("hex");
}

/** 6 digits, no leading-zero surprises when typed into a phone keypad. */
function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export type SendCodeResult = { delivered: boolean; devCode?: string; error?: ErrorInfo };

export async function createAndSendCode(opts: {
  userId: string;
  email: string;
  firstName: string;
  cohortSlug: string | null;
  cohortName?: string;
}): Promise<SendCodeResult> {
  const db = getDb();
  const code = newCode();
  const [row] = await db
    .insert(schema.loginCodes)
    .values({
      userId: opts.userId,
      codeHash: "pending",
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000),
      cohortSlug: opts.cohortSlug,
    })
    .returning({ id: schema.loginCodes.id });
  await db.update(schema.loginCodes).set({ codeHash: hashCode(row.id, code) }).where(eq(schema.loginCodes.id, row.id));

  const where = opts.cohortName ? ` for ${opts.cohortName}` : "";
  const sent = await sendEmail({
    to: opts.email,
    subject: `Your SkillLadder sign-in code: ${code}`,
    text: `Hi ${opts.firstName},\n\nYour SkillLadder sign-in code${where} is:\n\n    ${code}\n\nIt expires in ${CODE_MINUTES} minutes. If you didn't ask for this, you can ignore this email.`,
    html: `<p>Hi ${escapeHtml(opts.firstName)},</p><p>Your SkillLadder sign-in code${escapeHtml(where)} is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;font-family:monospace">${code}</p><p>It expires in ${CODE_MINUTES} minutes. If you didn't ask for this, you can ignore this email.</p>`,
  });
  return {
    delivered: sent.delivered,
    // Only when email failed AND we're in test mode, so you can still sign in while setting up.
    devCode: !sent.delivered && isErrorMode() ? code : undefined,
    error: sent.error,
  };
}

/**
 * Check a code for a user. Returns the matching code row if valid (and marks it used),
 * or a reason it failed.
 */
export async function verifyCode(userId: string, code: string) {
  const db = getDb();
  const clean = code.replace(/\D/g, "");
  if (clean.length !== 6) return { ok: false as const, reason: "format" as const };

  const rows = await db
    .select()
    .from(schema.loginCodes)
    .where(
      and(
        eq(schema.loginCodes.userId, userId),
        isNull(schema.loginCodes.usedAt),
        gt(schema.loginCodes.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.loginCodes.createdAt))
    .limit(5);
  if (!rows.length) return { ok: false as const, reason: "expired" as const };

  for (const r of rows) {
    if (r.attempts < MAX_TRIES && r.codeHash === hashCode(r.id, clean)) {
      // Claim it (single use, safe against double submits).
      const claimed = await db
        .update(schema.loginCodes)
        .set({ usedAt: new Date() })
        .where(and(eq(schema.loginCodes.id, r.id), isNull(schema.loginCodes.usedAt)))
        .returning({ id: schema.loginCodes.id });
      if (claimed.length) return { ok: true as const, row: r };
    }
  }
  // Wrong code: count a try against every live code for this user.
  for (const r of rows) {
    await db
      .update(schema.loginCodes)
      .set({ attempts: r.attempts + 1 })
      .where(eq(schema.loginCodes.id, r.id))
      .catch((err) => reportError("login-code-attempt", err));
  }
  const allSpent = rows.every((r) => r.attempts + 1 >= MAX_TRIES);
  return { ok: false as const, reason: allSpent ? ("too_many" as const) : ("wrong" as const) };
}

export async function sendInviteEmail(opts: {
  email: string;
  firstName: string;
  cohortSlug: string;
  cohortName: string;
  orgName: string;
  inviterName: string;
}) {
  const link = `${appBaseUrl()}/c/${opts.cohortSlug}/login?email=${encodeURIComponent(opts.email)}`;
  return sendEmail({
    to: opts.email,
    subject: `You're invited: ${opts.cohortName}`,
    text: `Hi ${opts.firstName},\n\n${opts.inviterName} has invited you to ${opts.cohortName} with ${opts.orgName}.\n\nTo get started, open this link and sign in with your email. We'll send you a 6-digit code (no password needed):\n${link}\n\nYour first step is a short Skills Assessment (about 10 minutes) so we can place you in the right class.\n\nSee you there!`,
    html: `<p>Hi ${escapeHtml(opts.firstName)},</p><p>${escapeHtml(opts.inviterName)} has invited you to <strong>${escapeHtml(opts.cohortName)}</strong> with ${escapeHtml(opts.orgName)}.</p><p><a href="${link}" style="display:inline-block;background:#0267ba;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Get started</a></p><p>Sign in with your email and we'll send you a 6-digit code. No password needed.</p><p>Your first step is a short Skills Assessment (about 10 minutes) so we can place you in the right class.</p>`,
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
