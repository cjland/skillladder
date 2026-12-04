import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadAdminContext } from "@/lib/admin";
import { reportError } from "@/lib/errors";
import { safeColor } from "@/lib/cohorts";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "../admin-header";
import { AdminFlash } from "../admin-flash";
import { CohortForm } from "./cohort-form";
import { setCohortStatus } from "./actions";

export default function CohortsPage(props: PageProps<"/admin/cohorts">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <Cohorts {...props} />
      </Suspense>
    </div>
  );
}

async function load() {
  const db = getDb();
  const cohorts = await db
    .select({ cohort: schema.cohorts, org: schema.organizations, subject: schema.subjects.name })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .innerJoin(schema.subjects, eq(schema.cohorts.subjectId, schema.subjects.id))
    .orderBy(asc(schema.organizations.name), asc(schema.cohorts.name));
  const counts = await db
    .select({ cohortId: schema.enrollments.cohortId, n: count() })
    .from(schema.enrollments)
    .groupBy(schema.enrollments.cohortId);
  const orgs = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name, primaryColor: schema.organizations.primaryColor })
    .from(schema.organizations)
    .orderBy(asc(schema.organizations.name));
  const subjects = await db.select({ id: schema.subjects.id, name: schema.subjects.name }).from(schema.subjects).orderBy(asc(schema.subjects.name));
  return { cohorts, counts: new Map(counts.map((c) => [c.cohortId, c.n])), orgs, subjects };
}

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-slate-200 text-slate-700",
  registration: "bg-green-100 text-green-800",
  active: "bg-blue-100 text-blue-800",
  closed: "bg-slate-100 text-slate-500",
};

async function Cohorts({ searchParams }: PageProps<"/admin/cohorts">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-cohorts");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "forbidden") redirect("/admin");
  if (ctx.kind === "error") return <Shell><ErrorPanel info={ctx.info} /></Shell>;

  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (err) {
    return <Shell email={ctx.user.email}><ErrorPanel info={reportError("admin-cohorts", err)} /></Shell>;
  }

  return (
    <Shell email={ctx.user.email}>
      <AdminFlash sp={sp} />
      <h1 className="text-3xl font-bold text-sl-navy">Cohorts</h1>
      <p className="mt-2 text-slate-600">Each cohort has its own branded link, job functions and results, kept separate from other cohorts.</p>

      <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Cohort</th>
              <th className="px-4 py-2">Link</th>
              <th className="px-4 py-2">Subject</th>
              <th className="px-4 py-2 text-center">People</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.cohorts.map(({ cohort, org, subject }) => (
              <tr key={cohort.id}>
                <td className="px-4 py-2">
                  <span className="flex items-center gap-2">
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: safeColor(org.primaryColor, "#0267ba") }} />
                    <span className="font-medium text-slate-900">{cohort.name}</span>
                  </span>
                  <span className="ml-5 text-xs text-slate-500">{org.name}</span>
                </td>
                <td className="px-4 py-2">
                  <a href={`/c/${cohort.slug}`} target="_blank" rel="noopener noreferrer" className="font-mono text-sl-blue underline">
                    /c/{cohort.slug}
                  </a>
                </td>
                <td className="px-4 py-2 text-slate-700">{subject}</td>
                <td className="px-4 py-2 text-center text-slate-700">{data.counts.get(cohort.id) ?? 0}</td>
                <td className="px-4 py-2">
                  <form action={setCohortStatus} className="flex items-center gap-2">
                    <input type="hidden" name="cohortId" value={cohort.id} />
                    <span className={"rounded px-2 py-0.5 text-xs font-semibold " + (STATUS_STYLE[cohort.status] ?? "")}>{cohort.status}</span>
                    <select name="status" defaultValue={cohort.status} className="rounded border border-slate-300 px-1 py-0.5 text-xs" aria-label="Change status">
                      <option value="draft">draft</option>
                      <option value="registration">registration</option>
                      <option value="active">active</option>
                      <option value="closed">closed</option>
                    </select>
                    <button className="rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50">Set</button>
                  </form>
                </td>
                <td className="px-4 py-2 text-right text-xs">
                  <Link href={`/admin/people?cohort=${cohort.id}`} className="mr-3 text-sl-blue underline">
                    People
                  </Link>
                  <Link href={`/admin/results?cohort=${cohort.id}`} className="text-sl-blue underline">
                    Results
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Add a new cohort</h2>
        <CohortForm orgs={data.orgs} subjects={data.subjects} />
      </section>
    </Shell>
  );
}

function Shell({ email, children }: { email?: string; children: React.ReactNode }) {
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>
    </>
  );
}
