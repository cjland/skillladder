import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { getCohortBySlug, safeColor, safeUrl } from "@/lib/cohorts";
import { getCurrentUser } from "@/lib/session";
import { reportError } from "@/lib/errors";
import { ErrorPanel } from "@/components/error-panel";
import { logout } from "./auth-actions";

/**
 * Branded frame for every cohort page: org colors/logo header, signed-in
 * user menu, "Powered by SkillLadder" footer. Pages render inside it.
 */
export default function CohortLayout({ children, params }: LayoutProps<"/c/[slug]">) {
  return (
    <Suspense fallback={<div className="flex-1 bg-slate-50" />}>
      <CohortFrame params={params}>{children}</CohortFrame>
    </Suspense>
  );
}

async function CohortFrame({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}) {
  const { slug } = await params;

  let data: Awaited<ReturnType<typeof getCohortBySlug>>;
  try {
    data = await getCohortBySlug(slug);
  } catch (err) {
    const info = reportError("cohort-layout", err, { slug });
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <ErrorPanel info={info} title="We couldn't load this program" />
      </main>
    );
  }

  // Unknown cohort: let the page call notFound() inside a plain frame.
  if (!data) return <div className="flex flex-1 flex-col bg-slate-50">{children}</div>;

  const { cohort, org } = data;
  const primary = safeColor(org.primaryColor, "#0267ba");
  const logoUrl = safeUrl(org.logoUrl);

  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": primary } as React.CSSProperties}>
      <header className="bg-[var(--brand)] text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-6 py-5">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-10 w-auto rounded bg-white p-1" />
          ) : null}
          <Link href={`/c/${cohort.slug}`} className="min-w-0 flex-1">
            <p className="text-sm opacity-80">{org.name}</p>
            <p className="truncate text-xl font-semibold">{cohort.name}</p>
          </Link>
          <Suspense fallback={null}>
            <UserMenu slug={cohort.slug} />
          </Suspense>
        </div>
      </header>

      <div className="flex flex-1 flex-col">{children}</div>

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

async function UserMenu({ slug }: { slug: string }) {
  let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
  try {
    user = await getCurrentUser();
  } catch (err) {
    reportError("cohort-user-menu", err, { slug });
  }

  if (!user) {
    return (
      <Link
        href={`/c/${slug}/login`}
        className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium hover:bg-white/25"
      >
        Sign in
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-3 text-sm">
      {user.platformRole === "super_admin" ? (
        <Link href="/admin" className="rounded-lg bg-white/15 px-3 py-1.5 hover:bg-white/25">
          Admin
        </Link>
      ) : null}
      <Link href={`/c/${slug}/me`} className="font-medium hover:underline">
        {user.firstName}
      </Link>
      <form action={logout}>
        <input type="hidden" name="cohortSlug" value={slug} />
        <button className="rounded-lg bg-white/15 px-3 py-1.5 hover:bg-white/25">Sign out</button>
      </form>
    </div>
  );
}
