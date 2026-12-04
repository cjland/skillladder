import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { reportError } from "@/lib/errors";

const WINDOW_MIN = 15;
const LIMITS = {
  login: { perEmail: 8, perIp: 30 }, // failed sign-ins (legacy password)
  reset_request: { perEmail: 3, perIp: 10 }, // legacy
  code_request: { perEmail: 5, perIp: 30 }, // sign-in codes sent
  code_verify: { perEmail: 10, perIp: 50 }, // wrong codes entered
} as const;

type Kind = keyof typeof LIMITS;

/** True when this email or IP has had too many failed attempts recently. */
export async function isRateLimited(kind: Kind, email: string, ip: string | null): Promise<boolean> {
  const db = getDb();
  const since = new Date(Date.now() - WINDOW_MIN * 60 * 1000);
  const failed = (extra: ReturnType<typeof eq>) =>
    db
      .select({ n: count() })
      .from(schema.authAttempts)
      .where(
        and(
          eq(schema.authAttempts.kind, kind),
          // requests count whether or not they succeed; sign-in/verify count failures only
          kind === "login" || kind === "code_verify" ? eq(schema.authAttempts.success, false) : undefined,
          gt(schema.authAttempts.createdAt, since),
          extra,
        ),
      );

  const [byEmail] = await failed(eq(schema.authAttempts.email, email));
  if ((byEmail?.n ?? 0) >= LIMITS[kind].perEmail) return true;
  if (ip) {
    const [byIp] = await failed(eq(schema.authAttempts.ip, ip));
    if ((byIp?.n ?? 0) >= LIMITS[kind].perIp) return true;
  }
  return false;
}

/** Record an attempt. Never throws — logging failures must not block sign-in. */
export async function recordAttempt(kind: Kind, email: string, ip: string | null, success: boolean) {
  await getDb()
    .insert(schema.authAttempts)
    .values({ kind, email, ip, success })
    .catch((err) => reportError("record-auth-attempt", err, { kind }));
}

export const RATE_LIMIT_MINUTES = WINDOW_MIN;
