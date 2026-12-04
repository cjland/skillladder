import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadAdminContext } from "@/lib/admin";
import { reportError } from "@/lib/errors";
import { emailConfigStatus } from "@/lib/email";
import { ErrorPanel } from "@/components/error-panel";
import { AdminHeader } from "../admin-header";
import { AdminFlash } from "../admin-flash";
import { TestEmailForm } from "../test-email-form";
import { setAdmin } from "../manage-actions";
import { AddAdminForm } from "./add-admin-form";

export default function AdminsPage(props: PageProps<"/admin/admins">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <Admins {...props} />
      </Suspense>
    </div>
  );
}

const fmt = (d: Date | null) =>
  d ? d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" }) : "Never";

async function Admins({ searchParams }: PageProps<"/admin/admins">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-admins");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "forbidden") redirect("/admin");
  if (ctx.kind === "error") return <Shell><ErrorPanel info={ctx.info} /></Shell>;

  let admins: (typeof schema.users.$inferSelect)[];
  try {
    admins = await getDb()
      .select()
      .from(schema.users)
      .where(eq(schema.users.platformRole, "super_admin"))
      .orderBy(asc(schema.users.lastName), asc(schema.users.firstName));
  } catch (err) {
    return <Shell email={ctx.user.email}><ErrorPanel info={reportError("admin-admins", err)} /></Shell>;
  }
  const cfg = emailConfigStatus();
  const onlyOne = admins.length <= 1;

  return (
    <Shell email={ctx.user.email}>
      <AdminFlash sp={sp} />
      <h1 className="text-3xl font-bold text-sl-navy">Admin</h1>
      <p className="mt-2 text-slate-600">
        Super Admins manage the full system: cohorts, people, questions and results. Super Admins can&apos;t be deleted,
        and there must always be at least one.
      </p>

      <section className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Super Admin ({admins.length})</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Last signed in</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {admins.map((a) => {
              const isMe = a.id === ctx.user.id;
              return (
                <tr key={a.id}>
                  <td className="px-4 py-2">
                    <Link href={`/admin/people/${a.id}`} className="font-medium text-sl-blue hover:underline">
                      {a.firstName} {a.lastName}
                    </Link>
                    {isMe ? <span className="ml-2 text-xs text-slate-500">(you)</span> : null}
                  </td>
                  <td className="px-4 py-2 text-slate-700">{a.email}</td>
                  <td className="px-4 py-2 text-slate-700">{fmt(a.lastLoginAt)}</td>
                  <td className="px-4 py-2 text-right">
                    {isMe || onlyOne ? (
                      <span className="text-xs text-slate-400">{isMe ? "Can't remove yourself" : "Last Super Admin"}</span>
                    ) : (
                      <form action={setAdmin}>
                        <input type="hidden" name="userId" value={a.id} />
                        <input type="hidden" name="makeAdmin" value="false" />
                        <input type="hidden" name="returnTo" value="/admin/admins" />
                        <button className="rounded-md border border-red-300 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50">
                          Remove Super Admin
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Add a Super Admin</h2>
        <p className="mb-4 text-sm text-slate-600">
          If they already have an account (for example as a learner), it&apos;s upgraded; otherwise one is created.
        </p>
        <AddAdminForm />
      </section>

      <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-slate-900">Email delivery</h2>
        <p className="mt-1 text-sm text-slate-600">
          Provider: {cfg.provider === "none" ? "not configured" : cfg.provider.toUpperCase()} · From: {cfg.EMAIL_FROM} · Region:{" "}
          {cfg.SES_REGION}
        </p>
        <div className="mt-4">
          <TestEmailForm defaultTo={ctx.user.email} />
        </div>
      </section>
    </Shell>
  );
}

function Shell({ email, children }: { email?: string; children: React.ReactNode }) {
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">{children}</main>
    </>
  );
}
