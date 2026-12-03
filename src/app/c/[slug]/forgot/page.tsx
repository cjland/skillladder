import { Suspense } from "react";
import { notFound } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { ErrorPanel } from "@/components/error-panel";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { ForgotForm } from "@/components/auth-forms";

export default function ForgotPage(props: PageProps<"/c/[slug]/forgot">) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <Forgot {...props} />
    </Suspense>
  );
}

async function Forgot({ params }: PageProps<"/c/[slug]/forgot">) {
  const { slug } = await params;
  const ctx = await loadCohortContext(slug, "forgot-page");

  if (ctx.kind === "error") {
    return (
      <CardPage title="Reset your password">
        <ErrorPanel info={ctx.info} />
      </CardPage>
    );
  }
  if (ctx.kind === "not_found") notFound();

  return (
    <CardPage title="Reset your password" subtitle="Enter your email and we'll send you a link to set a new password.">
      <ForgotForm cohortSlug={slug} />
    </CardPage>
  );
}
