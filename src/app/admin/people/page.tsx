import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadAdminContext } from "@/lib/admin";
import { listCohortsForAdmin, listPeople } from "@/lib/people";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "../admin-header";
import { InviteForm, ResendButton } from "./invite-form";
import { AdminFlash } from "../admin-flash";

export default function PeoplePage(props: PageProps<"/admin/people">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <People {...props} />
      </Suspense>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  assessed: "bg-green-100 text-green-800",
  assessing: "bg-blue-100 text-blue-800",
  ready: "bg-sky-100 text-sky-800",
  signed_in: "bg-amber-100 text-amber-800",
  invited: "bg-slate-200 text-slate-700",
  added: "bg-slate-100 text-slate-600",
};

async function People({ searchParams }: PageProps<"/admin/people">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-people");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "error") {
    return (
      <>
        <AdminHeader />
        <Main>
          <ErrorPanel info={ctx.info} />
        </Main>
      </>
    );
  }
  if (ctx.kind === "forbidden") redirect("/admin");

  const filter = typeof sp.cohort === "string" ? sp.cohort : undefined;
  let data: { cohorts: Awaited<ReturnType<typeof listCohortsForAdmin>>; people: Awaited<ReturnType<typeof listPeople>> };
  try {
    const cohorts = await listCohortsForAdmin();
    const cohortId = cohorts.find((c) => c.id === filter)?.id;
    data = { cohorts, people: await listPeople(cohortId) };
  } catch (err) {
    return (
      <>
        <AdminHeader email={ctx.user.email} />
        <Main>
          <ErrorPanel info={reportError("admin-people", err)} title="We couldn't load people" />
        </Main>
      </>
    );
  }
  const { cohorts, people } = data;
  const counts = people.reduce<Record<string, number>>((m, p) => ((m[p.status.key] = (m[p.status.key] ?? 0) + 1), m), {});

  return (
    <>
      <AdminHeader email={ctx.user.email} />
      <Main>
        <AdminFlash sp={sp} />
        <h1 className="text-3xl font-bold text-sl-navy">People</h1>
        <p className="mt-2 text-slate-600">
          Add people to a cohort and email them an invitation. They sign in with a 6-digit code sent to their email,
          confirm their job function, then take the Skills Assessment.
        </p>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">Add and invite</h2>
          <InviteForm
            cohorts={cohorts.map((c) => ({ id: c.id, name: c.name, orgName: c.orgName, status: c.status, jobFunctions: c.jobFunctions }))}
            defaultCohortId={filter}
          />
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Everyone ({people.length})</h2>
              <p className="text-sm text-slate-600">
                {counts.assessed ?? 0} assessed · {counts.assessing ?? 0} in progress · {counts.ready ?? 0} ready ·{" "}
                {(counts.invited ?? 0) + (counts.signed_in ?? 0) + (counts.added ?? 0)} not started
              </p>
            </div>
            <nav className="flex flex-wrap gap-2 text-sm">
              <FilterLink href="/admin/people" active={!filter} label="All cohorts" />
              {cohorts.map((c) => (
                <FilterLink key={c.id} href={`/admin/people?cohort=${c.id}`} active={filter === c.id} label={c.name} />
              ))}
            </nav>
          </div>

          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Cohort</th>
                  <th className="px-4 py-2">Role · Job function</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {people.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      No one yet. Add someone above.
                    </td>
                  </tr>
                ) : (
                  people.map((p) => (
                    <tr key={p.enrollmentId} className="align-top">
                      <td className="px-4 py-2">
                        <Link href={`/admin/people/${p.userId}`} className="font-medium text-sl-blue hover:underline">
                          {p.firstName} {p.lastName}
                        </Link>
                        {p.platformRole === "super_admin" ? (
                          <span className="ml-2 rounded bg-sl-navy px-1.5 text-[10px] font-bold uppercase text-white">Super Admin</span>
                        ) : null}
                        {p.isSample ? (
                          <span className="ml-2 rounded bg-purple-100 px-1.5 text-[10px] font-bold uppercase text-purple-800">Sample</span>
                        ) : null}
                        <span className="block text-xs text-slate-500">{p.email}</span>
                      </td>
                      <td className="px-4 py-2 text-slate-700">
                        {p.cohortName}
                        <span className="block text-xs text-slate-500">{p.orgName}</span>
                      </td>
                      <td className="px-4 py-2 text-slate-700">
                        {p.role === "org_admin" ? "Org admin" : p.role === "instructor" ? "Instructor" : "Learner"}
                        <span className="block text-xs text-slate-500">{p.jobFunction ?? "—"}</span>
                      </td>
                      <td className="px-4 py-2">
                        <span className={"inline-block rounded px-2 py-0.5 text-xs font-semibold " + (STATUS_STYLE[p.status.key] ?? "")}>
                          {p.status.label}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!p.isSample && (p.status.key === "invited" || p.status.key === "added" || p.status.key === "signed_in") ? (
                            <ResendButton enrollmentId={p.enrollmentId} />
                          ) : null}
                          <Link href={`/admin/people/${p.userId}`} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-50">
                            Manage
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </Main>
    </>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={"rounded-full border px-3 py-1 " + (active ? "border-sl-blue bg-sl-blue text-white" : "border-slate-300 text-slate-700 hover:bg-white")}
    >
      {label}
    </Link>
  );
}

function Main({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>;
}
