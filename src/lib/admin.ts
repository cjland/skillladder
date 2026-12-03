import "server-only";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import { reportError, type ErrorInfo } from "@/lib/errors";

export type AdminContext =
  | { kind: "ok"; user: CurrentUser }
  | { kind: "signed_out" }
  | { kind: "forbidden"; user: CurrentUser }
  | { kind: "error"; info: ErrorInfo };

/** Check the signed-in user is a super admin. Never throws; callers redirect outside try/catch. */
export async function loadAdminContext(where: string): Promise<AdminContext> {
  try {
    const user = await getCurrentUser();
    if (!user) return { kind: "signed_out" };
    if (user.platformRole !== "super_admin") return { kind: "forbidden", user };
    return { kind: "ok", user };
  } catch (err) {
    return { kind: "error", info: reportError(where, err) };
  }
}
