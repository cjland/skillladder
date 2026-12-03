import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCohortBySlug } from "@/lib/cohorts";
import { reportError, type ErrorInfo } from "@/lib/errors";
import { findResetToken } from "../../auth-actions";
import { ErrorPanel } from "@/components/error-panel";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { ResetForm } from "@/components/auth-forms";
import { Notice } from "@/components/form";

export default function ResetPage(props: PageProps<"/c/[slug]/reset/[token]">) {
  return (
    <Suspense fallback={<LoadingCard />}>
      <Reset {...props} />
    </Suspense>
  );
}

async function Reset({ params }: PageProps<"/c/[slug]/reset/[token]">) {
  const { slug, token } = await params;

  let found: { cohort: boolean; valid: boolean } | null = null;
  let error: ErrorInfo | null = null;
  try {
    const cohort = await getCohortBySlug(slug);
    found = { cohort: Boolean(cohort), valid: Boolean(await findResetToken(token)) };
  } catch (err) {
    error = reportError("reset-page", err, { slug });
  }

  if (error) {
    return (
      <CardPage title="Set a new password">
        <ErrorPanel info={error} />
      </CardPage>
    );
  }
  if (!found?.cohort) notFound();

  if (!found.valid) {
    return (
      <CardPage title="Set a new password">
        <Notice tone="warn">This reset link has expired or was already used.</Notice>
        <Link href={`/c/${slug}/forgot`} className="mt-4 inline-block text-sm font-medium text-[var(--brand)] underline">
          Request a new link
        </Link>
      </CardPage>
    );
  }

  return (
    <CardPage title="Set a new password" subtitle="Choose a password with at least 8 characters.">
      <ResetForm token={token} />
    </CardPage>
  );
}
