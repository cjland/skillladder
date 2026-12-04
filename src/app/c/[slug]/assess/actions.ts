"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { isValidSlug } from "@/lib/cohorts";
import { AppError, reportError, type ErrorInfo } from "@/lib/errors";
import {
  allStages,
  computeResult,
  finalizeResult,
  getPlacementAttempt,
  loadBank,
  nextStage,
  parseStageAnswers,
  questionsForStage,
  saveAnswers,
  startPlacementAttempt,
  type Stage,
} from "@/lib/assessment";

/** Signed-in user's enrollment in this cohort, or a redirect target. */
async function requireEnrollment(slug: string) {
  if (!isValidSlug(slug)) throw new AppError("BAD_SLUG", "Invalid program link.");
  const user = await getCurrentUser();
  if (!user) return { kind: "redirect", redirectTo: `/c/${slug}/login` } as const;
  const db = getDb();
  const [row] = await db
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
      if (!stages.length) {
        throw new AppError("NO_QUESTIONS", "The skills check isn't ready yet. Please check back soon.", {
          details: { subjectId: ctx.cohort.subjectId, fix: "Run setup/05-question-bank.sql in Neon." },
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

export async function submitStage(_prev: StageState, formData: FormData): Promise<StageState> {
  const slug = String(formData.get("cohortSlug") ?? "");
  const submittedStage = String(formData.get("stage") ?? "") as Stage;
  let to: string;

  try {
    const ctx = await requireEnrollment(slug);
    if (ctx.kind === "redirect") redirect(ctx.redirectTo);

    const attempt = await getPlacementAttempt(ctx.enrollment.id);
    if (!attempt) return { message: "We couldn't find your skills check. Please start again." };
    // Stale tab / double submit: just show wherever they really are.
    if (attempt.completedAt || attempt.stage !== submittedStage) {
      to = attempt.completedAt ? `/c/${slug}/assess/results` : `/c/${slug}/assess/run`;
    } else {
      const bank = await loadBank(ctx.cohort.subjectId);
      const qs = questionsForStage(bank, submittedStage);
      const { answers, missing } = parseStageAnswers(qs, formData);
      if (missing.length) {
        return {
          missing,
          message: `Please answer ${missing.length === 1 ? "1 more question" : `${missing.length} more questions`} (highlighted below). Choose "I'm not sure" if you don't know.`,
        };
      }
      await saveAnswers(attempt.id, answers);

      const stages = allStages(bank);
      const doneRanks = stages
        .slice(0, stages.indexOf(submittedStage) + 1)
        .filter((s) => s.startsWith("level:"))
        .map((s) => Number(s.split(":")[1]));
      let result = await computeResult(bank, attempt.id, doneRanks);
      const next = nextStage(bank, submittedStage, result);

      const db = getDb();
      if (next === "done") {
        result = finalizeResult(bank, result);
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
            data: { suggestedLevelRank: result.suggestedLevelRank },
          })
          .catch((err) => reportError("assessment-event", err));
        to = `/c/${slug}/assess/results?done=1`;
      } else {
        await db
          .update(schema.attempts)
          .set({ stage: next, result })
          .where(eq(schema.attempts.id, attempt.id));
        to = `/c/${slug}/assess/run`;
      }
    }
  } catch (err) {
    return { error: reportError("submit-stage", err, { slug, stage: submittedStage }) };
  }
  redirect(to);
}
