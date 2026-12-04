import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadAdminContext } from "@/lib/admin";
import { listCohortsForAdmin } from "@/lib/people";
import { loadCohortResults, type CohortResults } from "@/lib/results";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "../admin-header";
import { AdminFlash } from "../admin-flash";
import { addSamples, removeSamples } from "../manage-actions";

export default function ResultsPage(props: PageProps<"/admin/results">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <Results {...props} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: PageProps<"/admin/results">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-results");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "forbidden") redirect("/admin");
  if (ctx.kind === "error") return <Shell><ErrorPanel info={ctx.info} /></Shell>;

  const includeSamples = sp.samples !== "hide";
  let cohorts: Awaited<ReturnType<typeof listCohortsForAdmin>>;
  let data: CohortResults | null = null;
  try {
    cohorts = await listCohortsForAdmin();
    const cohortId = cohorts.find((c) => c.id === sp.cohort)?.id ?? cohorts[0]?.id;
    if (cohortId) data = await loadCohortResults(cohortId, { includeSamples });
  } catch (err) {
    return <Shell email={ctx.user.email}><ErrorPanel info={reportError("admin-results", err)} title="We couldn't load results" /></Shell>;
  }
  if (!data) {
    return (
      <Shell email={ctx.user.email}>
        <h1 className="text-3xl font-bold text-sl-navy">Results</h1>
        <p className="mt-3 text-slate-600">
          No cohorts yet. <Link href="/admin/cohorts" className="text-sl-blue underline">Create one</Link>.
        </p>
      </Shell>
    );
  }

  const cohortId = data.cohort.id;
  const q = (extra: Record<string, string>) =>
    "?" + new URLSearchParams({ cohort: cohortId, ...(includeSamples ? {} : { samples: "hide" }), ...extra }).toString();
  const here = `/admin/results${q({})}`;
  const s = data.summary;

  return (
    <Shell email={ctx.user.email}>
      <AdminFlash sp={sp} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-sl-navy">Results</h1>
          <p className="mt-1 text-slate-600">
            {data.orgName} · {data.cohort.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a
            href={`/admin/results/export${q({})}`}
            className="rounded-lg bg-sl-blue px-3 py-2 font-semibold text-white hover:opacity-90"
          >
            Download CSV (full data)
          </a>
          <Link
            href={`/admin/results?${new URLSearchParams({ cohort: cohortId, ...(includeSamples ? { samples: "hide" } : {}) })}`}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium hover:bg-slate-50"
          >
            {includeSamples ? "Hide sample records" : "Show sample records"}
          </Link>
        </div>
      </div>

      {cohorts.length > 1 ? (
        <nav className="mt-4 flex flex-wrap gap-2 text-sm">
          {cohorts.map((c) => (
            <Link
              key={c.id}
              href={`/admin/results?${new URLSearchParams({ cohort: c.id, ...(includeSamples ? {} : { samples: "hide" }) })}`}
              className={"rounded-full border px-3 py-1 " + (c.id === cohortId ? "border-sl-blue bg-sl-blue text-white" : "border-slate-300 text-slate-700 hover:bg-white")}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      ) : null}

      {/* Summary */}
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Learners" value={s.enrolled} />
        <Stat label="Assessed" value={s.assessed} strong />
        <Stat label="In progress" value={s.inProgress} />
        <Stat label="Not started" value={s.notStarted} />
        <Stat label="Avg questions" value={s.avgQuestions !== null ? s.avgQuestions.toFixed(1) : "—"} />
        <Stat label="Avg comfort" value={s.avgComfort !== null ? `${s.avgComfort.toFixed(1)} / ${data.comfortQs.length * 4}` : "—"} />
      </div>
      {s.samples ? (
        <p className="mt-2 text-sm text-purple-800">
          Includes <strong>{s.samples}</strong> sample records.
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Placement */}
        <Card title="Suggested class (placement)">
          <Bars
            items={data.placementCounts.map((p) => ({ label: p.name, value: p.count }))}
            max={Math.max(1, ...data.placementCounts.map((p) => p.count))}
            format={(v) => `${v}${s.assessed ? ` · ${Math.round((v / s.assessed) * 100)}%` : ""}`}
          />
        </Card>

        {/* Groups grid */}
        <Card title="Placement by job function" note="Starting point for forming classes (about 15 people each).">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-1 text-left font-semibold">Job function</th>
                  {data.grid.cols.map((c) => (
                    <th key={c.rank} className="py-1 text-center font-semibold">{c.name}</th>
                  ))}
                  <th className="py-1 text-center font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.grid.rows.map((r) => {
                  const cells = data!.grid.cols.map((c) => data!.grid.counts[`${r.id}|${c.rank}`] ?? 0);
                  return (
                    <tr key={r.id || "none"}>
                      <td className="py-1.5 pr-2 text-slate-700">{r.name}</td>
                      {cells.map((n, i) => (
                        <td key={i} className="py-1.5 text-center">
                          <span
                            className="inline-block min-w-8 rounded px-2 py-0.5 font-semibold"
                            style={{ background: n ? `rgba(2,103,186,${Math.min(0.15 + n / 20, 0.9)})` : "transparent", color: n >= 10 ? "white" : undefined }}
                          >
                            {n || "·"}
                          </span>
                        </td>
                      ))}
                      <td className="py-1.5 text-center font-semibold text-slate-900">{cells.reduce((a, b) => a + b, 0)}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-slate-300 font-semibold">
                  <td className="py-1.5">Total</td>
                  {data.placementCounts.map((p) => (
                    <td key={p.rank} className="py-1.5 text-center">{p.count}</td>
                  ))}
                  <td className="py-1.5 text-center">{s.assessed}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        {/* Skill gaps */}
        <Card title="Skills missed most" note="Share of scenario questions on each skill that were missed (incl. “not sure”).">
          <ul className="space-y-1.5 text-sm">
            {data.skillGaps.map((g) => (
              <li key={g.name} className="grid grid-cols-[minmax(0,1fr)_120px_70px] items-center gap-2">
                <span className="truncate text-slate-800">
                  {g.name} <span className="text-xs text-slate-400">{g.level}</span>
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-red-400" style={{ width: `${g.missedPct ?? 0}%` }} />
                </span>
                <span className="text-right text-xs text-slate-600">
                  {g.missedPct === null ? "not asked" : `${g.missedPct}% · ${g.asked}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        {/* Comfort */}
        <Card title="Average comfort (0–4)">
          <Bars
            items={data.comfortAverages.map((c) => ({ label: c.prompt, value: c.avg ?? 0 }))}
            max={4}
            format={(v) => v.toFixed(1)}
          />
        </Card>

        {/* Getting started */}
        {data.profileBreakdowns.map((b) => (
          <Card key={b.prompt} title={b.prompt} note={`${b.answered} answered${b.multi ? " · people could pick several" : ""}`}>
            <Bars
              items={b.options.map((o) => ({ label: o.label, value: o.count }))}
              max={Math.max(1, ...b.options.map((o) => o.count))}
              format={(v) => `${v}${b.answered ? ` · ${Math.round((v / b.answered) * 100)}%` : ""}`}
            />
          </Card>
        ))}

        {data.goals.length ? (
          <Card title="What they want to be able to do" note={`${data.goals.length} answers`}>
            <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
              {data.goals.map((g, i) => (
                <li key={i} className="text-slate-800">
                  &ldquo;{g.text}&rdquo; <span className="text-xs text-slate-400">— {g.name}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {/* Full data */}
      <h2 className="mt-10 text-xl font-semibold text-slate-900">Every learner ({data.learners.length})</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Job function</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-center">Comfort</th>
              <th className="px-3 py-2">Started at</th>
              {data.levels.map((l) => (
                <th key={l.rank} className="px-3 py-2 text-center">{l.name}</th>
              ))}
              <th className="px-3 py-2 text-center">Right</th>
              <th className="px-3 py-2">Placement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...data.learners]
              .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`))
              .map((l) => (
                <tr key={l.enrollmentId}>
                  <td className="px-3 py-2">
                    <Link href={`/admin/people/${l.userId}`} className="font-medium text-sl-blue hover:underline">
                      {l.firstName} {l.lastName}
                    </Link>
                    {l.isSample ? (
                      <span className="ml-2 rounded bg-purple-100 px-1.5 text-[10px] font-bold uppercase text-purple-800">Sample</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{l.jobFunction}</td>
                  <td className="px-3 py-2 text-slate-700">{l.status}</td>
                  <td className="px-3 py-2 text-center text-slate-700">{l.comfortTotal ?? "—"}</td>
                  <td className="px-3 py-2 text-slate-700">{l.startLevel ?? "—"}</td>
                  {data!.levels.map((lv) => {
                    const r = l.perLevel[lv.rank];
                    return (
                      <td key={lv.rank} className="px-3 py-2 text-center">
                        {r ? (
                          <span
                            className={
                              "rounded px-1.5 py-0.5 text-xs font-semibold " +
                              (r.outcome === "pass" ? "bg-green-100 text-green-800" : r.outcome === "fail" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-700")
                            }
                          >
                            {r.right}/{r.asked}
                          </span>
                        ) : (
                          <span className="text-slate-300">·</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-center text-slate-700">{l.questions ? `${l.right}/${l.questions}` : "—"}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{l.placement ?? "—"}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Level columns show right/asked at that level: green = passed, red = not passed.
      </p>

      {/* Sample records */}
      <section className="mt-10 rounded-xl border-2 border-dashed border-purple-300 bg-purple-50/50 p-6">
        <h2 className="text-lg font-semibold text-purple-900">Sample records</h2>
        <p className="mt-1 text-sm text-purple-900">
          Add realistic sample learners to this cohort so dashboards look like a full group. They take the real
          Skills Assessment with simulated answers (a mix of beginner, intermediate and advanced; most finished, some in
          progress or not started). They&apos;re labeled &ldquo;Sample&rdquo; everywhere and can be removed in one click.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-6">
          <form action={addSamples} className="flex items-end gap-2">
            <input type="hidden" name="cohortId" value={cohortId} />
            <input type="hidden" name="returnTo" value={here} />
            <label className="text-sm text-purple-900">
              How many
              <input
                name="count"
                type="number"
                min={1}
                max={100}
                defaultValue={60}
                className="mt-1 block w-24 rounded-lg border border-purple-300 bg-white px-2 py-1.5"
              />
            </label>
            <button className="rounded-lg bg-purple-700 px-3 py-2 text-sm font-semibold text-white hover:bg-purple-800">
              Add sample learners
            </button>
          </form>
          <form action={removeSamples} className="flex items-center gap-2">
            <input type="hidden" name="returnTo" value={here} />
            <label className="flex items-center gap-1 text-sm text-purple-900">
              <input type="checkbox" name="confirm" required /> I&apos;m sure
            </label>
            <button className="rounded-lg border border-purple-400 bg-white px-3 py-2 text-sm font-semibold text-purple-800 hover:bg-purple-100">
              Remove all sample records
            </button>
          </form>
        </div>
        <p className="mt-2 text-xs text-purple-800">Adding 60 takes about half a minute. Removing deletes sample records in every cohort.</p>
      </section>
    </Shell>
  );
}

function Stat({ label, value, strong }: { label: string; value: string | number; strong?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className={"mt-1 text-2xl " + (strong ? "font-bold text-sl-blue" : "font-semibold text-slate-900")}>{value}</p>
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-semibold text-slate-900">{title}</h3>
      {note ? <p className="text-xs text-slate-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Bars({ items, max, format }: { items: { label: string; value: number }[]; max: number; format: (v: number) => string }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {items.map((it) => (
        <li key={it.label} className="grid grid-cols-[minmax(0,1fr)_minmax(80px,40%)_auto] items-center gap-2">
          <span className="truncate text-slate-800" title={it.label}>{it.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-sl-blue" style={{ width: `${max ? Math.round((it.value / max) * 100) : 0}%` }} />
          </span>
          <span className="whitespace-nowrap text-right text-xs text-slate-600">{format(it.value)}</span>
        </li>
      ))}
    </ul>
  );
}

function Shell({ email, children }: { email?: string; children: React.ReactNode }) {
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10">{children}</main>
    </>
  );
}
