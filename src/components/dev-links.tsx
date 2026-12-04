import { Suspense } from "react";
import { connection } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { isErrorMode, reportError } from "@/lib/errors";

/**
 * Developer shortcuts, shown only when ERROR_MODE is on.
 * Add new routes to STATIC_LINKS as they're built.
 */
const STATIC_LINKS: { href: string; label: string; note: string }[] = [
  { href: "/api/health", label: "/api/health", note: "Database, env vars, missing tables, row counts (JSON)" },
  { href: "/admin", label: "/admin", note: "Admin console" },
  { href: "/c/demo", label: "/c/demo", note: "Seeded demo cohort registration page" },
  { href: "/c/demo/login", label: "/c/demo/login", note: "Demo cohort sign-in" },
  { href: "/c/demo/me", label: "/c/demo/me", note: "Learner home (requires sign-in)" },
  { href: "/c/demo/assess", label: "/c/demo/assess", note: "Skills Assessment (requires sign-in)" },
  { href: "/c/demo/assess/results", label: "/c/demo/assess/results", note: "Skills Assessment results (has a Retake button in ERROR_MODE)" },
  { href: "/admin/login", label: "/admin/login", note: "Admin sign-in (super_admin only, emailed code)" },
  { href: "/admin/cohorts", label: "/admin/cohorts", note: "Cohorts: create, status" },
  { href: "/admin/people", label: "/admin/people", note: "People: invite, Super Admins, roles" },
  { href: "/admin/questions", label: "/admin/questions", note: "Every question and which cohorts use it" },
  { href: "/admin/results", label: "/admin/results", note: "Dashboard, scores, CSV, sample records" },
  { href: "/admin/admins", label: "/admin/admins", note: "Super Admins + email delivery test" },
  { href: "/c/this-cohort-does-not-exist", label: "/c/(unknown)", note: "Test the 'program not found' page" },
];

async function loadCohorts() {
  return getDb()
    .select({
      slug: schema.cohorts.slug,
      name: schema.cohorts.name,
      status: schema.cohorts.status,
      org: schema.organizations.name,
    })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .orderBy(asc(schema.organizations.name), asc(schema.cohorts.name));
}

async function CohortLinks() {
  let rows: Awaited<ReturnType<typeof loadCohorts>>;
  try {
    rows = await loadCohorts();
  } catch (err) {
    const info = reportError("dev-links-cohorts", err);
    return (
      <p className="text-sm text-red-700">
        Couldn&apos;t load cohorts ({info.code}): {info.debug?.hint ?? info.debug?.message}{" "}
        <span className="font-mono">[{info.id}]</span>
      </p>
    );
  }

  if (!rows.length) {
    return <p className="text-sm text-slate-600">No cohorts yet. Run setup/02-seed.sql to add the demo cohort.</p>;
  }
  return (
    <ul className="space-y-1">
      {rows.map((c) => (
        <li key={c.slug} className="text-sm">
          <a href={`/c/${c.slug}`} target="_blank" rel="noopener noreferrer" className="font-mono text-sl-blue underline">
            /c/{c.slug}
          </a>{" "}
          <span className="text-slate-600">
            — {c.org}: {c.name}
          </span>{" "}
          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700">{c.status}</span>
        </li>
      ))}
    </ul>
  );
}

async function Panel() {
  await connection(); // read ERROR_MODE at request time
  if (!isErrorMode()) return null;

  return (
    <section
      id="dev"
      className="mt-8 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-6 text-left"
    >
      <h2 className="text-sm font-bold uppercase tracking-wide text-amber-800">
        Developer links (ERROR_MODE on)
      </h2>
      <ul className="mt-3 space-y-1">
        {STATIC_LINKS.map((l) => (
          <li key={l.href} className="text-sm">
            {/* Plain <a> so links (incl. the API route) aren't prefetched. */}
            <a href={l.href} target="_blank" rel="noopener noreferrer" className="font-mono text-sl-blue underline">
              {l.label}
            </a>{" "}
            <span className="text-slate-600">— {l.note}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-5 text-sm font-semibold text-slate-800">Cohorts in the database</h3>
      <div className="mt-2">
        <Suspense fallback={<p className="text-sm text-slate-500">Loading cohorts…</p>}>
          <CohortLinks />
        </Suspense>
      </div>
    </section>
  );
}

export function DevLinks() {
  return (
    <Suspense fallback={null}>
      <Panel />
    </Suspense>
  );
}
