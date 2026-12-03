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
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <h1 className="text-3xl font-bold text-slate-900">SkillLadder Admin</h1>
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
  );
}
