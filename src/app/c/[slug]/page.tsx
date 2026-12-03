import { Suspense } from "react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getCohortBySlug, safeColor, safeUrl } from "@/lib/cohorts";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { RegisterForm } from "./register-form";

export default function CohortPage({ params }: PageProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<div className="flex-1 bg-slate-50" />}>
      <CohortLanding params={params} />
    </Suspense>
  );
}

async function CohortLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let data: Awaited<ReturnType<typeof getCohortBySlug>>;
  try {
    data = await getCohortBySlug(slug);
  } catch (err) {
    const info = reportError("cohort-page", err, { slug });
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <ErrorPanel info={info} title="We couldn't load this program" />
      </main>
    );
  }
  if (!data) notFound();

  const { cohort, org, jobFunctions } = data;
  const primary = safeColor(org.primaryColor, "#0267ba");
  const logoUrl = safeUrl(org.logoUrl);
  const open = cohort.status === "registration" || cohort.status === "active";

  return (
    <div
      className="flex flex-1 flex-col bg-slate-50"
      style={{ "--brand": primary } as React.CSSProperties}
    >
      <header className="bg-[var(--brand)] text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-6 py-5">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-10 w-auto rounded bg-white p-1" />
          ) : null}
          <div>
            <p className="text-sm opacity-80">{org.name}</p>
            <h1 className="text-xl font-semibold">{cohort.name}</h1>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        {cohort.welcomeMessage ? (
          <p className="mb-8 text-lg text-slate-700">{cohort.welcomeMessage}</p>
        ) : null}

        {open ? (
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
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-700">
            Registration for this program isn&apos;t open right now. Please check with your program
            coordinator.
          </p>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 px-6 py-4 text-xs text-slate-500">
          <span>Powered by</span>
          <Image src="/logo-mark.png" alt="" width={36} height={20} />
          <span className="font-semibold">
            <span className="text-sl-navy">Skill</span>
            <span className="text-sl-blue">Ladder</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
