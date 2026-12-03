import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";

/**
 * Database-backed sessions.
 * The cookie holds a random 32-byte token; the database stores only its
 * SHA-256 hash, so a leaked database can't be used to sign in.
 */
export const SESSION_COOKIE = "sl_session";
const SESSION_DAYS = 30;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Create a session and set the cookie. Call only from a Server Action or Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;

  await getDb().insert(schema.userSessions).values({
    userId,
    tokenHash: sha256(token),
    expiresAt,
    userAgent: ua,
  });

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Delete the current session (server-side and cookie). Server Action / Route Handler only. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDb()
      .delete(schema.userSessions)
      .where(eq(schema.userSessions.tokenHash, sha256(token)))
      .catch(() => {}); // cookie is removed regardless
  }
  store.delete(SESSION_COOKIE);
}

/** Sign the user out everywhere (used after a password reset). */
export async function destroyAllSessionsFor(userId: string): Promise<void> {
  await getDb().delete(schema.userSessions).where(eq(schema.userSessions.userId, userId));
}

export type CurrentUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: "super_admin" | "user";
};

/**
 * The signed-in user, or null. Reads cookies, so callers must sit inside <Suspense>.
 * Expired or unknown tokens are treated as signed out.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;

  const rows = await getDb()
    .select({
      id: schema.users.id,
      email: schema.users.email,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      platformRole: schema.users.platformRole,
    })
    .from(schema.userSessions)
    .innerJoin(schema.users, eq(schema.userSessions.userId, schema.users.id))
    .where(
      and(
        eq(schema.userSessions.tokenHash, sha256(token)),
        gt(schema.userSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  return rows[0] ?? null;
}

/** Best-effort client IP for rate limiting (Vercel sets x-forwarded-for). */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}
