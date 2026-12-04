import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import {
  allStages,
  getPlacementAttempt,
  loadBank,
  questionsForStage,
  toClientQuestions,
  type Stage,
} from "@/lib/assessment";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { StageForm } from "../stage-form";

export default function AssessRunPage(props: PageProps<"/c/[slug]/assess/run">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
          <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </main>
      }
    >
      <Run {...props} />
    </Suspense>
  );
}

async function load(slug: string) {
  const ctx = await loadCohortContext(slug, "assess-run");
  if (ctx.kind !== "ok" || !ctx.user || !ctx.enrollment) return { kind: "ctx", ctx } as const;
  try {
    const attempt = await getPlacementAttempt(ctx.enrollment.id);
    if (!attempt) return { kind: "none", ctx } as const;
    if (attempt.completedAt) return { kind: "complete", ctx } as const;
    const bank = await loadBank(ctx.data.cohort.subjectId);
    const stage = (attempt.stage ?? "profile") as Stage;
    const stages = allStages(bank);
    const qs = toClientQuestions(bank, questionsForStage(bank, stage), attempt.id);
    const levelName = stage.startsWith("level:") ? bank.levelByRank.get(Number(stage.split(":")[1]))?.name : null;
    return { kind: "ok", ctx, stage, stages, qs, levelName } as const;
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
  if (!ctx.enrollment) redirect(`/c/${slug}/join`);
  if (r.kind === "error") return <Main><ErrorPanel info={r.error} title="We couldn't load the skills check" /></Main>;
  if (r.kind === "none" || r.kind === "ctx") redirect(`/c/${slug}/assess`);
  if (r.kind === "complete") redirect(`/c/${slug}/assess/results`);

  const { stage, stages, qs, levelName } = r;
  const idx = Math.max(0, stages.indexOf(stage));
  const isProfile = stage === "profile";

  return (
    <Main>
      <div className="mb-6">
        <p className="text-sm font-medium text-[var(--brand)]">
          Part {idx + 1} of up to {stages.length}
        </p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.round((idx / stages.length) * 100)}%` }} />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          {isProfile ? "About your work" : `${levelName ?? "Skills"} skills`}
        </h1>
        <p className="mt-1 text-slate-600">
          {isProfile
            ? "A few quick questions so we can make the classes relevant to you."
            : "Rate each skill, then answer the questions. It's fine to choose “I'm not sure.”"}
        </p>
      </div>

      {qs.length ? (
        <StageForm
          cohortSlug={slug}
          stage={stage}
          questions={qs}
          submitLabel={idx + 1 >= stages.length ? "Finish" : "Save and continue"}
        />
      ) : (
        <ErrorPanel
          info={{ id: "NOQ", code: "NO_QUESTIONS", userMessage: "This part of the skills check has no questions yet." }}
        />
      )}
    </Main>
  );
}

function Main({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">{children}</main>;
}
