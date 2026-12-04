import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { ErrorPanel } from "@/components/error-panel";
import { Notice } from "@/components/form";
import Link from "next/link";
import { getPlacementAttempt } from "@/lib/assessment";
import { reportError } from "@/lib/errors";

export default function MePage(props: PageProps<"/c/[slug]/me">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </main>
      }
    >
      <Me {...props} />
    </Suspense>
  );
}

type Step = {
  title: string;
  detail: string;
  state: "done" | "next" | "later";
  link?: { href: string; label: string };
};

async function Me({ params, searchParams }: PageProps<"/c/[slug]/me">) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await loadCohortContext(slug, "me-page");

  if (ctx.kind === "error") {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <ErrorPanel info={ctx.info} title="We couldn't load your page" />
      </main>
    );
  }
  if (ctx.kind === "not_found") notFound();
  if (!ctx.user) redirect(`/c/${slug}/login`);
  if (!ctx.enrollment || !ctx.enrollment.consentAt) redirect(`/c/${slug}/join`);

  const { user, enrollment } = ctx;
  const level = enrollment.placedLevelName ?? enrollment.suggestedLevelName;
  const showLevel = ctx.data.cohort.showLevelToLearner;

  let attempt: Awaited<ReturnType<typeof getPlacementAttempt>> = null;
  try {
    attempt = await getPlacementAttempt(enrollment.id);
  } catch (err) {
    reportError("me-attempt", err, { slug });
  }
  const assessed = Boolean(attempt?.completedAt);

  const steps: Step[] = [
    { title: "Create your profile", detail: "Done — thanks!", state: "done" },
    assessed
      ? {
          title: "Take the Skills Assessment",
          detail: "Done — thanks!",
          state: "done",
          link: { href: `/c/${slug}/assess/results`, label: "See your results" },
        }
      : {
          title: "Take the Skills Assessment",
          detail: attempt
            ? "You've started — pick up where you left off."
            : "About 10 minutes. Helps us place you in the right class.",
          state: "next",
          link: { href: `/c/${slug}/assess`, label: attempt ? "Continue the assessment" : "Start the assessment" },
        },
    {
      title: "Get your class placement",
      detail: enrollment.groupName
        ? `You're in ${enrollment.groupName}${showLevel && level ? ` (${level})` : ""}.`
        : assessed
          ? showLevel && level
            ? `Suggested level: ${level}. Your group will be assigned soon.`
            : "We're reviewing your results. Your group will be assigned soon."
          : "We'll place you after your Skills Assessment.",
      state: enrollment.groupName ? "done" : assessed ? "next" : "later",
    },
    { title: "Attend your 3 classes", detail: "Rate what you learned after each class with the QR code.", state: "later" },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-6 py-10">
      {sp.welcome === "1" ? (
        <Notice tone="success">Your profile is set up, {user.firstName}. Welcome aboard!</Notice>
      ) : null}

      <section>
        <h1 className="text-2xl font-bold text-slate-900">Hi, {user.firstName}</h1>
        <p className="mt-1 text-slate-600">Here&apos;s where you are in the program.</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 font-semibold text-slate-900">Your progress</h2>
        <ol className="space-y-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span
                className={
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold " +
                  (s.state === "done"
                    ? "bg-green-600 text-white"
                    : s.state === "next"
                      ? "bg-[var(--brand)] text-white"
                      : "bg-slate-200 text-slate-500")
                }
                aria-hidden
              >
                {s.state === "done" ? "✓" : i + 1}
              </span>
              <div>
                <p className={"font-medium " + (s.state === "later" ? "text-slate-500" : "text-slate-900")}>
                  {s.title}
                  {s.state === "next" ? (
                    <span className="ml-2 rounded bg-[var(--brand)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--brand)]">
                      Next
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-slate-600">{s.detail}</p>
                {s.link ? (
                  <Link
                    href={s.link.href}
                    className={
                      s.state === "next"
                        ? "mt-2 inline-block rounded-lg bg-[var(--brand)] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                        : "mt-1 inline-block text-sm font-medium text-[var(--brand)] underline"
                    }
                  >
                    {s.link.label}
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 font-semibold text-slate-900">Your profile</h2>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Name" value={`${user.firstName} ${user.lastName}`} />
          <Item label="Email" value={user.email} />
          <Item label="Job function" value={enrollment.jobFunctionName ?? "—"} />
          <Item label="Job title" value={enrollment.title ?? "—"} />
        </dl>
      </section>
    </main>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900">{value}</dd>
    </div>
  );
}
