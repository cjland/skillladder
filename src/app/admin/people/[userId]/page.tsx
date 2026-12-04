import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadAdminContext } from "@/lib/admin";
import { reportError } from "@/lib/errors";
import type { AssessmentResult } from "@/lib/assessment";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "../../admin-header";
import { AdminFlash } from "../../admin-flash";
import { ResendButton } from "../invite-form";
import { TestInsights } from "@/app/c/[slug]/assess/results/test-insights";
import {
  deletePerson,
  removeFromCohort,
  resetAssessmentFor,
  setAdmin,
  setEnrollmentRole,
} from "../../manage-actions";

export default function PersonPage(props: PageProps<"/admin/people/[userId]">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <Person {...props} />
      </Suspense>
    </div>
  );
}

async function load(userId: string) {
  const db = getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user) return null;
  const enrollments = await db
    .select({
      enrollment: schema.enrollments,
      cohortName: schema.cohorts.name,
      cohortSlug: schema.cohorts.slug,
      orgName: schema.organizations.name,
      jobFunction: schema.jobFunctions.name,
      levelName: schema.levels.name,
    })
    .from(schema.enrollments)
    .innerJoin(schema.cohorts, eq(schema.enrollments.cohortId, schema.cohorts.id))
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .leftJoin(schema.jobFunctions, eq(schema.enrollments.jobFunctionId, schema.jobFunctions.id))
    .leftJoin(schema.levels, eq(schema.enrollments.suggestedLevelId, schema.levels.id))
    .where(eq(schema.enrollments.userId, userId));
  const withAttempts = await Promise.all(
    enrollments.map(async (e) => {
      const [attempt] = await db
        .select()
        .from(schema.attempts)
        .where(and(eq(schema.attempts.enrollmentId, e.enrollment.id), eq(schema.attempts.kind, "pre")))
        .orderBy(desc(schema.attempts.startedAt))
        .limit(1);
      return { ...e, attempt: attempt ?? null };
    }),
  );
  return { user, enrollments: withAttempts };
}

const fmt = (d: Date | null) =>
  d ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "never";

async function Person({ params, searchParams }: PageProps<"/admin/people/[userId]">) {
  const { userId } = await params;
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-person");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "forbidden") redirect("/admin");
  if (ctx.kind === "error") return <Shell><ErrorPanel info={ctx.info} /></Shell>;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) notFound();

  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load(userId);
  } catch (err) {
    return (
      <Shell email={ctx.user.email}>
        <ErrorPanel info={reportError("admin-person", err, { userId })} />
      </Shell>
    );
  }
  if (!data) notFound();
  const { user, enrollments } = data;
  const here = `/admin/people/${userId}`;
  const isMe = user.id === ctx.user.id;
  const isAdmin = user.platformRole === "super_admin";

  return (
    <Shell email={ctx.user.email}>
      <Link href="/admin/people" className="text-sm text-sl-blue underline">
        ← All people
      </Link>
      <div className="mt-3">
        <AdminFlash sp={sp} />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-sl-navy">
            {user.firstName} {user.lastName}
            {isAdmin ? <Badge className="ml-3 bg-sl-navy text-white">Super Admin</Badge> : null}
            {user.isSample ? <Badge className="ml-2 bg-purple-100 text-purple-800">Sample</Badge> : null}
          </h1>
          <p className="mt-1 text-slate-600">{user.email}</p>
          <p className="mt-1 text-sm text-slate-500">Last signed in: {fmt(user.lastLoginAt)}</p>
        </div>

        {/* Admin access */}
        {!user.isSample ? (
          <form action={setAdmin} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <input type="hidden" name="userId" value={user.id} />
            <input type="hidden" name="makeAdmin" value={isAdmin ? "false" : "true"} />
            <input type="hidden" name="returnTo" value={here} />
            <p className="text-sm font-semibold text-slate-900">Super Admin access</p>
            <p className="mt-1 max-w-xs text-xs text-slate-600">
              Super Admins manage the full system: organizations, cohorts, people and results. Super Admins can&apos;t be deleted.
            </p>
            <button
              disabled={isMe && isAdmin}
              className={
                "mt-3 rounded-lg px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 " +
                (isAdmin ? "border border-red-300 text-red-700 hover:bg-red-50" : "bg-sl-blue text-white hover:opacity-90")
              }
              title={isMe && isAdmin ? "You can't remove your own Super Admin access" : undefined}
            >
              {isAdmin ? "Remove Super Admin" : "Make Super Admin"}
            </button>
          </form>
        ) : null}
      </div>

      {/* Cohorts */}
      <h2 className="mt-10 text-xl font-semibold text-slate-900">Cohorts ({enrollments.length})</h2>
      {enrollments.length === 0 ? <p className="mt-2 text-slate-600">Not in any cohort.</p> : null}

      {enrollments.map((e) => {
        const a = e.attempt;
        const status = a?.completedAt
          ? `Assessment done${e.levelName ? ` · ${e.levelName}` : ""}`
          : a
            ? "Assessment in progress"
            : e.enrollment.consentAt
              ? "Profile done · not assessed yet"
              : e.enrollment.invitedAt
                ? "Invited · not signed up yet"
                : "Added";
        return (
          <section key={e.enrollment.id} className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold text-slate-900">{e.cohortName}</p>
                <p className="text-sm text-slate-500">
                  {e.orgName} · /c/{e.cohortSlug}
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {e.jobFunction ?? "No job function yet"} · {e.enrollment.title ?? "No title"}
                </p>
                <Badge className="mt-2 bg-slate-100 text-slate-700">{status}</Badge>
              </div>

              <div className="flex flex-wrap items-start gap-3">
                <form action={setEnrollmentRole} className="flex items-center gap-2">
                  <input type="hidden" name="enrollmentId" value={e.enrollment.id} />
                  <input type="hidden" name="returnTo" value={here} />
                  <label className="text-sm text-slate-600" htmlFor={`role-${e.enrollment.id}`}>
                    Role
                  </label>
                  <select
                    id={`role-${e.enrollment.id}`}
                    name="role"
                    defaultValue={e.enrollment.role}
                    className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  >
                    <option value="learner">Learner</option>
                    <option value="org_admin">Organization admin</option>
                    {e.enrollment.role === "instructor" ? <option value="instructor">Instructor (retired)</option> : null}
                  </select>
                  <button className="rounded-lg border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50">Save</button>
                </form>
                {!e.enrollment.consentAt && !user.isSample ? <ResendButton enrollmentId={e.enrollment.id} /> : null}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-4">
              {a ? (
                <form action={resetAssessmentFor}>
                  <input type="hidden" name="enrollmentId" value={e.enrollment.id} />
                  <input type="hidden" name="returnTo" value={here} />
                  <button className="rounded-lg border border-amber-300 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-50">
                    Reset assessment (let them retake it)
                  </button>
                </form>
              ) : null}
              <form action={removeFromCohort} className="flex items-center gap-2">
                <input type="hidden" name="enrollmentId" value={e.enrollment.id} />
                <input type="hidden" name="returnTo" value={here} />
                <label className="flex items-center gap-1 text-xs text-slate-600">
                  <input type="checkbox" name="confirm" required /> I&apos;m sure
                </label>
                <button className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50">
                  Remove from this cohort
                </button>
              </form>
            </div>

            {a?.result ? (
              <details className="mt-4" open={Boolean(a.completedAt)}>
                <summary className="cursor-pointer text-sm font-semibold text-sl-blue">Assessment details</summary>
                <TestInsights attemptId={a.id} result={a.result as AssessmentResult} hideBanner />
              </details>
            ) : null}
          </section>
        );
      })}

      {/* Delete */}
      <section className="mt-10 rounded-xl border border-red-200 bg-red-50/50 p-5">
        <h2 className="font-semibold text-red-900">Delete this person</h2>
        {isAdmin || isMe ? (
          <p className="mt-1 text-sm text-red-800">Super Admins can&apos;t be deleted.</p>
        ) : (
          <form action={deletePerson} className="mt-2 flex flex-wrap items-center gap-3">
            <input type="hidden" name="userId" value={user.id} />
            <input type="hidden" name="returnTo" value={here} />
            <p className="w-full text-sm text-red-800">
              Removes their account, every cohort they&apos;re in, and all their answers. This can&apos;t be undone.
            </p>
            <label className="flex items-center gap-2 text-sm text-red-900">
              <input type="checkbox" name="confirm" required /> Yes, delete {user.firstName} {user.lastName}
            </label>
            <button className="rounded-lg bg-red-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-800">
              Delete person
            </button>
          </form>
        )}
      </section>
    </Shell>
  );
}

function Badge({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={"inline-block rounded px-2 py-0.5 align-middle text-xs font-semibold " + className}>{children}</span>;
}

function Shell({ email, children }: { email?: string; children: React.ReactNode }) {
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>
    </>
  );
}
