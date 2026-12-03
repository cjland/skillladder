import "server-only";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";

/**
 * Outgoing email. Provider is picked from environment variables:
 *
 *   Amazon SES:  SES_REGION, SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY, EMAIL_FROM
 *   Resend:      RESEND_API_KEY, EMAIL_FROM
 *
 * (SES_ prefix, not AWS_, because Vercel reserves the AWS_* names.)
 * With neither configured, email is logged instead of sent and callers can
 * show the link on screen while ERROR_MODE is on.
 */
export type EmailProvider = "ses" | "resend" | "none";
export type SendResult = { delivered: boolean; provider: EmailProvider; messageId?: string; reason?: string; error?: ErrorInfo };

export function emailProvider(): EmailProvider {
  const from = process.env.EMAIL_FROM;
  if (from && process.env.SES_REGION && process.env.SES_ACCESS_KEY_ID && process.env.SES_SECRET_ACCESS_KEY) return "ses";
  if (from && process.env.RESEND_API_KEY) return "resend";
  return "none";
}

export function emailConfigured(): boolean {
  return emailProvider() !== "none";
}

const REGION_RE = /^[a-z]{2}(-gov)?-[a-z]+-\d$/;

/** SES_REGION trimmed; null if missing. */
function sesRegion(): string | null {
  return process.env.SES_REGION?.trim() || null;
}

/** Which email settings are present (names only, never values) — for /api/health and admin. */
export function emailConfigStatus() {
  const has = (k: string) => (process.env[k]?.trim() ? "set" : "missing");
  const region = sesRegion();
  const regionStatus = !region
    ? "missing"
    : REGION_RE.test(region)
      ? region
      : `INVALID: "${region}" (should look like us-east-2)`;
  return {
    provider: emailProvider(),
    EMAIL_FROM: process.env.EMAIL_FROM ?? "missing", // a from-address isn't secret
    SES_REGION: regionStatus,
    SES_ACCESS_KEY_ID: has("SES_ACCESS_KEY_ID"),
    SES_SECRET_ACCESS_KEY: has("SES_SECRET_ACCESS_KEY"),
    RESEND_API_KEY: has("RESEND_API_KEY"),
  };
}

let _ses: SESv2Client | null = null;
function ses(): SESv2Client {
  if (!_ses) {
    const region = sesRegion()!;
    if (!REGION_RE.test(region)) {
      throw new AppError(
        "SES_REGION_INVALID",
        "Email isn't configured correctly.",
        { details: { SES_REGION: region, fix: "Set SES_REGION in Vercel to just the region code, e.g. us-east-2, then redeploy." } },
      );
    }
    _ses = new SESv2Client({
      region,
      credentials: {
        // trim: pasted keys often carry a stray space or newline
        accessKeyId: process.env.SES_ACCESS_KEY_ID!.trim(),
        secretAccessKey: process.env.SES_SECRET_ACCESS_KEY!.trim(),
      },
    });
  }
  return _ses;
}

export async function sendEmail(msg: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SendResult> {
  const provider = emailProvider();
  const maskedTo = msg.to.replace(/^(.).*(@.*)$/, "$1***$2");

  if (provider === "none") {
    console.warn(
      JSON.stringify({ level: "warn", where: "send-email", message: "Email not configured; not sent", to: maskedTo, subject: msg.subject }),
    );
    return { delivered: false, provider, reason: "not_configured" };
  }

  try {
    if (provider === "ses") {
      const out = await ses().send(
        new SendEmailCommand({
          FromEmailAddress: process.env.EMAIL_FROM!.trim(),
          Destination: { ToAddresses: [msg.to] },
          Content: {
            Simple: {
              Subject: { Data: msg.subject, Charset: "UTF-8" },
              Body: {
                Text: { Data: msg.text, Charset: "UTF-8" },
                ...(msg.html ? { Html: { Data: msg.html, Charset: "UTF-8" } } : {}),
              },
            },
          },
        }),
      );
      console.info(JSON.stringify({ level: "info", where: "send-email", provider, to: maskedTo, messageId: out.MessageId }));
      return { delivered: true, provider, messageId: out.MessageId };
    }

    // Resend
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Resend responded ${res.status}: ${body.slice(0, 300)}`);
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { delivered: true, provider, messageId: json.id };
  } catch (err) {
    const info = reportError("send-email", err, { provider, to: maskedTo, subject: msg.subject });
    return { delivered: false, provider, reason: "send_failed", error: info };
  }
}

/** Absolute base URL for links in emails. */
export function appBaseUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
