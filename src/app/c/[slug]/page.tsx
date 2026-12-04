import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCohortBySlug, getEnrollment, isCohortOpen } from "@/lib/cohorts";
import { getCurrentUser } from "@/lib/session";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { RegisterForm } from "./register-form";

export default function CohortPage({ params }: PageProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <CohortLanding params={params} />
    </Suspense>
  );
}

async function load(slug: string) {
  const data = await getCohortBySlug(slug);
  if (!data) return null;
  const user = await getCurrentUser();
  const enrollment = user ? await getEnrollment(user.id, data.cohort.id) : null;
  return { ...data, user, enrollment };
}

const primaryLink =
  "mt-4 inline-block rounded-lg bg-[var(--brand)] px-4 py-2.5 font-semibold text-white hover:opacity-90";

async function CohortLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load(slug);
  } catch (err) {
    const info = reportError("cohort-page", err, { slug });
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <ErrorPanel info={info} title="We couldn't load this program" />
      </main>
    );
  }
  if (!data) notFound();

  const { cohort, jobFunctions, user, enrollment } = data;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      {cohort.welcomeMessage ? <p className="mb-8 text-lg text-slate-700">{cohort.welcomeMessage}</p> : null}

      {user ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Welcome back, {user.firstName}</h2>
          {enrollment?.consentAt ? (
            <Link href={`/c/${cohort.slug}/me`} className={primaryLink}>
              Go to your home page
            </Link>
          ) : (
            <>
              <p className="mt-2 text-slate-600">
                {enrollment ? "Finish your profile to get started." : "You’re signed in but haven’t joined this program yet."}
              </p>
              <Link href={`/c/${cohort.slug}/join`} className={primaryLink}>
                {enrollment ? "Finish my profile" : "Join this program"}
              </Link>
            </>
          )}
        </section>
      ) : isCohortOpen(cohort.status) ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-lg font-semibold text-slate-900">Create your profile</h2>
          <p className="mb-6 text-sm text-slate-500">Takes about a minute.</p>
          <RegisterForm
            cohortSlug={cohort.slug}
            jobFunctions={jobFunctions.map((j) => ({ id: j.id, name: j.name }))}
            visibilityNotice={cohort.visibilityNotice}
          />
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-6 text-slate-700">
          <p>Registration for this program isn&apos;t open right now.</p>
          <p className="mt-2">
            Already registered?{" "}
            <Link href={`/c/${cohort.slug}/login`} className="font-medium text-[var(--brand)] underline">
              Sign in
            </Link>
          </p>
        </section>
      )}
    </main>
  );
}
