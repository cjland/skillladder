import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadAdminContext } from "@/lib/admin";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "./admin-header";
import { TestEmailForm } from "./test-email-form";
import { emailConfigStatus } from "@/lib/email";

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
    "Groups: form the classes from placements (level × job function), manual moves",
    "Sessions: schedule, skills covered, QR codes, attendance, post-class ratings",
    "Organization admin dashboard",
    "Question editor in the browser (any subject: Excel, Claude, ...)",
    "Grant report export: pre/post progress, attendance, satisfaction",
  ];
  return (
    <>
      <AdminHeader email={ctx.user.email} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-bold text-sl-navy">Welcome, {ctx.user.firstName}</h1>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <HomeCard href="/admin/cohorts" title="Cohorts" text="Create cohorts and organizations, set their link and status." />
          <HomeCard href="/admin/people" title="People" text="Invite people, manage Super Admins, roles and assessments." />
          <HomeCard href="/admin/questions" title="Questions" text="Every assessment question, its level and skill, and which cohorts use it." />
          <HomeCard href="/admin/results" title="Results" text="Dashboard, every score, CSV export and sample records." />
        </div>

        <EmailCard email={ctx.user.email} />

        <h2 className="mt-10 text-lg font-semibold text-sl-navy">Coming next</h2>
        <ul className="mt-3 space-y-2">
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

function EmailCard({ email }: { email: string }) {
  const cfg = emailConfigStatus();
  const rows: [string, string][] = [
    ["Provider", cfg.provider === "none" ? "Not configured" : cfg.provider.toUpperCase()],
    ["EMAIL_FROM", cfg.EMAIL_FROM],
    ["SES_REGION", cfg.SES_REGION],
    ["SES_ACCESS_KEY_ID", cfg.SES_ACCESS_KEY_ID],
    ["SES_SECRET_ACCESS_KEY", cfg.SES_SECRET_ACCESS_KEY],
  ];
  return (
    <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="font-semibold text-slate-900">Email delivery</h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-slate-500">{k}</dt>
            <dd className={v === "missing" || v === "Not configured" || v.startsWith("INVALID") ? "font-medium text-red-600" : "text-slate-900"}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5">
        <TestEmailForm defaultTo={email} />
      </div>
    </section>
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
