import Image from "next/image";
import Link from "next/link";
import { logout } from "@/app/c/[slug]/auth-actions";

export function AdminHeader({ email }: { email?: string }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-3">
        <Link href="/admin" className="flex items-center gap-3">
          <Image src="/logo-mark.png" alt="" width={48} height={26} />
          <span className="text-lg font-bold">
            <span className="text-sl-navy">Skill</span>
            <span className="text-sl-blue">Ladder</span>
          </span>
        </Link>
        <span className="rounded bg-sl-navy px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
          Super Admin
        </span>
        {email ? (
          <nav className="ml-4 hidden gap-4 text-sm font-medium text-slate-600 sm:flex">
            <Link href="/admin" className="hover:text-sl-blue">
              Home
            </Link>
            <Link href="/admin/cohorts" className="hover:text-sl-blue">
              Cohorts
            </Link>
            <Link href="/admin/people" className="hover:text-sl-blue">
              People
            </Link>
            <Link href="/admin/results" className="hover:text-sl-blue">
              Results
            </Link>
          </nav>
        ) : null}
        {email ? (
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-600">
            <span className="hidden sm:inline">{email}</span>
            <form action={logout}>
              <input type="hidden" name="cohortSlug" value="" />
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-50">Sign out</button>
            </form>
          </div>
        ) : null}
      </div>
    </header>
  );
}
