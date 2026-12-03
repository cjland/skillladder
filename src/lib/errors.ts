/**
 * Central error handling.
 *
 * ERROR_MODE (Vercel env var) — set to "on" while developing to show full
 * error details (message, hint, stack, context) on screen and in /api/health.
 * Leave unset or "off" in production: learners then see a friendly message
 * plus an error ID you can search for in Vercel → Logs.
 *
 * Server-only: never import this from a "use client" file.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { unstable_rethrow } from "next/navigation";

export function isErrorMode(): boolean {
  const v = (process.env.ERROR_MODE ?? "").trim().toLowerCase();
  return v === "on" || v === "true" || v === "1" || v === "yes";
}

/** An error we expect and can explain to the user. */
export class AppError extends Error {
  constructor(
    public code: string,
    public userMessage: string,
    options?: { cause?: unknown; details?: Record<string, unknown> },
  ) {
    super(`${code}: ${userMessage}`, { cause: options?.cause });
    this.name = "AppError";
    this.details = options?.details;
  }
  details?: Record<string, unknown>;
}

export type ErrorInfo = {
  id: string; // short ID shown to users and written to logs
  code: string;
  userMessage: string;
  // Only populated when ERROR_MODE is on:
  debug?: {
    message: string;
    hint?: string;
    stack?: string;
    cause?: string;
    context?: Record<string, unknown>;
  };
};

/** Postgres SQLSTATE codes → a plain-English hint for developers. */
const PG_HINTS: Record<string, string> = {
  "42P01": "A table is missing. Run setup/01-schema.sql in the Neon SQL Editor (or `npm run db:push`).",
  "42703": "A column is missing — the database schema is older than the code. Re-run `npm run db:push` or apply the latest migration.",
  "42P07": "Table already exists — the schema SQL was run twice. Safe to ignore if everything else works.",
  "23505": "Duplicate value for a unique field (e.g. email or slug already used).",
  "23503": "Foreign key violation — a referenced row (cohort, job function, etc.) doesn't exist.",
  "23502": "A required field was empty (NOT NULL violation).",
  "22P02": "Invalid input format (often a malformed UUID).",
  "28P01": "Database password rejected — check DATABASE_URL in Vercel → Settings → Environment Variables.",
  "3D000": "Database name in DATABASE_URL doesn't exist.",
  "53300": "Too many database connections — use the pooled (-pooler) connection string.",
};

function pgCode(err: unknown): string | undefined {
  let e: unknown = err;
  for (let i = 0; i < 4 && e && typeof e === "object"; i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Amazon SES / AWS error name → plain-English fix. */
function sesHint(name: string, message: string): string | undefined {
  if (/not verified/i.test(message))
    return "SES: an address isn't verified. In the SES sandbox BOTH the From address (EMAIL_FROM) and the recipient must be verified identities in the SAME region as SES_REGION. Request production access to send to anyone.";
  if (name === "InvalidClientTokenId" || name === "UnrecognizedClientException")
    return "SES: the access key ID isn't recognized. Check SES_ACCESS_KEY_ID in Vercel (no spaces) and that the key is Active in IAM.";
  if (name === "SignatureDoesNotMatch")
    return "SES: the secret key is wrong. Re-copy SES_SECRET_ACCESS_KEY from the IAM access key (it's only shown once; create a new key if needed).";
  if (name === "AccessDeniedException" || name === "AccessDenied" || /not authorized to perform/i.test(message))
    return "SES: the IAM user lacks permission. Attach a policy allowing ses:SendEmail (see README → Email).";
  if (name === "AccountSuspendedException" || name === "SendingPausedException")
    return "SES: sending is paused for this account/region. Check the SES Account dashboard.";
  if (name === "MailFromDomainNotVerifiedException")
    return "SES: the custom MAIL FROM domain isn't verified. Check Verified identities → your domain → MAIL FROM.";
  if (/Region is missing|Region not accepted|getaddrinfo.*amazonaws/i.test(message))
    return "SES: region problem. SES_REGION must be a code like us-west-2, matching where your identities are verified.";
  return undefined;
}

function hintFor(err: unknown, message: string): string | undefined {
  const name = err instanceof Error ? err.name : "";
  const ses = sesHint(name, message);
  if (ses) return ses;
  const code = pgCode(err);
  if (code && PG_HINTS[code]) return `Postgres ${code}: ${PG_HINTS[code]}`;
  if (err instanceof AppError && err.code === "SES_REGION_INVALID")
    return "SES_REGION must be only the region code, e.g. us-east-2 (no spaces, not pasted twice). Fix it in Vercel → Settings → Environment Variables, then redeploy.";
  if (/DATABASE_URL is not set/.test(message))
    return "Add DATABASE_URL in Vercel → Settings → Environment Variables, then redeploy.";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|getaddrinfo/i.test(message))
    return "Couldn't reach the database host. Check the hostname in DATABASE_URL and that the Neon project isn't suspended/deleted.";
  if (/password authentication failed/i.test(message)) return PG_HINTS["28P01"];
  return undefined;
}

function stringifyCause(cause: unknown): string | undefined {
  if (!cause) return undefined;
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`;
  try {
    return JSON.stringify(cause);
  } catch {
    return String(cause);
  }
}

export function newErrorId(): string {
  return randomBytes(4).toString("hex").toUpperCase(); // e.g. "9F3A1C07"
}

/**
 * Log an error (always, with full detail) and return a safe-to-render summary.
 * `where` names the place it happened, e.g. "cohort-page" or "register-action".
 */
export function reportError(
  where: string,
  err: unknown,
  context?: Record<string, unknown>,
): ErrorInfo {
  // Next.js uses thrown values for redirect(), notFound() and to pause
  // rendering at build time. Those aren't errors: hand them back to Next.
  unstable_rethrow(err);

  const id = newErrorId();
  const e = err instanceof Error ? err : new Error(String(err));
  const isApp = err instanceof AppError;
  const isAws = typeof err === "object" && err !== null && "$metadata" in err;
  const code = isApp
    ? err.code
    : pgCode(err)
      ? `DB_${pgCode(err)}`
      : isAws
        ? `AWS_${e.name}`
        : "UNEXPECTED";
  const userMessage = isApp
    ? err.userMessage
    : "Something went wrong on our side. Please try again in a moment.";
  const hint = hintFor(err, e.message);
  const ctx = { ...(isApp ? err.details : undefined), ...context };

  // Structured log line — searchable in Vercel → Logs by the error ID.
  console.error(
    JSON.stringify({
      level: "error",
      errorId: id,
      where,
      code,
      message: e.message,
      hint,
      cause: stringifyCause(e.cause),
      context: ctx,
      stack: e.stack,
    }),
  );

  const info: ErrorInfo = { id, code, userMessage };
  if (isErrorMode()) {
    info.debug = {
      message: e.message,
      hint,
      stack: e.stack,
      cause: stringifyCause(e.cause),
      context: Object.keys(ctx).length ? ctx : undefined,
    };
  }
  return info;
}
