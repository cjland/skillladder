import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadAdminContext } from "@/lib/admin";
import { reportError } from "@/lib/errors";
import { safeColor } from "@/lib/cohorts";
import { ErrorPanel } from "@/components/error-panel";
import { MiniSheetView } from "@/components/mini-sheet";
import type { MiniSheet } from "@/lib/assessment";
import { AdminHeader } from "../admin-header";

export default function QuestionsPage(props: PageProps<"/admin/questions">) {
  return (
    <div className="flex flex-1 flex-col bg-slate-50" style={{ "--brand": "#0267ba" } as React.CSSProperties}>
      <Suspense fallback={<AdminHeader />}>
        <Questions {...props} />
      </Suspense>
    </div>
  );
}

const PARTS = [
  { key: "profile", label: "Getting started", uses: ["profile"] },
  { key: "comfort", label: "Comfort", uses: ["comfort"] },
  { key: "scenario", label: "Scenario", uses: ["both", "assessment"] },
  { key: "post_class", label: "After class", uses: ["post_class"] },
] as const;
const partOf = (use: string) => PARTS.find((p) => (p.uses as readonly string[]).includes(use)) ?? PARTS[2];

async function load(opts: { subjectId?: string; part?: string; level?: string; retired: boolean }) {
  const db = getDb();
  const subjects = await db.select().from(schema.subjects).orderBy(asc(schema.subjects.name));
  const subject = subjects.find((s) => s.id === opts.subjectId) ?? subjects[0];
  if (!subject) return { subjects, subject: null } as const;

  const cohorts = await db
    .select({ id: schema.cohorts.id, name: schema.cohorts.name, slug: schema.cohorts.slug, status: schema.cohorts.status, orgName: schema.organizations.name, color: schema.organizations.primaryColor })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .where(eq(schema.cohorts.subjectId, subject.id))
    .orderBy(asc(schema.organizations.name), asc(schema.cohorts.name));
  const levels = await db.select().from(schema.levels).where(eq(schema.levels.subjectId, subject.id)).orderBy(asc(schema.levels.rank));
  const skills = await db
    .select({ id: schema.skills.id, name: schema.skills.name, levelId: schema.skills.levelId, topic: schema.topics.name })
    .from(schema.skills)
    .innerJoin(schema.topics, eq(schema.skills.topicId, schema.topics.id))
    .where(eq(schema.skills.subjectId, subject.id));
  const skillById = new Map(skills.map((s) => [s.id, s]));
  const levelById = new Map(levels.map((l) => [l.id, l]));

  const part = PARTS.find((p) => p.key === opts.part);
  // All questions for the subject (counts for the filter buttons come from this full list).
  const allQs = await db
    .select()
    .from(schema.questions)
    .where(and(eq(schema.questions.subjectId, subject.id), opts.retired ? undefined : eq(schema.questions.active, true)))
    .orderBy(asc(schema.questions.sort));
  const qs = part ? allQs.filter((q) => (part.uses as readonly string[]).includes(q.use)) : allQs;
  const ids = qs.map((q) => q.id);
  const options = ids.length
    ? await db.select().from(schema.questionOptions).where(inArray(schema.questionOptions.questionId, ids)).orderBy(asc(schema.questionOptions.sort))
    : [];
  // How each question has been answered (all cohorts using this subject).
  const stats = ids.length
    ? await db
        .select({
          questionId: schema.responses.questionId,
          n: count(),
          right: sql<number>`count(*) filter (where ${schema.responses.isCorrect})`.mapWith(Number),
          avgRating: sql<number | null>`avg(${schema.responses.ratingValue})`.mapWith((v) => (v === null ? null : Number(v))),
        })
        .from(schema.responses)
        .where(inArray(schema.responses.questionId, ids))
        .groupBy(schema.responses.questionId)
    : [];
  const statBy = new Map(stats.map((s) => [s.questionId, s]));

  const rows = qs
    .map((q) => {
      const sk = q.skillId ? skillById.get(q.skillId) : undefined;
      const lv = sk ? levelById.get(sk.levelId) : undefined;
      return {
        ...q,
        part: partOf(q.use),
        skillName: sk?.name ?? null,
        topic: sk?.topic ?? null,
        levelName: lv?.name ?? null,
        levelRank: lv?.rank ?? 0,
        options: options.filter((o) => o.questionId === q.id),
        stat: statBy.get(q.id),
      };
    })
    .filter((r) => !opts.level || String(r.levelRank) === opts.level);

  const totals = {
    all: allQs.length,
    byPart: PARTS.map((p) => ({ ...p, n: allQs.filter((q) => (p.uses as readonly string[]).includes(q.use)).length })),
    byLevel: levels.map((l) => ({ ...l, n: rows.filter((r) => r.part.key === "scenario" && r.levelRank === l.rank).length })),
  };
  return { subjects, subject, cohorts, levels, rows, totals } as const;
}

async function Questions({ searchParams }: PageProps<"/admin/questions">) {
  const sp = await searchParams;
  const ctx = await loadAdminContext("admin-questions");
  if (ctx.kind === "signed_out") redirect("/admin/login");
  if (ctx.kind === "forbidden") redirect("/admin");
  if (ctx.kind === "error") return <Shell><ErrorPanel info={ctx.info} /></Shell>;

  const filters = {
    subjectId: typeof sp.subject === "string" ? sp.subject : undefined,
    part: typeof sp.part === "string" ? sp.part : undefined,
    level: typeof sp.level === "string" ? sp.level : undefined,
    retired: sp.retired === "1",
  };
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load(filters);
  } catch (err) {
    return <Shell email={ctx.user.email}><ErrorPanel info={reportError("admin-questions", err)} title="We couldn't load questions" /></Shell>;
  }
  if (!data.subject) {
    return <Shell email={ctx.user.email}><p className="text-slate-600">No subjects yet.</p></Shell>;
  }
  const { subject, cohorts, levels, rows, totals } = data;

  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { subject: subject.id, part: filters.part, level: filters.level, retired: filters.retired ? "1" : undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/admin/questions?${p.toString()}`;
  };

  return (
    <Shell email={ctx.user.email}>
      <h1 className="text-3xl font-bold text-sl-navy">Questions</h1>
      <p className="mt-2 text-slate-600">
        Every question in the Skills Assessment. Questions belong to a <strong>subject</strong>; every cohort on that
        subject uses the same questions. To add or change questions, edit{" "}
        <code className="rounded bg-slate-100 px-1 text-sm">setup/question-bank/{subject.slug}.json</code> and run the
        generated <code className="rounded bg-slate-100 px-1 text-sm">question-bank.sql</code>.
      </p>

      {data.subjects.length > 1 ? (
        <Pills>
          {data.subjects.map((s) => (
            <Pill key={s.id} href={`/admin/questions?subject=${s.id}`} active={s.id === subject.id} label={s.name} />
          ))}
        </Pills>
      ) : null}

      {/* Which cohorts use these questions */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">
          {subject.name}: used by {cohorts.length} cohort{cohorts.length === 1 ? "" : "s"}
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {cohorts.length ? (
            cohorts.map((c) => (
              <Link
                key={c.id}
                href={`/admin/results?cohort=${c.id}`}
                className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1 text-sm hover:border-sl-blue"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: safeColor(c.color, "#0267ba") }} />
                <span className="font-medium text-slate-800">{c.name}</span>
                <span className="text-xs text-slate-500">
                  {c.orgName} · {c.status}
                </span>
              </Link>
            ))
          ) : (
            <span className="text-sm text-slate-500">No cohorts use this subject yet.</span>
          )}
        </div>
      </section>

      {/* Filters */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <Pills>
          <Pill href={link({ part: undefined, level: undefined })} active={!filters.part} label={`All (${totals.all})`} />
          {totals.byPart
            .filter((p) => p.n > 0 || p.key === "post_class")
            .map((p) => (
              <Pill key={p.key} href={link({ part: p.key, level: undefined })} active={filters.part === p.key} label={`${p.label} (${p.n})`} />
            ))}
        </Pills>
        {!filters.part || filters.part === "scenario" ? (
          <Pills>
            <Pill href={link({ level: undefined })} active={!filters.level} label="Any level" />
            {levels.map((l) => (
              <Pill key={l.id} href={link({ level: String(l.rank) })} active={filters.level === String(l.rank)} label={l.name} />
            ))}
          </Pills>
        ) : null}
        <Link href={link({ retired: filters.retired ? undefined : "1" })} className="text-sl-blue underline">
          {filters.retired ? "Hide retired questions" : "Show retired questions"}
        </Link>
      </div>

      {/* Questions */}
      <ol className="mt-4 space-y-3">
        {rows.map((q, i) => {
          const s = q.stat;
          const isScenario = q.part.key === "scenario";
          return (
            <li key={q.id} className={"rounded-xl border bg-white p-4 shadow-sm " + (q.active ? "border-slate-200" : "border-dashed border-slate-300 opacity-70")}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono text-slate-400">#{i + 1}</span>
                <Tag className="bg-slate-100 text-slate-700">{q.part.label}</Tag>
                {q.levelName && q.part.key !== "profile" ? <Tag className="bg-sl-blue/10 text-sl-blue">{q.levelName}</Tag> : null}
                {q.skillName ? (
                  <span className="text-slate-500">
                    {q.topic} · <span className="font-medium text-slate-700">{q.skillName}</span>
                  </span>
                ) : null}
                {!q.active ? <Tag className="bg-slate-200 text-slate-600">Retired</Tag> : null}
                <span className="ml-auto text-slate-500">
                  {s ? (
                    isScenario ? (
                      <>
                        Answered {s.n}× ·{" "}
                        <span className={s.right / s.n < 0.5 ? "font-semibold text-red-700" : "font-semibold text-green-700"}>
                          {Math.round((s.right / s.n) * 100)}% right
                        </span>
                      </>
                    ) : q.kind === "self_rating" && s.avgRating !== null ? (
                      <>
                        Answered {s.n}× · average {(s.avgRating - 1).toFixed(1)} / 4
                      </>
                    ) : (
                      <>Answered {s.n}×</>
                    )
                  ) : (
                    "Not answered yet"
                  )}
                </span>
              </div>

              <div className="mt-2 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <p className="font-medium text-slate-900">{q.prompt}</p>
                  {q.data ? <MiniSheetView sheet={q.data as MiniSheet} /> : null}
                  {q.explanation ? <p className="mt-2 text-sm text-slate-600">💡 {q.explanation}</p> : null}
                </div>
                <div>
                  {q.kind === "self_rating" ? (
                    <p className="text-sm text-slate-600">Rated 0 (Never done it) to 4 (Could teach it)</p>
                  ) : q.kind === "free_text" ? (
                    <p className="text-sm text-slate-600">Free text answer</p>
                  ) : (
                    <ul className="space-y-1 text-sm">
                      {q.options.map((o) => (
                        <li
                          key={o.id}
                          className={
                            "rounded-md px-2 py-1 " +
                            (o.isCorrect ? "bg-green-50 font-medium text-green-900 ring-1 ring-green-200" : "text-slate-700")
                          }
                        >
                          {o.isCorrect ? "✓ " : "• "}
                          <span className={o.label.startsWith("=") ? "font-mono text-xs" : undefined}>{o.label}</span>
                        </li>
                      ))}
                      {isScenario ? <li className="px-2 py-1 italic text-slate-500">• I&apos;m not sure (added automatically)</li> : null}
                      {q.kind === "multi_select" ? <li className="px-2 text-xs text-slate-500">People can pick several.</li> : null}
                    </ul>
                  )}
                </div>
              </div>
            </li>
          );
        })}
        {rows.length === 0 ? <p className="text-slate-600">No questions match these filters.</p> : null}
      </ol>
    </Shell>
  );
}

function Pills({ children }: { children: React.ReactNode }) {
  return <nav className="mt-2 flex flex-wrap gap-2 text-sm">{children}</nav>;
}
function Pill({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={"rounded-full border px-3 py-1 transition-colors " + (active ? "border-sl-blue bg-sl-blue text-white" : "border-slate-300 bg-white text-slate-700 hover:border-sl-blue hover:bg-sl-blue/10 hover:text-sl-blue")}
    >
      {label}
    </Link>
  );
}
function Tag({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={"rounded px-1.5 py-0.5 font-semibold " + className}>{children}</span>;
}
function Shell({ email, children }: { email?: string; children: React.ReactNode }) {
  return (
    <>
      <AdminHeader email={email} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>
    </>
  );
}
