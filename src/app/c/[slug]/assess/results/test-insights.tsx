import { buildTestInsights } from "@/lib/test-insights";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import type { AssessmentResult } from "@/lib/assessment";

/** TEST MODE ONLY (ERROR_MODE on): the details normally hidden from learners. */
export async function TestInsights({ attemptId, result }: { attemptId: string; result: AssessmentResult }) {
  let data: Awaited<ReturnType<typeof buildTestInsights>>;
  try {
    data = await buildTestInsights(attemptId, result);
  } catch (err) {
    return <ErrorPanel info={reportError("test-insights", err, { attemptId })} title="Couldn't build test insights" />;
  }

  return (
    <section className="mt-10 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/60 p-6">
      <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Test mode only — hidden from learners</p>
      <h2 className="mt-1 text-xl font-bold text-slate-900">Assessment details</h2>

      {/* Placement summary */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Suggested class" value={data.placedName} strong />
        <Stat label="Comfort total" value={data.comfortTotal !== null ? `${data.comfortTotal} / ${data.comfort.length * 5}` : "—"} />
        <Stat label="Questions started at" value={data.startLevelName ?? "—"} />
      </div>
      <p className="mt-3 text-sm text-slate-700">{data.placedFocus}</p>

      {/* Level path */}
      {data.levels.length ? (
        <div className="mt-5">
          <h3 className="font-semibold text-slate-900">How the placement was reached</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.levels.map((l) => (
              <li key={l.rank} className="flex items-center gap-2">
                <span className={"rounded px-2 py-0.5 text-xs font-bold " + (l.passed ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>
                  {l.passed ? "PASSED" : "NOT PASSED"}
                </span>
                <span className="text-slate-800">
                  {l.name}: {l.right} of {l.asked} right
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Rules: after 4 questions, 3+ right moves up, 0–1 moves down, 2 asks 2 more (4 of 6 passes). Placement = lowest
            level not passed.
          </p>
        </div>
      ) : null}

      {/* Question by question */}
      <div className="mt-6">
        <h3 className="font-semibold text-slate-900">Scenario questions, in order</h3>
        <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Level · Skill</th>
                <th className="px-3 py-2">Question</th>
                <th className="px-3 py-2">Their answer</th>
                <th className="px-3 py-2">Correct answer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.answers.map((a) => (
                <tr key={a.n} className="align-top">
                  <td className="px-3 py-2 text-slate-500">{a.n}</td>
                  <td className="px-3 py-2">
                    <span className="font-medium text-slate-900">{a.levelName}</span>
                    <span className="block text-xs text-slate-500">{a.skillName}</span>
                  </td>
                  <td className="max-w-xs px-3 py-2 text-slate-700">{a.prompt}</td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        "mr-1 inline-block rounded px-1.5 text-xs font-bold " +
                        (a.result === "right" ? "bg-green-100 text-green-800" : a.result === "wrong" ? "bg-red-100 text-red-800" : "bg-slate-200 text-slate-700")
                      }
                    >
                      {a.result === "right" ? "✓" : a.result === "wrong" ? "✗" : "?"}
                    </span>
                    <span className={a.chosen.startsWith("=") ? "font-mono text-xs" : ""}>{a.chosen}</span>
                  </td>
                  <td className={"px-3 py-2 text-slate-700 " + (a.correctAnswer.startsWith("=") ? "font-mono text-xs" : "")}>
                    {a.correctAnswer}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Comfort + getting started */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">Comfort ratings</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {data.comfort.map((c) => (
              <li key={c.prompt} className="flex justify-between gap-3">
                <span className="text-slate-700">
                  {c.prompt} <span className="text-xs text-slate-400">({c.levelName})</span>
                </span>
                <span className="font-semibold text-slate-900">{c.rating}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">Getting started</h3>
          <dl className="mt-2 space-y-2 text-sm">
            {data.profile.map((p) => (
              <div key={p.prompt}>
                <dt className="text-slate-500">{p.prompt}</dt>
                <dd className="font-medium text-slate-900">{p.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Content suggestion */}
      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-semibold text-slate-900">Suggested content for this learner ({data.placedName} class)</h3>
        <p className="mt-1 text-xs text-slate-500">
          First draft from simple rules: missed skills first, then untested ones. This will be refined once we can
          see results across the whole cohort.
        </p>

        {data.review.length ? (
          <div className="mt-3">
            <p className="text-sm font-semibold text-slate-800">Quick review first (missed at a lower level)</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
              {data.review.map((r) => (
                <li key={r.skill}>{r.content}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {data.sessions.map((s) => (
            <div key={s.title} className="rounded-lg bg-slate-50 p-3">
              <p className="text-sm font-semibold text-slate-900">{s.title} · ~1 hour</p>
              <ul className="mt-2 space-y-2 text-sm">
                {s.items.map((i) => (
                  <li key={i.skill}>
                    <span className="text-slate-800">{i.content}</span>
                    <span className="block text-xs text-slate-500">{i.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {data.practiceFiles.length ? (
          <div className="mt-3">
            <p className="text-sm font-semibold text-slate-800">Practice files that match their work</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
              {data.practiceFiles.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {data.notes.length ? (
          <div className="mt-3">
            <p className="text-sm font-semibold text-slate-800">Notes for the instructor</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
              {data.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className={"mt-1 text-lg " + (strong ? "font-bold text-[var(--brand)]" : "font-semibold text-slate-900")}>{value}</p>
    </div>
  );
}
