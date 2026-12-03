import { Suspense } from "react";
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

  const planned = [
    "Organizations: create, branding (logo, colors)",
    "Cohorts: subject, public link, job functions, status",
    "Skill maps & question bank (any subject: Excel, Claude, ...)",
    "Placement: suggested levels, groups, manual moves",
    "Sessions: schedule, skills covered, QR codes, attendance",
    "Reports: pre/post progress, attendance, satisfaction, grant export",
  ];
  return (
    <>
      <AdminHeader email={ctx.user.email} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-bold text-sl-navy">Welcome, {ctx.user.firstName}</h1>
        <p className="mt-3 text-slate-600">The admin tools below are coming next.</p>
        <ul className="mt-8 space-y-2">
          {planned.map((p) => (
            <li key={p} className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-slate-700">
              {p}
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
