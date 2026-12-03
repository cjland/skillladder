import Image from "next/image";

/**
 * Admin console placeholder.
 * Deliberately shows no data until sign-in and role checks exist —
 * this route must be protected before it lists any organizations or learners.
 */
export default function AdminHome() {
  const planned = [
    "Organizations: create, branding (logo, colors)",
    "Cohorts: subject, public link, job functions, status",
    "Skill maps & question bank (any subject: Excel, Claude, ...)",
    "Placement: suggested levels, groups, manual moves",
    "Sessions: schedule, skills covered, QR codes, attendance",
    "Reports: pre/post progress, attendance, satisfaction, grant export",
  ];
  return (
    <div className="flex flex-1 flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-3">
          <Image src="/logo-mark.png" alt="" width={48} height={26} />
          <span className="text-lg font-bold">
            <span className="text-sl-navy">Skill</span>
            <span className="text-sl-blue">Ladder</span>
          </span>
          <span className="ml-2 rounded bg-sl-navy px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
            Admin
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-bold text-sl-navy">Admin console</h1>
        <p className="mt-3 text-slate-600">
          Coming next. Sign-in and admin roles will be added before this page shows any data.
        </p>
        <ul className="mt-8 space-y-2">
          {planned.map((p) => (
            <li key={p} className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-slate-700">
              {p}
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
