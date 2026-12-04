/**
 * Pure scoring rules for the placement skills check (no database access,
 * so it's easy to test and tune).
 *
 * Per skill:  score = 0.7 × knowledge + 0.3 × confidence
 *   knowledge  = correct / answered knowledge questions for the skill (null if none)
 *   confidence = (self-rating − 1) / 4, so 1→0 and 5→1 (null if not rated)
 * Per level:  same formula over all its skills' answers.
 *   PASS when score ≥ 0.70 AND knowledge ≥ 0.60 (knowledge is required when the
 *   level has questions, so confident guessers don't skip ahead).
 * Suggested level = the first level not passed; if every level is passed, the top level.
 */

export const SCORING = {
  knowledgeWeight: 0.7,
  confidenceWeight: 0.3,
  levelPassScore: 0.7,
  levelMinKnowledge: 0.6,
  strengthScore: 0.75,
  focusScore: 0.5,
} as const;

export type SkillAnswers = {
  skillId: string;
  rating: number | null; // 1–5
  correct: number;
  total: number; // knowledge questions answered (incl. "not sure")
};

export type Score = { knowledge: number | null; confidence: number | null; score: number | null };

export function combine(knowledge: number | null, confidence: number | null): number | null {
  if (knowledge === null && confidence === null) return null;
  if (knowledge === null) return confidence;
  if (confidence === null) return knowledge;
  return SCORING.knowledgeWeight * knowledge + SCORING.confidenceWeight * confidence;
}

export function confidenceFromRating(rating: number | null): number | null {
  if (rating === null || !Number.isFinite(rating)) return null;
  const r = Math.min(5, Math.max(1, rating));
  return (r - 1) / 4;
}

export function scoreSkill(a: SkillAnswers): Score {
  const knowledge = a.total > 0 ? a.correct / a.total : null;
  const confidence = confidenceFromRating(a.rating);
  return { knowledge, confidence, score: combine(knowledge, confidence) };
}

export function scoreLevel(skills: SkillAnswers[]): Score & { passed: boolean } {
  const correct = skills.reduce((n, s) => n + s.correct, 0);
  const total = skills.reduce((n, s) => n + s.total, 0);
  const ratings = skills.map((s) => confidenceFromRating(s.rating)).filter((c): c is number => c !== null);
  const knowledge = total > 0 ? correct / total : null;
  const confidence = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
  const score = combine(knowledge, confidence);
  const passed =
    score !== null &&
    score >= SCORING.levelPassScore &&
    (knowledge === null || knowledge >= SCORING.levelMinKnowledge);
  return { knowledge, confidence, score, passed };
}

/**
 * Given levels in ascending order with pass/fail for those assessed so far,
 * return the rank of the suggested level.
 */
export function suggestLevel(levels: { rank: number; passed: boolean | null }[]): number {
  for (const l of levels) {
    if (l.passed === false || l.passed === null) return l.rank;
  }
  return levels[levels.length - 1].rank;
}

/** Stable shuffle (same order every time for the same seed). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Adaptive scenario questions                                         */
/* ------------------------------------------------------------------ */

/**
 * Rules for the one-question-at-a-time part:
 *  - Comfort total sets the starting level. Each area is scored 0–4 ("Never done it" = 0,
 *    "Could teach it" = 4), so 6 areas total 0–24:
 *      0–8 → start at the lowest level, 18–24 → the highest, otherwise (9–17) the middle.
 *    (Ratings are stored 1–5 in the database; points = rating − 1.)
 *  - In a level: after 4 questions, 3+ right = pass, 0–1 right = not passed,
 *    exactly 2 right = 2 more questions, then 4+ of 6 right = pass.
 *  - Pass → move up a level (if there is one not yet tried); not passed → move down.
 *  - Placement = the lowest level not passed; if every level tried was passed, the highest level.
 */
export const ADAPTIVE = {
  firstBatch: 4,
  passFirst: 3,
  failFirst: 1,
  maxPerLevel: 6,
  passTotal: 4,
  // Thresholds on the comfort POINTS total (0–4 per area), written for 6 areas (0–24).
  startLowBelow: 9,
  startHighFrom: 18,
  comfortItemsForThresholds: 6,
} as const;

export type LevelOutcome = "pass" | "fail";

/** Comfort points for a stored 1–5 rating: 0 ("Never done it") to 4 ("Could teach it"). */
export function comfortPoints(rating: number): number {
  return Math.min(4, Math.max(0, Math.round(rating) - 1));
}

export function comfortTotal(ratings: number[]): number {
  return ratings.reduce((sum, r) => sum + comfortPoints(r), 0);
}

/** `ratings` are stored values (1–5); thresholds apply to points (0–4 each). */
export function startRankFromComfort(ratings: number[], ranks: number[]): number {
  if (!ranks.length) throw new Error("No levels");
  if (ranks.length === 1 || !ratings.length) return ranks[0];
  // Scale the 6-item thresholds to however many comfort items there are.
  const scale = ratings.length / ADAPTIVE.comfortItemsForThresholds;
  const total = comfortTotal(ratings);
  if (total < ADAPTIVE.startLowBelow * scale) return ranks[0];
  if (total >= ADAPTIVE.startHighFrom * scale) return ranks[ranks.length - 1];
  return ranks[Math.floor((ranks.length - 1) / 2)];
}

/** Decide a level after each answer. `poolLeft` = unasked questions left in the level. */
export function evaluateLevel(asked: number, correct: number, poolLeft: number): LevelOutcome | "continue" {
  if (asked >= ADAPTIVE.maxPerLevel) return correct >= ADAPTIVE.passTotal ? "pass" : "fail";
  if (asked === ADAPTIVE.firstBatch) {
    if (correct >= ADAPTIVE.passFirst) return "pass";
    if (correct <= ADAPTIVE.failFirst) return "fail";
  }
  if (poolLeft === 0) return asked > 0 && correct / asked >= 2 / 3 ? "pass" : "fail";
  return "continue";
}

/** Where to go after deciding `rank`; null = finished. */
export function nextRank(
  outcome: LevelOutcome,
  rank: number,
  ranks: number[],
  outcomes: Record<string, LevelOutcome | undefined>,
): number | null {
  const sorted = [...ranks].sort((a, b) => a - b);
  const i = sorted.indexOf(rank);
  const candidate = outcome === "pass" ? sorted[i + 1] : sorted[i - 1];
  if (candidate === undefined || outcomes[String(candidate)]) return null;
  return candidate;
}

export function placementRank(ranks: number[], outcomes: Record<string, LevelOutcome | undefined>): number {
  const sorted = [...ranks].sort((a, b) => a - b);
  const failed = sorted.filter((r) => outcomes[String(r)] === "fail");
  return failed.length ? failed[0] : sorted[sorted.length - 1];
}
