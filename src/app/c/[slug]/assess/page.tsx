import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { allStages, getPlacementAttempt, loadBank } from "@/lib/assessment";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { Notice, buttonClass } from "@/components/form";
import { LoadingCard } from "@/components/page-shell";
import { startAssessment } from "./actions";

export default function AssessIntroPage(props: PageProps<"/c/[slug]/assess">) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <Intro {...props} />
    </Suspense>
  );
}

async function load(slug: string) {
  const ctx = await loadCohortContext(slug, "assess-intro");
  if (ctx.kind !== "ok" || !ctx.user || !ctx.enrollment) return { ctx } as const;
  try {
    const bank = await loadBank(ctx.data.cohort.subjectId);
    const attempt = await getPlacementAttempt(ctx.enrollment.id);
    const levelStages = allStages(bank).filter((s) => s.startsWith("level:")).length;
    return { ctx, attempt, levelStages, ready: levelStages > 0 } as const;
  } catch (err) {
    return { ctx, error: reportError("assess-intro", err, { slug }) } as const;
  }
}

async function Intro({ params, searchParams }: PageProps<"/c/[slug]/assess">) {
  const { slug } = await params;
  const sp = await searchParams;
  const r = await load(slug);
  const { ctx } = r;

  if (ctx.kind === "error") return <Wrap><ErrorPanel info={ctx.info} /></Wrap>;
  if (ctx.kind === "not_found") notFound();
  if (!ctx.user) redirect(`/c/${slug}/login`);
  if (!ctx.enrollment) redirect(`/c/${slug}/join`);
  if ("error" in r && r.error) return <Wrap><ErrorPanel info={r.error} /></Wrap>;
  if (!("attempt" in r)) return null;

  if (r.attempt?.completedAt) redirect(`/c/${slug}/assess/results`);

  return (
    <Wrap>
      <h1 className="text-2xl font-bold text-slate-900">Skills check</h1>
      <p className="mt-2 text-slate-700">
        This short check helps us put you in the class that fits you best. It is <strong>not a test</strong> — there&apos;s
        nothing to pass or fail, and it&apos;s fine to choose &ldquo;I&apos;m not sure.&rdquo;
      </p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-slate-700">
        <li>A few questions about how you use Excel at work</li>
        <li>Rate how comfortable you are with some Excel skills</li>
        <li>Answer a few short questions — they get harder only if you&apos;re doing well</li>
      </ul>
      <p className="mt-4 text-sm text-slate-500">
        About 10–15 minutes. Your answers save as you go, so you can stop and come back later.
      </p>

      {sp.error ? (
        <div className="mt-4">
          <Notice tone="warn">Something went wrong starting the skills check (Error ID {String(sp.error)}). Please try again.</Notice>
        </div>
      ) : null}

      {r.ready ? (
        <form action={startAssessment} className="mt-6">
          <input type="hidden" name="cohortSlug" value={slug} />
          <button className={buttonClass}>{r.attempt ? "Continue where I left off" : "Start the skills check"}</button>
        </form>
      ) : (
        <div className="mt-6">
          <Notice tone="warn">The skills check isn&apos;t ready yet. Please check back soon.</Notice>
        </div>
      )}
      <Link href={`/c/${slug}/me`} className="mt-6 inline-block text-sm text-[var(--brand)] underline">
        Back to my home page
      </Link>
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">{children}</section>
    </main>
  );
}
