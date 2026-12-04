import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AssessmentResult } from "@/lib/assessment";
import { ADAPTIVE, comfortPoints } from "@/lib/scoring";

/**
 * Test-mode insights for one completed assessment: how they answered,
 * how the placement was reached, and a first-pass content suggestion.
 * Content suggestions are simple rules for now; once many learners have
 * taken the assessment they can be driven by cohort-wide data instead.
 */

/** What a class would cover for each skill (by skill code, without the subject prefix). */
const SKILL_CONTENT: Record<string, string> = {
  "basics.cells": "Tour of the grid: cells, ranges, selecting and entering data",
  "basics.navigate": "Getting around: sheet tabs, Freeze Panes, Go To and handy shortcuts",
  "basics.save": "Saving and sharing: .xlsx vs .csv, OneDrive/SharePoint, version history",
  "format.text": "Making a clean report: fonts, fills, borders, Wrap Text, Format Painter",
  "format.numbers": "Number formats: currency, %, dates, and fixing ######",
  "formulas.basic": "First formulas: SUM, AVERAGE, COUNT, MIN/MAX and AutoSum",
  "data.sort_filter": "Sorting and filtering a list safely (without scrambling rows)",
  "format.conditional": "Conditional formatting to flag big gifts, gaps and deadlines",
  "formulas.references": "Copying formulas: relative vs $absolute references (F4)",
  "formulas.logic": "IF, AND and OR for status columns (Met / Not met)",
  "formulas.conditional_agg": "SUMIFS and COUNTIFS for program and grant totals",
  "data.tables": "Excel Tables that grow with your data; structured references",
  "charts.basic": "Choosing and formatting charts for board reports",
  "formulas.lookup": "XLOOKUP/VLOOKUP to match records across lists; IFNA for missing ones",
  "data.pivot": "PivotTables: totals by program, by month/year; refresh and value settings",
  "data.clean": "Cleaning imported data: TRIM, Text to Columns, Remove Duplicates, text dates",
};

/** Practice-file ideas keyed by the "What do you use Excel for?" answers. */
const PRACTICE_FILES: Record<string, string> = {
  "Budgets and finance": "Program budget vs. actuals",
  "Donor, member or contact lists": "Donor list to sort, clean and look up",
  "Grant reporting": "Grant spending by category (SUMIFS → PivotTable)",
  "Program or client data": "Client visit log summarized by month",
  "Volunteer tracking": "Volunteer hours by person and month",
  "Schedules and calendars": "Shift schedule with dates and conditional formatting",
  Inventory: "Pantry/supply inventory with reorder flags",
  "Reports or charts for leadership": "One-page summary with charts for the board",
};

const LEVEL_FOCUS: Record<number, string> = {
  1: "Confidence with the basics: entering, formatting, simple formulas, sorting and filtering.",
  2: "Working smarter: references, IF logic, SUMIFS/COUNTIFS, Tables, charts and conditional formatting.",
  3: "Analysis: lookups, PivotTables and cleaning imported data.",
};

export type InsightAnswer = {
  n: number;
  levelName: string;
  skillName: string;
  prompt: string;
  chosen: string;
  correctAnswer: string;
  result: "right" | "wrong" | "not_sure";
  points: number; // 1 right, 0 otherwise
  levelTally: string; // running score in this level, e.g. "2 of 3"
};

export async function buildTestInsights(attemptId: string, result: AssessmentResult) {
  const db = getDb();
  const adaptive = result.adaptive;

  const resp = await db.select().from(schema.responses).where(eq(schema.responses.attemptId, attemptId));
  const qIds = resp.map((r) => r.questionId);
  const qs = qIds.length ? await db.select().from(schema.questions).where(inArray(schema.questions.id, qIds)) : [];
  const opts = qIds.length
    ? await db
        .select()
        .from(schema.questionOptions)
        .where(inArray(schema.questionOptions.questionId, qIds))
        .orderBy(asc(schema.questionOptions.sort))
    : [];
  const qById = new Map(qs.map((q) => [q.id, q]));
  const respByQ = new Map(resp.map((r) => [r.questionId, r]));
  const optById = new Map(opts.map((o) => [o.id, o]));
  const levelName = (rank: number) => result.levels[String(rank)]?.name ?? ["", "Beginner", "Intermediate", "Advanced"][rank] ?? `Level ${rank}`;
  const skillInfo = new Map(Object.entries(result.skills).map(([id, s]) => [id, s]));

  // Scenario answers in the order they were asked (v2), else all knowledge answers (v1).
  const order = adaptive?.asked.map((a) => a.questionId) ?? resp.filter((r) => qById.get(r.questionId)?.kind === "multiple_choice" && qById.get(r.questionId)?.use !== "profile").map((r) => r.questionId);
  const tally = new Map<string, { right: number; asked: number }>();
  const answers: InsightAnswer[] = order.map((qid, i) => {
    const q = qById.get(qid);
    const r = respByQ.get(qid);
    const skill = q?.skillId ? skillInfo.get(q.skillId) : undefined;
    const correct = opts.find((o) => o.questionId === qid && o.isCorrect);
    const lvl = skill ? levelName(skill.levelRank) : "—";
    const t = tally.get(lvl) ?? { right: 0, asked: 0 };
    t.asked += 1;
    if (r?.isCorrect) t.right += 1;
    tally.set(lvl, t);
    return {
      n: i + 1,
      levelName: skill ? levelName(skill.levelRank) : "—",
      skillName: skill?.name ?? "—",
      prompt: q?.prompt ?? "(question removed)",
      chosen: r?.optionId ? (optById.get(r.optionId)?.label ?? "?") : "I'm not sure",
      correctAnswer: correct?.label ?? "—",
      result: r?.isCorrect ? "right" : r?.optionId ? "wrong" : "not_sure",
      points: r?.isCorrect ? 1 : 0,
      levelTally: `${t.right} of ${t.asked}`,
    };
  });

  // Per-level summary.
  const levels = Object.entries(result.levels)
    .map(([rank, l]) => {
      const asked = adaptive?.asked.filter((a) => a.rank === Number(rank)) ?? [];
      return {
        rank: Number(rank),
        name: l.name,
        asked: asked.length,
        right: asked.filter((a) => a.correct).length,
        passed: l.passed,
      };
    })
    .sort((a, b) => a.rank - b.rank);

  // Comfort ratings.
  const comfort = resp
    .map((r) => ({ r, q: qById.get(r.questionId) }))
    .filter(({ q, r }) => q?.use === "comfort" && r.ratingValue)
    .sort((a, b) => (a.q!.sort ?? 0) - (b.q!.sort ?? 0))
    .map(({ q, r }) => ({
      prompt: q!.prompt,
      points: comfortPoints(r.ratingValue!), // 0–4
      levelName: q?.skillId && skillInfo.get(q.skillId) ? levelName(skillInfo.get(q.skillId)!.levelRank) : "—",
    }));
  const comfortSum = comfort.reduce((n, c) => n + c.points, 0);
  const comfortMax = comfort.length * 4;
  // Thresholds scaled to the number of comfort areas (written for 6 areas / 24 points).
  const scale = comfort.length / ADAPTIVE.comfortItemsForThresholds || 1;
  const lowBelow = Math.round(ADAPTIVE.startLowBelow * scale);
  const highFrom = Math.round(ADAPTIVE.startHighFrom * scale);
  const comfortBands = [
    { range: `0–${lowBelow - 1}`, start: "Beginner", applies: comfortSum < lowBelow },
    { range: `${lowBelow}–${highFrom - 1}`, start: "Intermediate", applies: comfortSum >= lowBelow && comfortSum < highFrom },
    { range: `${highFrom}–${comfortMax}`, start: "Advanced", applies: comfortSum >= highFrom },
  ];

  // Getting-started answers.
  const profile = resp
    .map((r) => ({ r, q: qById.get(r.questionId) }))
    .filter(({ q }) => q?.use === "profile")
    .sort((a, b) => (a.q!.sort ?? 0) - (b.q!.sort ?? 0))
    .map(({ q, r }) => ({
      prompt: q!.prompt,
      answer:
        r.textValue ??
        (r.optionId ? optById.get(r.optionId)?.label : undefined) ??
        (r.optionIds?.length ? r.optionIds.map((id) => optById.get(id)?.label).filter(Boolean).join(", ") : "—"),
      labels: r.optionIds?.map((id) => optById.get(id)?.label ?? "") ?? (r.optionId ? [optById.get(r.optionId)?.label ?? ""] : []),
    }));

  // ---- Content suggestion (simple rules) ----
  const placed = result.suggestedLevelRank ?? 1;
  const skills = Object.values(result.skills).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const short = (code: string) => code.split(".").slice(1).join(".");
  const missed = (s: (typeof skills)[number]) => s.total > 0 && s.correct < s.total;
  const levelSkills = skills.filter((s) => s.levelRank === placed);
  // Missed skills first, then not-yet-tested, then ones they got right (lighter touch).
  const prioritized = [
    ...levelSkills.filter(missed),
    ...levelSkills.filter((s) => s.total === 0),
    ...levelSkills.filter((s) => s.total > 0 && !missed(s)),
  ];
  const sessions: { title: string; items: { skill: string; content: string; why: string }[] }[] = [
    { title: "Class 1", items: [] },
    { title: "Class 2", items: [] },
    { title: "Class 3", items: [] },
  ];
  prioritized.forEach((s, i) => {
    sessions[i % 3].items.push({
      skill: s.name,
      content: SKILL_CONTENT[short(s.code)] ?? s.name,
      why: missed(s) ? "missed in assessment" : s.total === 0 ? "not tested yet" : "answered right — quick refresher",
    });
  });
  const review = skills
    .filter((s) => s.levelRank < placed && missed(s))
    .map((s) => ({ skill: s.name, content: SKILL_CONTENT[short(s.code)] ?? s.name }));

  const uses = profile.find((p) => p.prompt.startsWith("What do you"))?.labels ?? [];
  const practiceFiles = uses.map((u) => PRACTICE_FILES[u]).filter(Boolean);
  const platform = profile.find((p) => p.prompt.includes("Mac or a PC"))?.answer ?? "";
  const usedBefore = profile.find((p) => p.prompt.startsWith("Have you used"))?.answer ?? "";
  const notes: string[] = [];
  if (/mac|both/i.test(platform)) notes.push("Show Mac shortcuts (Cmd) alongside Windows (Ctrl).");
  if (/browser/i.test(platform)) notes.push("Uses Excel on the web — some features (e.g. parts of PivotTables, Power Query) differ or are missing.");
  if (/never/i.test(usedBefore)) notes.push("Never used Excel — start with a guided tour and consider pairing with a buddy.");

  const totalRight = answers.reduce((n, a) => n + a.points, 0);

  return {
    comfortTotal: comfort.length ? comfortSum : null,
    comfortMax,
    comfortBands,
    totalRight,
    startLevelName: adaptive ? levelName(adaptive.startRank) : null,
    placedName: levelName(placed),
    placedFocus: LEVEL_FOCUS[placed] ?? "",
    levels,
    answers,
    comfort,
    profile,
    sessions,
    review,
    practiceFiles,
    notes,
  };
}
