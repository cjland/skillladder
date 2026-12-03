import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { isCohortOpen } from "@/lib/cohorts";
import { ErrorPanel } from "@/components/error-panel";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { JoinForm } from "@/components/auth-forms";
import { Notice } from "@/components/form";

export default function JoinPage(props: PageProps<"/c/[slug]/join">) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <Join {...props} />
    </Suspense>
  );
}

async function Join({ params }: PageProps<"/c/[slug]/join">) {
  const { slug } = await params;
  const ctx = await loadCohortContext(slug, "join-page");

  if (ctx.kind === "error") {
    return (
      <CardPage title="Join this program">
        <ErrorPanel info={ctx.info} />
      </CardPage>
    );
  }
  if (ctx.kind === "not_found") notFound();
  if (!ctx.user) redirect(`/c/${slug}/login`);
  if (ctx.enrollment) redirect(`/c/${slug}/me`);

  const { cohort, jobFunctions } = ctx.data;
  return (
    <CardPage
      title={`Join ${cohort.name}`}
      subtitle={`Signed in as ${ctx.user.email}. Tell us a little about your role in this program.`}
    >
      {isCohortOpen(cohort.status) ? (
        <JoinForm
          cohortSlug={slug}
          jobFunctions={jobFunctions.map((j) => ({ id: j.id, name: j.name }))}
          visibilityNotice={cohort.visibilityNotice}
        />
      ) : (
        <Notice tone="warn">Registration for this program isn&apos;t open right now.</Notice>
      )}
    </CardPage>
  );
}
