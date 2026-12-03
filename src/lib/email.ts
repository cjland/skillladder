import "server-only";
import { reportError } from "@/lib/errors";

/**
 * Sends email through Resend (https://resend.com) when RESEND_API_KEY and
 * EMAIL_FROM are set. Otherwise the email is logged instead of sent, and the
 * caller can show the link on screen while ERROR_MODE is on.
 */
export type SendResult = { delivered: boolean; reason?: string };

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(msg: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SendResult> {
  if (!emailConfigured()) {
    console.warn(
      JSON.stringify({
        level: "warn",
        where: "send-email",
        message: "Email not configured (RESEND_API_KEY / EMAIL_FROM); not sent",
        to: msg.to.replace(/^(.).*(@.*)$/, "$1***$2"),
        subject: msg.subject,
      }),
    );
    return { delivered: false, reason: "not_configured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Resend responded ${res.status}: ${body.slice(0, 300)}`);
    }
    return { delivered: true };
  } catch (err) {
    reportError("send-email", err, { subject: msg.subject });
    return { delivered: false, reason: "send_failed" };
  }
}

/** Absolute base URL for links in emails. */
export function appBaseUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
