import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import {
  allStages,
  comfortQuestions,
  currentStage,
  getPlacementAttempt,
  loadBank,
  profileQuestions,
  toClientQuestions,
  type AssessmentResult,
} from "@/lib/assessment";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { StageForm } from "../stage-form";

export default function AssessRunPage(props: PageProps<"/c/[slug]/assess/run">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </main>
      }
    >
      <Run {...props} />
    </Suspense>
  );
}

const PART_TITLES = {
  profile: "Getting started",
  comfort: "Your comfort level",
  q: "Scenario questions",
} as const;

async function load(slug: string) {
  const ctx = await loadCohortContext(slug, "assess-run");
  if (ctx.kind !== "ok" || !ctx.user || !ctx.enrollment) return { kind: "ctx", ctx } as const;
  try {
    const attempt = await getPlacementAttempt(ctx.enrollment.id);
    if (!attempt) return { kind: "none", ctx } as const;
    const bank = await loadBank(ctx.data.cohort.subjectId);
    const stage = currentStage(attempt, bank);
    if (stage === "done") return { kind: "complete", ctx } as const;

    const stages = allStages(bank);
    if (stage === "q") {
      const adaptive = (attempt.result as AssessmentResult | null)?.adaptive;
      const q = adaptive?.currentQuestionId ? bank.questionById.get(adaptive.currentQuestionId) : undefined;
      if (!adaptive || !q) return { kind: "broken", ctx, attemptId: attempt.id } as const;
      return {
        kind: "ok",
        ctx,
        stage,
        stages,
        qs: toClientQuestions(bank, [q], attempt.id),
        questionId: q.id as string | undefined,
        questionNumber: adaptive.asked.length + 1,
      } as const;
    }
    const raw = stage === "profile" ? profileQuestions(bank) : comfortQuestions(bank);
    return {
      kind: "ok",
      ctx,
      stage,
      stages,
      qs: toClientQuestions(bank, raw, attempt.id),
      questionId: undefined as string | undefined,
      questionNumber: 0,
    } as const;
  } catch (err) {
    return { kind: "error", ctx, error: reportError("assess-run", err, { slug }) } as const;
  }
}

async function Run({ params }: PageProps<"/c/[slug]/assess/run">) {
  const { slug } = await params;
  const r = await load(slug);
  const { ctx } = r;

  if (ctx.kind === "error") return <Main><ErrorPanel info={ctx.info} /></Main>;
  if (ctx.kind === "not_found") notFound();
  if (!ctx.user) redirect(`/c/${slug}/login`);
  if (!ctx.enrollment || !ctx.enrollment.consentAt) redirect(`/c/${slug}/join`);
  if (r.kind === "error") return <Main><ErrorPanel info={r.error} title="We couldn't load the Skills Assessment" /></Main>;
  if (r.kind === "none" || r.kind === "ctx") redirect(`/c/${slug}/assess`);
  if (r.kind === "complete") redirect(`/c/${slug}/assess/results`);
  if (r.kind === "broken") {
    return (
      <Main>
        <ErrorPanel
          info={reportError("assess-run-state", new Error("Adaptive state missing or question retired"), { attemptId: r.attemptId })}
          title="We couldn't load your next question"
        />
      </Main>
    );
  }

  const { stage, stages, qs, questionId, questionNumber } = r;
  const partIndex = Math.max(0, stages.indexOf(stage));
  // Progress: each part is an equal share; scenario questions fill the last share (about 12 questions).
  const base = (partIndex / stages.length) * 100;
  const within = stage === "q" ? Math.min(questionNumber - 1, 12) / 12 : 0;
  const pct = Math.round(base + within * (100 / stages.length));

  return (
    <Main>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Skills Assessment</h1>
        <p className="mt-1 text-sm font-medium text-[var(--brand)]">
          Part {partIndex + 1} of {stages.length} · {PART_TITLES[stage as keyof typeof PART_TITLES]}
          {stage === "q" ? ` · Question ${questionNumber}` : ""}
        </p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-3 text-slate-600">
          {stage === "profile"
            ? "A few quick questions about you and how you use Excel."
            : stage === "comfort"
              ? "Rate how comfortable you are with each area. This sets where your questions start."
              : "Pick the best answer for each situation. Questions adjust to you, so most people answer 8–14. It's fine to choose “I'm not sure.”"}
        </p>
      </div>

      {qs.length ? (
        <StageForm
          key={questionId ?? stage}
          cohortSlug={slug}
          stage={stage}
          questions={qs}
          questionId={questionId}
          submitLabel={stage === "q" ? "Next" : "Save and continue"}
        />
      ) : (
        <ErrorPanel info={{ id: "NOQ", code: "NO_QUESTIONS", userMessage: "This part of the assessment has no questions yet." }} />
      )}
    </Main>
  );
}

function Main({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>;
}
