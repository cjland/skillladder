import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AppError } from "@/lib/errors";
import {
  SCORING,
  scoreLevel,
  scoreSkill,
  seededShuffle,
  suggestLevel,
  type SkillAnswers,
} from "@/lib/scoring";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type Stage = "profile" | `level:${number}` | "done";

/** What the browser gets: never includes which option is correct. */
export type ClientQuestion = {
  id: string;
  kind: "self_rating" | "multiple_choice" | "multi_select" | "free_text";
  prompt: string;
  skillName?: string;
  data?: MiniSheet | null;
  options?: { id: string; label: string }[];
  required: boolean;
};

export type MiniSheet = { cols: string[]; firstRow?: number; rows: string[][]; highlight?: string };

type BankQuestion = {
  id: string;
  kind: ClientQuestion["kind"];
  use: string;
  prompt: string;
  skillId: string | null;
  data: MiniSheet | null;
  sort: number;
  options: { id: string; label: string; isCorrect: boolean }[];
};

export type Bank = Awaited<ReturnType<typeof loadBank>>;

export type AssessmentResult = {
  version: 1;
  levels: Record<string, { name: string; knowledge: number | null; confidence: number | null; score: number | null; passed: boolean }>;
  skills: Record<
    string,
    { name: string; code: string; topic: string; levelRank: number; order: number; rating: number | null; correct: number; total: number; score: number | null }
  >;
  suggestedLevelRank?: number;
  suggestedLevelId?: string;
};

export const NOT_SURE = "not_sure";

/* ------------------------------------------------------------------ */
/* Loading the question bank for a subject                             */
/* ------------------------------------------------------------------ */

export async function loadBank(subjectId: string) {
  const db = getDb();
  const levels = await db
    .select()
    .from(schema.levels)
    .where(eq(schema.levels.subjectId, subjectId))
    .orderBy(asc(schema.levels.rank));

  const skills = await db
    .select({
      id: schema.skills.id,
      code: schema.skills.code,
      name: schema.skills.name,
      levelId: schema.skills.levelId,
      sort: schema.skills.sort,
      topic: schema.topics.name,
      topicSort: schema.topics.sort,
    })
    .from(schema.skills)
    .innerJoin(schema.topics, eq(schema.skills.topicId, schema.topics.id))
    .where(eq(schema.skills.subjectId, subjectId))
    .orderBy(asc(schema.topics.sort), asc(schema.skills.sort));

  const qs = await db
    .select()
    .from(schema.questions)
    .where(
      and(
        eq(schema.questions.subjectId, subjectId),
        eq(schema.questions.active, true),
        inArray(schema.questions.use, ["assessment", "both", "profile"]),
        inArray(schema.questions.kind, ["self_rating", "multiple_choice", "multi_select", "free_text"]),
      ),
    )
    .orderBy(asc(schema.questions.sort));

  const opts = qs.length
    ? await db
        .select()
        .from(schema.questionOptions)
        .where(inArray(schema.questionOptions.questionId, qs.map((q) => q.id)))
        .orderBy(asc(schema.questionOptions.sort))
    : [];

  const questions: BankQuestion[] = qs.map((q) => ({
    id: q.id,
    kind: q.kind as BankQuestion["kind"],
    use: q.use,
    prompt: q.prompt,
    skillId: q.skillId,
    data: (q.data as MiniSheet | null) ?? null,
    sort: q.sort,
    options: opts
      .filter((o) => o.questionId === q.id)
      .map((o) => ({ id: o.id, label: o.label, isCorrect: o.isCorrect })),
  }));

  const levelByRank = new Map(levels.map((l) => [l.rank, l]));
  const skillById = new Map(skills.map((s) => [s.id, s]));
  const rankByLevelId = new Map(levels.map((l) => [l.id, l.rank]));

  return { levels, skills, questions, levelByRank, skillById, rankByLevelId };
}

/** Questions for one stage, in display order (ratings first, then knowledge checks). */
export function questionsForStage(bank: Bank, stage: Stage): BankQuestion[] {
  if (stage === "profile") return bank.questions.filter((q) => q.use === "profile");
  if (stage === "done") return [];
  const rank = Number(stage.split(":")[1]);
  const level = bank.levelByRank.get(rank);
  if (!level) return [];
  const skillIds = new Set(bank.skills.filter((s) => s.levelId === level.id).map((s) => s.id));
  const inLevel = bank.questions.filter((q) => q.use !== "profile" && q.skillId && skillIds.has(q.skillId));
  const skillOrder = new Map(bank.skills.map((s, i) => [s.id, i]));
  const bySkill = (a: BankQuestion, b: BankQuestion) =>
    (skillOrder.get(a.skillId!) ?? 0) - (skillOrder.get(b.skillId!) ?? 0) || a.sort - b.sort;
  return [
    ...inLevel.filter((q) => q.kind === "self_rating").sort(bySkill),
    ...inLevel.filter((q) => q.kind === "multiple_choice").sort(bySkill),
  ];
}

export function toClientQuestions(bank: Bank, qs: BankQuestion[], seed: string): ClientQuestion[] {
  return qs.map((q) => ({
    id: q.id,
    kind: q.kind,
    prompt: q.prompt,
    skillName: q.skillId ? bank.skillById.get(q.skillId)?.name : undefined,
    data: q.data,
    // Shuffle knowledge-check options (stable per attempt) so the answer isn't always first.
    options:
      q.kind === "multiple_choice" && q.use !== "profile"
        ? seededShuffle(q.options, `${seed}:${q.id}`).map(({ id, label }) => ({ id, label }))
        : q.options.map(({ id, label }) => ({ id, label })),
    required: q.kind !== "free_text" && q.kind !== "multi_select",
  }));
}

/** All stages in order for this bank: profile (if any), then each level. */
export function allStages(bank: Bank): Stage[] {
  const stages: Stage[] = [];
  if (bank.questions.some((q) => q.use === "profile")) stages.push("profile");
  for (const l of bank.levels) {
    if (questionsForStage(bank, `level:${l.rank}`).length) stages.push(`level:${l.rank}`);
  }
  return stages;
}

/* ------------------------------------------------------------------ */
/* Attempts                                                            */
/* ------------------------------------------------------------------ */

export type Attempt = typeof schema.attempts.$inferSelect;

export async function getPlacementAttempt(enrollmentId: string): Promise<Attempt | null> {
  const [a] = await getDb()
    .select()
    .from(schema.attempts)
    .where(and(eq(schema.attempts.enrollmentId, enrollmentId), eq(schema.attempts.kind, "pre")))
    .orderBy(desc(schema.attempts.startedAt))
    .limit(1);
  return a ?? null;
}

export async function startPlacementAttempt(enrollmentId: string, cohortId: string, firstStage: Stage) {
  const existing = await getPlacementAttempt(enrollmentId);
  if (existing) return existing;
  const db = getDb();
  const [a] = await db
    .insert(schema.attempts)
    .values({ cohortId, enrollmentId, kind: "pre", stage: firstStage })
    .returning();
  await db
    .insert(schema.events)
    .values({ cohortId, enrollmentId, type: "assessment_started" })
    .catch(() => {});
  return a;
}

/* ------------------------------------------------------------------ */
/* Reading answers from a submitted form                               */
/* ------------------------------------------------------------------ */

export type ParsedAnswer =
  | { kind: "rating"; questionId: string; skillId: string | null; value: number }
  | { kind: "choice"; questionId: string; skillId: string | null; optionId: string | null; isCorrect: boolean | null }
  | { kind: "multi"; questionId: string; optionIds: string[] }
  | { kind: "text"; questionId: string; text: string };

/**
 * Validate answers for a stage. Returns the answers plus the IDs of any
 * required questions left unanswered. Never trusts the browser about
 * correctness: option IDs are checked against the bank.
 */
export function parseStageAnswers(qs: BankQuestion[], formData: FormData) {
  const answers: ParsedAnswer[] = [];
  const missing: string[] = [];

  for (const q of qs) {
    const key = `q_${q.id}`;
    if (q.kind === "self_rating") {
      const v = Number(formData.get(key));
      if (Number.isInteger(v) && v >= 1 && v <= 5) answers.push({ kind: "rating", questionId: q.id, skillId: q.skillId, value: v });
      else missing.push(q.id);
    } else if (q.kind === "multiple_choice") {
      const v = String(formData.get(key) ?? "");
      if (v === NOT_SURE && q.use !== "profile") {
        answers.push({ kind: "choice", questionId: q.id, skillId: q.skillId, optionId: null, isCorrect: false });
      } else {
        const opt = q.options.find((o) => o.id === v);
        if (opt) {
          answers.push({
            kind: "choice",
            questionId: q.id,
            skillId: q.skillId,
            optionId: opt.id,
            isCorrect: q.use === "profile" ? null : opt.isCorrect,
          });
        } else missing.push(q.id);
      }
    } else if (q.kind === "multi_select") {
      const valid = new Set(q.options.map((o) => o.id));
      const ids = formData.getAll(key).map(String).filter((id) => valid.has(id));
      answers.push({ kind: "multi", questionId: q.id, optionIds: Array.from(new Set(ids)) });
    } else if (q.kind === "free_text") {
      const t = String(formData.get(key) ?? "").trim().slice(0, 2000);
      if (t) answers.push({ kind: "text", questionId: q.id, text: t });
    }
  }
  return { answers, missing };
}

export async function saveAnswers(attemptId: string, answers: ParsedAnswer[]) {
  if (!answers.length) return;
  const db = getDb();
  const rows = answers.map((a) => ({
    attemptId,
    questionId: a.questionId,
    skillId: a.kind === "rating" || a.kind === "choice" ? a.skillId : null,
    optionId: a.kind === "choice" ? a.optionId : null,
    optionIds: a.kind === "multi" ? a.optionIds : null,
    ratingValue: a.kind === "rating" ? a.value : null,
    textValue: a.kind === "text" ? a.text : null,
    isCorrect: a.kind === "choice" ? a.isCorrect : null,
  }));
  // Upsert so a double-submit can't create duplicates or fail.
  for (const row of rows) {
    await db
      .insert(schema.responses)
      .values(row)
      .onConflictDoUpdate({
        target: [schema.responses.attemptId, schema.responses.questionId],
        set: {
          optionId: row.optionId,
          optionIds: row.optionIds,
          ratingValue: row.ratingValue,
          textValue: row.textValue,
          isCorrect: row.isCorrect,
          answeredAt: new Date(),
        },
      });
  }
}

/* ------------------------------------------------------------------ */
/* Scoring an attempt                                                  */
/* ------------------------------------------------------------------ */

/** Recompute the full result from all saved responses. */
export async function computeResult(bank: Bank, attemptId: string, assessedRanks: number[]): Promise<AssessmentResult> {
  const resp = await getDb().select().from(schema.responses).where(eq(schema.responses.attemptId, attemptId));

  const perSkill = new Map<string, SkillAnswers>();
  for (const s of bank.skills) perSkill.set(s.id, { skillId: s.id, rating: null, correct: 0, total: 0 });
  const qById = new Map(bank.questions.map((q) => [q.id, q]));
  for (const r of resp) {
    const q = qById.get(r.questionId);
    if (!q?.skillId) continue;
    const s = perSkill.get(q.skillId);
    if (!s) continue;
    if (q.kind === "self_rating" && r.ratingValue) s.rating = r.ratingValue;
    if (q.kind === "multiple_choice") {
      s.total += 1;
      if (r.isCorrect) s.correct += 1;
    }
  }

  const result: AssessmentResult = { version: 1, levels: {}, skills: {} };
  for (const [order, s] of bank.skills.entries()) {
    const a = perSkill.get(s.id)!;
    const rank = bank.rankByLevelId.get(s.levelId) ?? 0;
    result.skills[s.id] = {
      name: s.name,
      code: s.code,
      topic: s.topic,
      levelRank: rank,
      order,
      rating: a.rating,
      correct: a.correct,
      total: a.total,
      score: assessedRanks.includes(rank) ? scoreSkill(a).score : null,
    };
  }
  for (const l of bank.levels) {
    if (!assessedRanks.includes(l.rank)) continue;
    const answers = bank.skills.filter((s) => s.levelId === l.id).map((s) => perSkill.get(s.id)!);
    result.levels[String(l.rank)] = { name: l.name, ...scoreLevel(answers) };
  }
  return result;
}

/** Decide the next stage after finishing `stage`, given the latest result. */
export function nextStage(bank: Bank, stage: Stage, result: AssessmentResult): Stage {
  const stages = allStages(bank);
  if (stage === "profile") return stages.find((s) => s.startsWith("level:")) ?? "done";
  const rank = Number(stage.split(":")[1]);
  const passed = result.levels[String(rank)]?.passed;
  if (!passed) return "done"; // stop at the first level they don't pass
  const idx = stages.indexOf(stage);
  return stages[idx + 1] ?? "done";
}

export function finalizeResult(bank: Bank, result: AssessmentResult): AssessmentResult {
  const rank = suggestLevel(
    bank.levels.map((l) => ({ rank: l.rank, passed: result.levels[String(l.rank)]?.passed ?? null })),
  );
  const level = bank.levelByRank.get(rank);
  if (!level) throw new AppError("NO_LEVELS", "This program's skill levels aren't set up yet.");
  return { ...result, suggestedLevelRank: rank, suggestedLevelId: level.id };
}

/* ------------------------------------------------------------------ */
/* Results for display                                                 */
/* ------------------------------------------------------------------ */

export function summarizeForLearner(result: AssessmentResult) {
  // jsonb doesn't keep key order, so sort by the stored curriculum position.
  const skills = Object.values(result.skills).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const suggested = result.suggestedLevelRank ?? 1;
  const strengths = skills
    .filter((s) => s.score !== null && s.score >= SCORING.strengthScore);
  const strengthNames = new Set(strengths.map((s) => s.name));
  const focus = skills
    .filter(
      (s) =>
        !strengthNames.has(s.name) &&
        (s.levelRank === suggested || (s.levelRank < suggested && s.score !== null && s.score < SCORING.focusScore)),
    );
  return { strengths, focus };
}
