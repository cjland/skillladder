import { Suspense } from "react";
import Link from "next/link";
import { reportError } from "@/lib/errors";
import { findResetToken } from "@/app/c/[slug]/auth-actions";
import { ErrorPanel } from "@/components/error-panel";
import { CardPage, LoadingCard } from "@/components/page-shell";
import { ResetForm } from "@/components/auth-forms";
import { Notice } from "@/components/form";
import { AdminHeader } from "../../admin-header";

export default function AdminResetPage(props: PageProps<"/admin/reset/[token]">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <AdminHeader />
      <Suspense fallback={<LoadingCard />}>
        <Reset {...props} />
      </Suspense>
    </div>
  );
}

async function Reset({ params }: PageProps<"/admin/reset/[token]">) {
  const { token } = await params;
  let valid = false;
  try {
    valid = Boolean(await findResetToken(token));
  } catch (err) {
    return (
      <CardPage title="Set a new password">
        <ErrorPanel info={reportError("admin-reset-page", err)} />
      </CardPage>
    );
  }
  if (!valid) {
    return (
      <CardPage title="Set a new password">
        <Notice tone="warn">This reset link has expired or was already used.</Notice>
        <Link href="/admin/forgot" className="mt-4 inline-block text-sm font-medium text-sl-blue underline">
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
