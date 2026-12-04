import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { loadCohortResults } from "@/lib/results";
import { reportError } from "@/lib/errors";

/** GET /admin/results/export?cohort=…[&samples=hide] → CSV of every learner and score. Super Admins only. */
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.platformRole !== "super_admin") {
      return NextResponse.json({ error: "Super Admins only" }, { status: 403 });
    }
    const cohortId = req.nextUrl.searchParams.get("cohort") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(cohortId)) return NextResponse.json({ error: "Missing cohort" }, { status: 400 });
    const data = await loadCohortResults(cohortId, { includeSamples: req.nextUrl.searchParams.get("samples") !== "hide" });
    if (!data) return NextResponse.json({ error: "Cohort not found" }, { status: 404 });

    const skillList = Object.values(data.learners.find((l) => Object.keys(l.skillScores).length)?.skillScores ?? {}).sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0),
    );
    const skillIds = Object.entries(data.learners.find((l) => Object.keys(l.skillScores).length)?.skillScores ?? {})
      .sort(([, a], [, b]) => (a.order ?? 0) - (b.order ?? 0))
      .map(([id]) => id);

    const header = [
      "First name", "Last name", "Email", "Sample", "Job function", "Title", "Status",
      "Comfort total", "Comfort max", "Started at level", "Questions answered", "Right",
      ...data.levels.flatMap((l) => [`${l.name} right`, `${l.name} asked`, `${l.name} result`]),
      "Placement", "Completed",
      ...data.comfortQs.map((q) => `Comfort: ${q.prompt}`),
      ...data.profileQs.map((q) => q.prompt),
      ...skillList.map((s) => `Skill: ${s.name} (right/asked)`),
    ];
    const rows = data.learners.map((l) => [
      l.firstName, l.lastName, l.email, l.isSample ? "yes" : "", l.jobFunction, l.title ?? "", l.status,
      l.comfortTotal ?? "", l.comfortMax, l.startLevel ?? "", l.questions, l.right,
      ...data.levels.flatMap((lv) => {
        const r = l.perLevel[lv.rank];
        return r ? [r.right, r.asked, r.outcome === "pass" ? "passed" : r.outcome === "fail" ? "not passed" : "in progress"] : ["", "", ""];
      }),
      l.placement ?? "", l.completedAt ? l.completedAt.toISOString() : "",
      ...data.comfortQs.map((q) => l.comfort[q.id] ?? ""),
      ...data.profileQs.map((q) => l.profile[q.id] ?? ""),
      ...skillIds.map((id) => {
        const s = l.skillScores[id];
        return s && s.total ? `${s.correct}/${s.total}` : "";
      }),
    ]);

    const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse("﻿" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="skillladder-${data.cohort.slug}-results-${date}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const info = reportError("results-export", err);
    return NextResponse.json({ error: "Export failed", errorId: info.id }, { status: 500 });
  }
}

/** CSV-escape; also neutralize spreadsheet formulas (values starting with = + - @). */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
