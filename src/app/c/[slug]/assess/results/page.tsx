import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { getPlacementAttempt, summarizeForLearner, type AssessmentResult } from "@/lib/assessment";
import { isErrorMode, reportError } from "@/lib/errors";
import { resetMyAssessment } from "../actions";
import { TestInsights } from "./test-insights";
import { ErrorPanel } from "@/components/error-panel";
import { Notice } from "@/components/form";

export default function AssessResultsPage(props: PageProps<"/c/[slug]/assess/results">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </main>
      }
    >
      <Results {...props} />
    </Suspense>
  );
}

async function load(slug: string) {
  const ctx = await loadCohortContext(slug, "assess-results");
  if (ctx.kind !== "ok" || !ctx.user || !ctx.enrollment) return { ctx } as const;
  try {
    return { ctx, attempt: await getPlacementAttempt(ctx.enrollment.id) } as const;
  } catch (err) {
    return { ctx, error: reportError("assess-results", err, { slug }) } as const;
  }
}

async function Results({ params, searchParams }: PageProps<"/c/[slug]/assess/results">) {
  const { slug } = await params;
  const sp = await searchParams;
  const r = await load(slug);
  const { ctx } = r;

  if (ctx.kind === "error") return <Main><ErrorPanel info={ctx.info} /></Main>;
  if (ctx.kind === "not_found") notFound();
  if (!ctx.user) redirect(`/c/${slug}/login`);
  if (!ctx.enrollment || !ctx.enrollment.consentAt) redirect(`/c/${slug}/join`);
  if ("error" in r && r.error) return <Main><ErrorPanel info={r.error} /></Main>;
  if (!("attempt" in r) || !r.attempt?.completedAt || !r.attempt.result) redirect(`/c/${slug}/assess`);

  const result = r.attempt.result as AssessmentResult;
  const { strengths, focus } = summarizeForLearner(result);
  const showLevel = ctx.data.cohort.showLevelToLearner;
  const levelName = result.suggestedLevelRank ? result.levels[String(result.suggestedLevelRank)]?.name : null;

  return (
    <Main>
      {sp.done === "1" ? (
        <div className="mb-6">
          <Notice tone="success">Thanks, {ctx.user.firstName} — your skills assessment is complete!</Notice>
        </div>
      ) : null}

      <h1 className="text-2xl font-bold text-slate-900">Your Skills Assessment results</h1>
      <p className="mt-2 text-slate-600">
        {showLevel && levelName ? (
          <>
            We suggest the <strong>{levelName}</strong> class for you. Your program coordinator will confirm your group.
          </>
        ) : (
          <>Thanks! We&apos;ll use this to place you in the right class. Your program coordinator will confirm your group.</>
        )}
      </p>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-slate-900">What you already do well</h2>
        {strengths.length ? (
          <ul className="mt-3 space-y-2">
            {strengths.map((s) => (
              <li key={s.code} className="flex items-start gap-2">
                <span className="mt-0.5 text-green-600" aria-hidden>✓</span>
                <span className="text-slate-800">{s.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-slate-600">We&apos;ll build your strengths together — everyone starts somewhere!</p>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-slate-900">What we&apos;ll work on</h2>
        {focus.length ? (
          <ul className="mt-3 space-y-2">
            {focus.map((s) => (
              <li key={s.code} className="flex items-start gap-2">
                <span className="mt-0.5 text-[var(--brand)]" aria-hidden>→</span>
                <span className="text-slate-800">
                  {s.name} <span className="text-sm text-slate-500">· {s.topic}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-slate-600">You&apos;re in great shape — your classes will focus on going further.</p>
        )}
      </section>

      <Link
        href={`/c/${slug}/me`}
        className="mt-6 inline-block rounded-lg bg-[var(--brand)] px-4 py-2.5 font-semibold text-white hover:opacity-90"
      >
        Back to my home page
      </Link>

      {isErrorMode() ? <TestInsights attemptId={r.attempt.id} result={result} /> : null}

      {isErrorMode() ? (
        <form action={resetMyAssessment} className="mt-8 rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
          <input type="hidden" name="cohortSlug" value={slug} />
          <p className="font-semibold">ERROR_MODE testing tool</p>
          <p className="mt-1">Delete your own assessment answers and take it again.</p>
          <button className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700">
            Retake my assessment
          </button>
        </form>
      ) : null}
    </Main>
  );
}

function Main({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">{children}</main>;
}
