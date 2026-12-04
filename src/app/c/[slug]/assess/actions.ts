"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { isValidSlug } from "@/lib/cohorts";
import { AppError, isErrorMode, reportError, type ErrorInfo } from "@/lib/errors";
import {
  advance,
  allStages,
  buildResult,
  comfortQuestions,
  currentStage,
  getPlacementAttempt,
  initialAdaptiveState,
  loadBank,
  parseAnswers,
  profileQuestions,
  saveAnswers,
  startPlacementAttempt,
  type AdaptiveState,
  type AssessmentResult,
  type Bank,
  type Stage,
} from "@/lib/assessment";

/** Signed-in user's enrollment in this cohort, or a redirect target. */
async function requireEnrollment(slug: string) {
  if (!isValidSlug(slug)) throw new AppError("BAD_SLUG", "Invalid program link.");
  const user = await getCurrentUser();
  if (!user) return { kind: "redirect", redirectTo: `/c/${slug}/login` } as const;
  const [row] = await getDb()
    .select({ enrollment: schema.enrollments, cohort: schema.cohorts })
    .from(schema.enrollments)
    .innerJoin(schema.cohorts, eq(schema.enrollments.cohortId, schema.cohorts.id))
    .where(and(eq(schema.cohorts.slug, slug), eq(schema.enrollments.userId, user.id)))
    .limit(1);
  if (!row) return { kind: "redirect", redirectTo: `/c/${slug}/join` } as const;
  return { kind: "ok", user, ...row } as const;
}

export async function startAssessment(formData: FormData): Promise<void> {
  const slug = String(formData.get("cohortSlug") ?? "");
  let to: string;
  try {
    const ctx = await requireEnrollment(slug);
    if (ctx.kind === "redirect") {
      to = ctx.redirectTo;
    } else {
      const bank = await loadBank(ctx.cohort.subjectId);
      const stages = allStages(bank);
      if (!stages.includes("q")) {
        throw new AppError("NO_QUESTIONS", "The skills assessment isn't ready yet. Please check back soon.", {
          details: { subjectId: ctx.cohort.subjectId, fix: "Run setup/06-adaptive.sql, then setup/question-bank.sql in Neon." },
        });
      }
      await startPlacementAttempt(ctx.enrollment.id, ctx.cohort.id, stages[0]);
      to = `/c/${slug}/assess/run`;
    }
  } catch (err) {
    const info = reportError("start-assessment", err, { slug });
    to = `/c/${slug}/assess?error=${info.id}`;
  }
  redirect(to);
}

export type StageState = {
  missing?: string[];
  message?: string;
  error?: ErrorInfo;
};

/** Move to the stage after `stage`, initializing the adaptive part when we reach it. */
async function goToNextStage(bank: Bank, attemptId: string, stage: Stage, seed: string) {
  const stages = allStages(bank);
  const next = stages[stages.indexOf(stage) + 1] ?? "q";
  const db = getDb();
  if (next === "q") {
    const comfortIds = new Set(comfortQuestions(bank).map((q) => q.id));
    const ratings = (await db.select().from(schema.responses).where(eq(schema.responses.attemptId, attemptId)))
      .filter((r) => comfortIds.has(r.questionId) && r.ratingValue)
      .map((r) => r.ratingValue as number);
    const state = initialAdaptiveState(bank, ratings, seed);
    const result: AssessmentResult = { version: 2, levels: {}, skills: {}, adaptive: state };
    await db.update(schema.attempts).set({ stage: "q", result }).where(eq(schema.attempts.id, attemptId));
  } else {
    await db.update(schema.attempts).set({ stage: next }).where(eq(schema.attempts.id, attemptId));
  }
}

export async function submitStage(_prev: StageState, formData: FormData): Promise<StageState> {
  const slug = String(formData.get("cohortSlug") ?? "");
  const submittedStage = String(formData.get("stage") ?? "");
  const submittedQ = String(formData.get("questionId") ?? "");
  let to = `/c/${slug}/assess/run`;

  try {
    const ctx = await requireEnrollment(slug);
    if (ctx.kind === "redirect") redirect(ctx.redirectTo);

    const attempt = await getPlacementAttempt(ctx.enrollment.id);
    if (!attempt) return { message: "We couldn't find your skills assessment. Please start again." };
    const bank = await loadBank(ctx.cohort.subjectId);
    const stage = currentStage(attempt, bank);

    if (stage === "done") {
      to = `/c/${slug}/assess/results`;
    } else if (stage !== submittedStage) {
      // Stale tab or double submit: just show where they really are.
    } else if (stage === "profile" || stage === "comfort") {
      const qs = stage === "profile" ? profileQuestions(bank) : comfortQuestions(bank);
      const { answers, missing } = parseAnswers(qs, formData);
      if (missing.length) {
        return {
          missing,
          message: `Please answer ${missing.length === 1 ? "1 more question" : `${missing.length} more questions`} (highlighted below).`,
        };
      }
      await saveAnswers(attempt.id, answers);
      await goToNextStage(bank, attempt.id, stage, attempt.id);
    } else {
      // One scenario question.
      const state = (attempt.result as AssessmentResult | null)?.adaptive as AdaptiveState | undefined;
      if (!state || !state.currentQuestionId) {
        throw new AppError("ADAPTIVE_STATE", "Your assessment needs to restart.", { details: { attemptId: attempt.id } });
      }
      if (submittedQ === state.currentQuestionId) {
        const q = bank.questionById.get(state.currentQuestionId);
        if (!q) {
          throw new AppError("QUESTION_GONE", "That question is no longer available.", {
            details: { questionId: state.currentQuestionId },
          });
        }
        const { answers, missing } = parseAnswers([q], formData);
        if (missing.length) return { missing, message: "Please choose an answer (or “I'm not sure”)." };
        await saveAnswers(attempt.id, answers);
        const a = answers[0];
        const correct = a.kind === "choice" && a.isCorrect === true;
        const nextState = advance(bank, state, { questionId: q.id, correct }, attempt.id);
        const result = await buildResult(bank, attempt.id, nextState);
        const db = getDb();

        if (nextState.currentRank === null) {
          await db
            .update(schema.attempts)
            .set({ stage: "done", result, completedAt: new Date() })
            .where(eq(schema.attempts.id, attempt.id));
          await db
            .update(schema.enrollments)
            .set({ suggestedLevelId: result.suggestedLevelId })
            .where(eq(schema.enrollments.id, ctx.enrollment.id));
          await db
            .insert(schema.events)
            .values({
              cohortId: ctx.cohort.id,
              enrollmentId: ctx.enrollment.id,
              type: "assessment_completed",
              data: { suggestedLevelRank: result.suggestedLevelRank, questionsAnswered: nextState.asked.length },
            })
            .catch((err) => reportError("assessment-event", err));
          to = `/c/${slug}/assess/results?done=1`;
        } else {
          await db.update(schema.attempts).set({ result }).where(eq(schema.attempts.id, attempt.id));
        }
      }
      // else: answer for a question that isn't current (stale tab) — ignore it.
    }
  } catch (err) {
    return { error: reportError("submit-stage", err, { slug, stage: submittedStage }) };
  }
  redirect(to);
}

/** ERROR_MODE only: delete your own assessment so you can take it again while testing. */
export async function resetMyAssessment(formData: FormData): Promise<void> {
  const slug = String(formData.get("cohortSlug") ?? "");
  let to = `/c/${slug}/assess`;
  try {
    if (!isErrorMode()) throw new AppError("NOT_ALLOWED", "Retaking is only available in test mode.");
    const ctx = await requireEnrollment(slug);
    if (ctx.kind === "redirect") {
      to = ctx.redirectTo;
    } else {
      const db = getDb();
      await db
        .delete(schema.attempts)
        .where(and(eq(schema.attempts.enrollmentId, ctx.enrollment.id), eq(schema.attempts.kind, "pre")));
      await db.update(schema.enrollments).set({ suggestedLevelId: null }).where(eq(schema.enrollments.id, ctx.enrollment.id));
    }
  } catch (err) {
    const info = reportError("reset-assessment", err, { slug });
    to = `/c/${slug}/assess?error=${info.id}`;
  }
  redirect(to);
}
