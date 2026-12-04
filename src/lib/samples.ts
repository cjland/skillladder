import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  advance,
  comfortQuestions,
  computeResult,
  initialAdaptiveState,
  loadBank,
  profileQuestions,
  type AdaptiveState,
  type Bank,
} from "@/lib/assessment";
import { AppError } from "@/lib/errors";

/**
 * Sample records: realistic fake learners for demos and dashboards.
 * Each sample has a hidden "skill" (0–3.3) that drives their comfort ratings
 * and the chance of answering each scenario question right, and they go
 * through the real adaptive engine, so placements follow the real rules.
 * All samples have users.is_sample = true and are removed in one step.
 */

const FIRST = ["Alex", "Maria", "Jordan", "Priya", "Sam", "Keisha", "Luis", "Mei", "Omar", "Grace", "Tyrell", "Hannah", "Diego", "Aisha", "Ben", "Rosa", "Kenji", "Fatima", "Noah", "Leah", "Carlos", "Nina", "Ethan", "Sofia", "Marcus", "Ivy", "Raj", "Chloe", "Andre", "Lucy"];
const LAST = ["Garcia", "Nguyen", "Smith", "Patel", "Johnson", "Kim", "Lopez", "Brown", "Chen", "Davis", "Martinez", "Wilson", "Ali", "Thompson", "Rivera", "Okafor", "Clark", "Singh", "Lewis", "Walker", "Hall", "Young", "Allen", "Wright", "Scott", "Torres", "Hill", "Green", "Adams", "Baker"];
const TITLES = ["Program Coordinator", "Development Associate", "Finance Manager", "Volunteer Coordinator", "Case Manager", "Office Manager", "Grants Specialist", "Executive Assistant", "Program Director", "Data Associate", "Outreach Lead", "Operations Assistant"];
const GOALS = [
  "Build a monthly donor report for our board",
  "Stop retyping the same totals every month",
  "Make charts for our annual report",
  "Track volunteer hours without errors",
  "Clean up our contact list",
  "Understand PivotTables",
  "Use formulas instead of a calculator",
  "Combine data from two spreadsheets",
  "",
  "",
];

function rand() {
  return randomBytes(4).readUInt32BE() / 0xffffffff;
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}
function pickWeighted<T>(items: [T, number][]): T {
  const total = items.reduce((n, [, w]) => n + w, 0);
  let r = rand() * total;
  for (const [item, w] of items) {
    if ((r -= w) <= 0) return item;
  }
  return items[items.length - 1][0];
}
function gauss() {
  return Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
}
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

type ProfileAnswer = { questionId: string; optionId?: string; optionIds?: string[]; textValue?: string };

function simulateProfile(bank: Bank, skill: number): ProfileAnswer[] {
  const out: ProfileAnswer[] = [];
  for (const q of profileQuestions(bank)) {
    const byLabel = (re: RegExp) => q.options.find((o) => re.test(o.label));
    const p = q.prompt.toLowerCase();
    if (q.kind === "free_text") {
      const g = pick(GOALS);
      if (g) out.push({ questionId: q.id, textValue: g });
    } else if (q.kind === "multi_select") {
      const n = 1 + Math.floor(rand() * 3);
      const ids = new Set<string>();
      const pool = q.options.filter((o) => o.label !== "Other");
      for (let i = 0; i < n && pool.length; i++) ids.add(pick(pool).id);
      out.push({ questionId: q.id, optionIds: [...ids] });
    } else if (p.includes("used excel before")) {
      const o = skill < 0.4 && rand() < 0.5 ? byLabel(/no/i) : byLabel(/yes/i);
      out.push({ questionId: q.id, optionId: (o ?? q.options[0]).id });
    } else if (p.includes("how often")) {
      const idx = clamp(Math.round(skill * 1.3 + gauss() * 0.7), 0, q.options.length - 1);
      out.push({ questionId: q.id, optionId: q.options[idx].id });
    } else if (p.includes("mac or a pc")) {
      const o = pickWeighted<RegExp>([[/windows/i, 70], [/^mac$/i, 14], [/both/i, 6], [/browser/i, 7], [/not sure/i, 3]]);
      out.push({ questionId: q.id, optionId: (byLabel(o) ?? q.options[0]).id });
    } else {
      out.push({ questionId: q.id, optionId: pick(q.options).id });
    }
  }
  return out;
}

/** Stored 1–5 rating for a comfort area at `levelRank`, given hidden skill. */
function simulateComfort(skill: number, levelRank: number) {
  const points = clamp(Math.round((skill - levelRank + 1.6) * 1.4 + gauss() * 0.6), 0, 4);
  return points + 1;
}

/**
 * Chance of answering a question at `levelRank` right. 50% when skill = rank + 0.3,
 * so the beginner band (0.2–1.3) mostly misses Beginner questions, the intermediate
 * band (1.3–2.4) passes Beginner but not Intermediate, and the advanced band passes Intermediate.
 */
function chanceRight(skill: number, levelRank: number) {
  return 1 / (1 + Math.exp(-3.5 * (skill - levelRank - 0.3)));
}

export async function generateSamples(cohortId: string, count: number) {
  if (count < 1 || count > 100) throw new AppError("BAD_COUNT", "Choose between 1 and 100 sample learners.");
  const db = getDb();
  const [cohort] = await db.select().from(schema.cohorts).where(eq(schema.cohorts.id, cohortId)).limit(1);
  if (!cohort) throw new AppError("COHORT_NOT_FOUND", "Cohort not found.");
  const bank = await loadBank(cohort.subjectId);
  if (!bank.questions.length) throw new AppError("NO_QUESTIONS", "This cohort's subject has no questions yet.");
  const jobFunctions = await db
    .select()
    .from(schema.jobFunctions)
    .where(eq(schema.jobFunctions.cohortId, cohortId))
    .orderBy(asc(schema.jobFunctions.sort));
  const comfortQs = comfortQuestions(bank);
  const rankOfSkill = (skillId: string | null) =>
    skillId ? (bank.rankByLevelId.get(bank.skillById.get(skillId)?.levelId ?? "") ?? 1) : 1;

  let created = 0;
  for (let i = 0; i < count; i++) {
    // Mix of abilities: ~40% beginner, ~40% intermediate, ~20% advanced.
    const band = pickWeighted<[number, number]>([[[0.2, 1.3], 40], [[1.3, 2.4], 40], [[2.4, 3.3], 20]]);
    const skill = band[0] + rand() * (band[1] - band[0]);
    // Most finished; some in progress or not started yet, like a real cohort.
    const stage = pickWeighted<"done" | "partial" | "invited">([["done", 80], ["partial", 10], ["invited", 10]]);

    const first = pick(FIRST);
    const last = pick(LAST);
    const tag = randomBytes(3).toString("hex");
    const daysAgo = rand() * 14;
    const when = new Date(Date.now() - daysAgo * 86_400_000);

    const [user] = await db
      .insert(schema.users)
      .values({
        email: `${first}.${last}.${tag}@sample.invalid`.toLowerCase(),
        firstName: first,
        lastName: last,
        isSample: true,
        lastLoginAt: stage === "invited" ? null : when,
      })
      .returning({ id: schema.users.id });
    const [enr] = await db
      .insert(schema.enrollments)
      .values({
        userId: user.id,
        cohortId,
        role: "learner",
        jobFunctionId: jobFunctions.length ? pickWeighted(jobFunctions.map((j, idx) => [j.id, idx === jobFunctions.length - 1 ? 1 : 4] as [string, number])) : null,
        title: pick(TITLES),
        consentAt: stage === "invited" ? null : when,
        invitedAt: when,
      })
      .returning({ id: schema.enrollments.id });
    created++;
    if (stage === "invited") continue;

    const [attempt] = await db
      .insert(schema.attempts)
      .values({ cohortId, enrollmentId: enr.id, kind: "pre", stage: "q", startedAt: when })
      .returning({ id: schema.attempts.id });

    // Getting started + comfort
    const profile = simulateProfile(bank, skill);
    const comfort = comfortQs.map((q) => ({ questionId: q.id, skillId: q.skillId, rating: simulateComfort(skill, rankOfSkill(q.skillId)) }));

    // Scenario questions through the real adaptive engine.
    let state: AdaptiveState = initialAdaptiveState(bank, comfort.map((c) => c.rating), attempt.id);
    const scen: { questionId: string; skillId: string | null; optionId: string | null; isCorrect: boolean }[] = [];
    const stopAfter = stage === "partial" ? 2 + Math.floor(rand() * 3) : Infinity;
    for (let n = 0; state.currentRank !== null && state.currentQuestionId && n < 30 && scen.length < stopAfter; n++) {
      const q = bank.questionById.get(state.currentQuestionId)!;
      const right = rand() < chanceRight(skill, state.currentRank);
      let optionId: string | null = null;
      if (right) optionId = q.options.find((o) => o.isCorrect)?.id ?? null;
      else if (rand() > 0.3) optionId = pick(q.options.filter((o) => !o.isCorrect)).id; // otherwise "not sure"
      scen.push({ questionId: q.id, skillId: q.skillId, optionId, isCorrect: right });
      state = advance(bank, state, { questionId: q.id, correct: right }, attempt.id);
    }

    const respRows = [
      ...profile.map((pa) => ({
        attemptId: attempt.id,
        questionId: pa.questionId,
        optionId: pa.optionId ?? null,
        optionIds: pa.optionIds ?? null,
        textValue: pa.textValue ?? null,
        answeredAt: when,
      })),
      ...comfort.map((c) => ({ attemptId: attempt.id, questionId: c.questionId, skillId: c.skillId, ratingValue: c.rating, answeredAt: when })),
      ...scen.map((s) => ({ attemptId: attempt.id, questionId: s.questionId, skillId: s.skillId, optionId: s.optionId, isCorrect: s.isCorrect, answeredAt: when })),
    ];
    if (respRows.length) await db.insert(schema.responses).values(respRows);

    const result = computeResult(
      bank,
      respRows.map((r) => ({ questionId: r.questionId, ratingValue: "ratingValue" in r ? (r.ratingValue ?? null) : null, isCorrect: "isCorrect" in r ? (r.isCorrect ?? null) : null })),
      state,
    );
    const finished = state.currentRank === null;
    await db
      .update(schema.attempts)
      .set({ stage: finished ? "done" : "q", result, completedAt: finished ? when : null })
      .where(eq(schema.attempts.id, attempt.id));
    if (finished && result.suggestedLevelId) {
      await db.update(schema.enrollments).set({ suggestedLevelId: result.suggestedLevelId }).where(eq(schema.enrollments.id, enr.id));
    }
  }
  return { created };
}

/** Delete every sample learner (and, through cascades, their enrollments, answers and events). */
export async function removeAllSamples() {
  const db = getDb();
  const gone = await db.delete(schema.users).where(eq(schema.users.isSample, true)).returning({ id: schema.users.id });
  return { removed: gone.length };
}

export async function countSamples(cohortId?: string) {
  const db = getDb();
  const rows = await db
    .select({ id: schema.enrollments.id })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.enrollments.userId, schema.users.id))
    .where(and(eq(schema.users.isSample, true), cohortId ? eq(schema.enrollments.cohortId, cohortId) : undefined));
  return rows.length;
}
