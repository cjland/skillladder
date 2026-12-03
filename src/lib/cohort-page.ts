import "server-only";
import { getCohortBySlug, getEnrollment, type CohortData } from "@/lib/cohorts";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import { reportError, type ErrorInfo } from "@/lib/errors";

type Enrollment = Awaited<ReturnType<typeof getEnrollment>>;

export type CohortContext =
  | { kind: "ok"; data: CohortData; user: CurrentUser | null; enrollment: Enrollment }
  | { kind: "not_found" }
  | { kind: "error"; info: ErrorInfo };

/**
 * Loads everything a cohort page usually needs, never throwing.
 * Callers decide on notFound()/redirect() OUTSIDE any try/catch.
 */
export async function loadCohortContext(slug: string, where: string): Promise<CohortContext> {
  try {
    const data = await getCohortBySlug(slug);
    if (!data) return { kind: "not_found" };
    const user = await getCurrentUser();
    const enrollment = user ? await getEnrollment(user.id, data.cohort.id) : null;
    return { kind: "ok", data, user, enrollment };
  } catch (err) {
    return { kind: "error", info: reportError(where, err, { slug }) };
  }
}
