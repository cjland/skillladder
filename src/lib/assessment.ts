import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AppError } from "@/lib/errors";
import {
  evaluateLevel,
  nextRank,
  placementRank,
  scoreLevel,
  scoreSkill,
  seededShuffle,
  startRankFromComfort,
  comfortTotal,
  SCORING,
  type LevelOutcome,
  type SkillAnswers,
} from "@/lib/scoring";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

/**
 * Stages of the Skills Assessment:
 *   "profile"  Getting started (not scored)
 *   "comfort"  quick comfort ratings → starting level
 *   "q"        scenario questions, one at a time, adaptive by level
 *   "done"
 * (Older attempts may have "level:N" stages from the first version.)
 */
export type Stage = "profile" | "comfort" | "q" | "done";

/** What the browser gets: never includes which option is correct. */
export type ClientQuestion = {
  id: string;
  kind: "self_rating" | "multiple_choice" | "multi_select" | "free_text";
  prompt: string;
  skillName?: string;
  isKnowledge?: boolean; // scenario question → offer "I'm not sure"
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

/** Adaptive progress, stored in attempts.result.adaptive. */
export type AdaptiveState = {
  startRank: number;
  comfortTotal: number; // points, 0–4 per area
  currentRank: number | null;
  currentQuestionId: string | null;
  asked: { questionId: string; rank: number; skillId: string | null; correct: boolean }[];
  outcomes: Record<string, LevelOutcome | undefined>;
};

export type AssessmentResult = {
  version: 1 | 2;
  levels: Record<string, { name: string; knowledge: number | null; confidence: number | null; score: number | null; passed: boolean }>;
  skills: Record<
    string,
    { name: string; code: string; topic: string; levelRank: number; order?: number; rating: number | null; correct: number; total: number; score: number | null }
  >;
  suggestedLevelRank?: number;
  suggestedLevelId?: string;
  adaptive?: AdaptiveState;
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
        inArray(schema.questions.use, ["assessment", "both", "profile", "comfort"]),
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
  const questionById = new Map(questions.map((q) => [q.id, q]));

  return { levels, skills, questions, levelByRank, skillById, rankByLevelId, questionById };
}

export function profileQuestions(bank: Bank) {
  return bank.questions.filter((q) => q.use === "profile");
}
export function comfortQuestions(bank: Bank) {
  return bank.questions.filter((q) => q.use === "comfort" && q.kind === "self_rating");
}
/** Scenario (knowledge) questions for one level. */
export function scenarioPool(bank: Bank, rank: number) {
  const level = bank.levelByRank.get(rank);
  if (!level) return [];
  return bank.questions.filter(
    (q) =>
      q.kind === "multiple_choice" &&
      (q.use === "both" || q.use === "assessment") &&
      q.skillId &&
      bank.skillById.get(q.skillId)?.levelId === level.id,
  );
}

export function ranks(bank: Bank) {
  return bank.levels.map((l) => l.rank).filter((r) => scenarioPool(bank, r).length > 0);
}

/** Stages this bank actually has, in order. */
export function allStages(bank: Bank): Stage[] {
  const stages: Stage[] = [];
  if (profileQuestions(bank).length) stages.push("profile");
  if (comfortQuestions(bank).length) stages.push("comfort");
  if (ranks(bank).length) stages.push("q");
  return stages;
}

export function toClientQuestions(bank: Bank, qs: BankQuestion[], seed: string): ClientQuestion[] {
  return qs.map((q) => {
    const isKnowledge = q.kind === "multiple_choice" && q.use !== "profile";
    return {
      id: q.id,
      kind: q.kind,
      prompt: q.prompt,
      // Comfort rows show their own wording; scenario questions don't reveal the skill.
      skillName: undefined,
      isKnowledge,
      data: q.data,
      // Shuffle scenario options (stable per attempt) so the answer isn't always first.
      options: isKnowledge
        ? seededShuffle(q.options, `${seed}:${q.id}`).map(({ id, label }) => ({ id, label }))
        : q.options.map(({ id, label }) => ({ id, label })),
      required: q.kind !== "free_text" && q.kind !== "multi_select",
    };
  });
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

/** Normalize a stored stage; attempts from the first version ("level:N") continue at comfort. */
export function currentStage(attempt: Attempt, bank: Bank): Stage {
  if (attempt.completedAt) return "done";
  const s = attempt.stage ?? "";
  if (s === "profile" || s === "comfort") return s;
  if (s === "q" && (attempt.result as AssessmentResult | null)?.adaptive) return "q";
  return allStages(bank).includes("comfort") ? "comfort" : "q";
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
 * Validate answers for a set of questions. Returns the answers plus the IDs of
 * required questions left unanswered. Never trusts the browser about
 * correctness: option IDs are checked against the bank.
 */
export function parseAnswers(qs: BankQuestion[], formData: FormData) {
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
  for (const a of answers) {
    const row = {
      attemptId,
      questionId: a.questionId,
      skillId: a.kind === "rating" || a.kind === "choice" ? a.skillId : null,
      optionId: a.kind === "choice" ? a.optionId : null,
      optionIds: a.kind === "multi" ? a.optionIds : null,
      ratingValue: a.kind === "rating" ? a.value : null,
      textValue: a.kind === "text" ? a.text : null,
      isCorrect: a.kind === "choice" ? a.isCorrect : null,
    };
    // Upsert so a double-submit can't create duplicates or fail.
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
/* Adaptive scenario questions                                         */
/* ------------------------------------------------------------------ */

/** Pick the next unasked question in a level, rotating through skills. Null if none left. */
export function pickQuestion(bank: Bank, state: AdaptiveState, rank: number, seed: string): string | null {
  const askedIds = new Set(state.asked.map((a) => a.questionId));
  const pool = seededShuffle(scenarioPool(bank, rank), `${seed}:L${rank}`).filter((q) => !askedIds.has(q.id));
  if (!pool.length) return null;
  const askedSkills = new Set(state.asked.filter((a) => a.rank === rank).map((a) => a.skillId));
  return (pool.find((q) => !askedSkills.has(q.skillId)) ?? pool[0]).id;
}

export function initialAdaptiveState(bank: Bank, comfortRatings: number[], seed: string): AdaptiveState {
  const rs = ranks(bank);
  if (!rs.length) throw new AppError("NO_QUESTIONS", "The skills assessment isn't ready yet.");
  const start = startRankFromComfort(comfortRatings, rs);
  const state: AdaptiveState = {
    startRank: start,
    comfortTotal: comfortTotal(comfortRatings),
    currentRank: start,
    currentQuestionId: null,
    asked: [],
    outcomes: {},
  };
  state.currentQuestionId = pickQuestion(bank, state, start, seed);
  return state;
}

/** Record one scenario answer and move on. Returns the new state; finished when currentRank is null. */
export function advance(bank: Bank, state: AdaptiveState, answer: { questionId: string; correct: boolean }, seed: string): AdaptiveState {
  const rank = state.currentRank;
  if (rank === null) return state;
  const q = bank.questionById.get(answer.questionId);
  const next: AdaptiveState = {
    ...state,
    asked: [...state.asked, { questionId: answer.questionId, rank, skillId: q?.skillId ?? null, correct: answer.correct }],
    outcomes: { ...state.outcomes },
  };
  const inLevel = next.asked.filter((a) => a.rank === rank);
  const askedIds = new Set(next.asked.map((a) => a.questionId));
  const poolLeft = scenarioPool(bank, rank).filter((x) => !askedIds.has(x.id)).length;
  const decision = evaluateLevel(inLevel.length, inLevel.filter((a) => a.correct).length, poolLeft);

  let newRank: number | null = rank;
  if (decision !== "continue") {
    next.outcomes[String(rank)] = decision;
    newRank = nextRank(decision, rank, ranks(bank), next.outcomes);
  }
  next.currentRank = newRank;
  next.currentQuestionId = newRank === null ? null : pickQuestion(bank, next, newRank, seed);
  if (newRank !== null && next.currentQuestionId === null) {
    next.currentRank = null; // no questions left at the new level: finish
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

/** Build the full result (per skill, per level, placement) from saved responses + adaptive state. */
export async function buildResult(bank: Bank, attemptId: string, state: AdaptiveState): Promise<AssessmentResult> {
  const resp = await getDb().select().from(schema.responses).where(eq(schema.responses.attemptId, attemptId));
  return computeResult(bank, resp, state);
}

/** Same as buildResult, from responses already in memory. */
export function computeResult(
  bank: Bank,
  resp: { questionId: string; ratingValue: number | null; isCorrect: boolean | null }[],
  state: AdaptiveState,
): AssessmentResult {
  const perSkill = new Map<string, SkillAnswers>();
  for (const s of bank.skills) perSkill.set(s.id, { skillId: s.id, rating: null, correct: 0, total: 0 });
  for (const r of resp) {
    const q = bank.questionById.get(r.questionId);
    if (!q?.skillId) continue;
    const s = perSkill.get(q.skillId);
    if (!s) continue;
    if (q.kind === "self_rating" && r.ratingValue) s.rating = r.ratingValue;
    if (q.kind === "multiple_choice" && q.use !== "profile") {
      s.total += 1;
      if (r.isCorrect) s.correct += 1;
    }
  }

  const result: AssessmentResult = { version: 2, levels: {}, skills: {}, adaptive: state };
  for (const [order, s] of bank.skills.entries()) {
    const a = perSkill.get(s.id)!;
    result.skills[s.id] = {
      name: s.name,
      code: s.code,
      topic: s.topic,
      levelRank: bank.rankByLevelId.get(s.levelId) ?? 0,
      order,
      rating: a.rating,
      correct: a.correct,
      total: a.total,
      score: a.total > 0 || a.rating !== null ? scoreSkill(a).score : null,
    };
  }
  for (const l of bank.levels) {
    const outcome = state.outcomes[String(l.rank)];
    if (!outcome) continue;
    const answers = bank.skills.filter((s) => s.levelId === l.id).map((s) => perSkill.get(s.id)!);
    result.levels[String(l.rank)] = { name: l.name, ...scoreLevel(answers), passed: outcome === "pass" };
  }

  const rs = ranks(bank);
  if (state.currentRank === null && rs.length) {
    const rank = placementRank(rs, state.outcomes);
    const level = bank.levelByRank.get(rank);
    if (!level) throw new AppError("NO_LEVELS", "This program's skill levels aren't set up yet.");
    result.suggestedLevelRank = rank;
    result.suggestedLevelId = level.id;
  }
  return result;
}

/** Strengths and "what we'll work on" for the learner's results page (works for v1 and v2 results). */
export function summarizeForLearner(result: AssessmentResult) {
  const skills = Object.values(result.skills).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const placed = result.suggestedLevelRank ?? 1;

  // Strength: every scenario question on the skill answered right, or (v1) a high combined score.
  const isStrength = (s: (typeof skills)[number]) =>
    s.total > 0 ? s.correct === s.total : result.version === 1 && s.score !== null && s.score >= SCORING.strengthScore;
  const strengths = skills.filter(isStrength);
  const strengthCodes = new Set(strengths.map((s) => s.code));

  const focus = skills.filter(
    (s) =>
      !strengthCodes.has(s.code) &&
      (s.levelRank === placed || // the level they'll study
        (s.total > 0 && s.correct < s.total && s.levelRank < placed)), // gaps below it
  );
  return { strengths, focus };
}
