"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { emailProvider, sendEmail } from "@/lib/email";
import { reportError, type ErrorInfo } from "@/lib/errors";

export type TestEmailState = {
  ok?: boolean;
  message?: string;
  error?: ErrorInfo;
  fieldError?: string;
};

const ToSchema = z.string().trim().toLowerCase().max(254).email("Enter a valid email address");

/** Super-admin only: send a test email through the configured provider. */
export async function sendTestEmail(_prev: TestEmailState, formData: FormData): Promise<TestEmailState> {
  try {
    const user = await getCurrentUser();
    if (!user || user.platformRole !== "super_admin") {
      return { message: "Only administrators can send test emails." };
    }
    const parsed = ToSchema.safeParse(formData.get("to") ?? "");
    if (!parsed.success) return { fieldError: parsed.error.issues[0]?.message };

    const provider = emailProvider();
    if (provider === "none") {
      return {
        message:
          "Email isn't configured yet. Add SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY and EMAIL_FROM in Vercel, then redeploy.",
      };
    }

    const sentAt = new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
    const result = await sendEmail({
      to: parsed.data,
      subject: "SkillLadder test email",
      text: `This is a test email from SkillLadder (sent ${sentAt} Pacific via ${provider}).\n\nIf you're reading this, email delivery works.`,
      html: `<p>This is a test email from <strong>SkillLadder</strong> (sent ${sentAt} Pacific via ${provider}).</p><p>If you're reading this, email delivery works. ✅</p>`,
    });

    if (result.delivered) {
      return {
        ok: true,
        message: `Sent to ${parsed.data} via ${provider.toUpperCase()}${result.messageId ? ` (message ID ${result.messageId})` : ""}. Check the inbox and spam folder.`,
      };
    }
    return { message: `Sending failed via ${provider.toUpperCase()}.`, error: result.error };
  } catch (err) {
    return { error: reportError("admin-test-email", err) };
  }
}
