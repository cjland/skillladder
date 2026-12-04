import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { loadCohortContext } from "@/lib/cohort-page";
import { ErrorPanel } from "@/components/error-panel";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { LoginForm } from "@/components/auth-forms";

export default function LoginPage(props: PageProps<"/c/[slug]/login">) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <Login {...props} />
    </Suspense>
  );
}

async function Login({ params, searchParams }: PageProps<"/c/[slug]/login">) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await loadCohortContext(slug, "login-page");

  if (ctx.kind === "error") {
    return (
      <CardPage title="Sign in">
        <ErrorPanel info={ctx.info} />
      </CardPage>
    );
  }
  if (ctx.kind === "not_found") notFound();
  if (ctx.user) redirect(ctx.enrollment?.consentAt ? `/c/${slug}/me` : `/c/${slug}/join`);
  const email = typeof sp.email === "string" ? sp.email.slice(0, 254) : undefined;

  return (
    <CardPage title="Sign in" subtitle={ctx.data.cohort.name}>
      <LoginForm cohortSlug={slug} signedOut={sp.signedOut === "1"} initialEmail={email} />
    </CardPage>
  );
}
