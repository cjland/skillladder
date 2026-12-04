import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadAdminContext } from "@/lib/admin";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "./admin-header";

/** Admin console. Only super admins get past the gate. */
export default function AdminHome() {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <AdminGate />
      </Suspense>
    </div>
  );
}

async function AdminGate() {
  const ctx = await loadAdminContext("admin-home");
  if (ctx.kind === "signed_out") redirect("/admin/login");

  if (ctx.kind === "error") {
    return (
      <>
        <AdminHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
          <ErrorPanel info={ctx.info} title="We couldn't check your access" />
        </main>
      </>
    );
  }
  if (ctx.kind === "forbidden") {
    return (
      <>
        <AdminHeader email={ctx.user.email} />
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
          <h1 className="text-2xl font-bold text-sl-navy">No admin access</h1>
          <p className="mt-3 text-slate-600">
            You&apos;re signed in as {ctx.user.email}, but this account isn&apos;t an administrator.
          </p>
        </main>
      </>
    );
  }

  return (
    <>
      <AdminHeader email={ctx.user.email} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-bold text-sl-navy">Welcome, {ctx.user.firstName}</h1>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <HomeCard href="/admin/cohorts" title="Cohorts" text="Create cohorts and organizations, set their link and status." />
          <HomeCard href="/admin/people" title="People" text="Invite people, manage Super Admins, roles and assessments." />
          <HomeCard href="/admin/questions" title="Questions" text="Every assessment question, its level and skill, and which cohorts use it." />
          <HomeCard href="/admin/results" title="Results" text="Dashboard, every score, CSV export and sample records." />
          <HomeCard href="/admin/admins" title="Admin" text="Add or remove Super Admins; check email delivery." />
        </div>
      </main>
    </>
  );
}

function HomeCard({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <Link href={href} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-sl-blue">
      <span className="block text-lg font-semibold text-slate-900">
        {title} <span className="text-sl-blue">→</span>
      </span>
      <span className="mt-1 block text-sm text-slate-600">{text}</span>
    </Link>
  );
}
