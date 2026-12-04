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
  if (ctx.enrollment?.consentAt) redirect(`/c/${slug}/me`);

  const { cohort, jobFunctions } = ctx.data;
  const invited = Boolean(ctx.enrollment); // added by an admin; just needs to finish the profile
  return (
    <CardPage
      title={invited ? `Welcome, ${ctx.user.firstName}!` : `Join ${cohort.name}`}
      subtitle={
        invited
          ? `You've been added to ${cohort.name}. Confirm a couple of details and you're ready for your Skills Assessment.`
          : `Signed in as ${ctx.user.email}. Tell us a little about your role in this program.`
      }
    >
      {invited || isCohortOpen(cohort.status) ? (
        <JoinForm
          cohortSlug={slug}
          jobFunctions={jobFunctions.map((j) => ({ id: j.id, name: j.name }))}
          visibilityNotice={cohort.visibilityNotice}
          defaults={{ jobFunctionId: ctx.enrollment?.jobFunctionId, title: ctx.enrollment?.title }}
          submitLabel={invited ? "Continue" : "Join this program"}
        />
      ) : (
        <Notice tone="warn">Registration for this program isn&apos;t open right now.</Notice>
      )}
    </CardPage>
  );
}
