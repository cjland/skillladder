import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AssessmentResult } from "@/lib/assessment";
import { comfortPoints } from "@/lib/scoring";

/**
 * Everything the admin Results page and CSV export need for one cohort:
 * one row per learner with scores, plus cohort-level summaries.
 */
export async function loadCohortResults(cohortId: string, opts: { includeSamples: boolean }) {
  const db = getDb();

  const [cohort] = await db
    .select({ cohort: schema.cohorts, orgName: schema.organizations.name })
    .from(schema.cohorts)
    .innerJoin(schema.organizations, eq(schema.cohorts.orgId, schema.organizations.id))
    .where(eq(schema.cohorts.id, cohortId))
    .limit(1);
  if (!cohort) return null;

  const levels = await db
    .select()
    .from(schema.levels)
    .where(eq(schema.levels.subjectId, cohort.cohort.subjectId))
    .orderBy(asc(schema.levels.rank));
  const jobFunctions = await db
    .select()
    .from(schema.jobFunctions)
    .where(eq(schema.jobFunctions.cohortId, cohortId))
    .orderBy(asc(schema.jobFunctions.sort));
  const skills = await db
    .select({ id: schema.skills.id, name: schema.skills.name, levelId: schema.skills.levelId, sort: schema.skills.sort, topicSort: schema.topics.sort })
    .from(schema.skills)
    .innerJoin(schema.topics, eq(schema.skills.topicId, schema.topics.id))
    .where(eq(schema.skills.subjectId, cohort.cohort.subjectId))
    .orderBy(asc(schema.topics.sort), asc(schema.skills.sort));

  const enr = await db
    .select({
      enrollmentId: schema.enrollments.id,
      role: schema.enrollments.role,
      title: schema.enrollments.title,
      consentAt: schema.enrollments.consentAt,
      invitedAt: schema.enrollments.invitedAt,
      jobFunctionId: schema.enrollments.jobFunctionId,
      userId: schema.users.id,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      email: schema.users.email,
      isSample: schema.users.isSample,
      lastLoginAt: schema.users.lastLoginAt,
    })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.enrollments.userId, schema.users.id))
    .where(
      and(
        eq(schema.enrollments.cohortId, cohortId),
        eq(schema.enrollments.role, "learner"),
        opts.includeSamples ? undefined : eq(schema.users.isSample, false),
      ),
    );

  const attempts = enr.length
    ? await db
        .select()
        .from(schema.attempts)
        .where(and(inArray(schema.attempts.enrollmentId, enr.map((e) => e.enrollmentId)), eq(schema.attempts.kind, "pre")))
    : [];
  const attemptBy = new Map(attempts.map((a) => [a.enrollmentId, a]));

  // Comfort + getting-started answers for these attempts.
  const qs = await db
    .select()
    .from(schema.questions)
    .where(and(eq(schema.questions.subjectId, cohort.cohort.subjectId), inArray(schema.questions.use, ["profile", "comfort"])))
    .orderBy(asc(schema.questions.sort));
  const qIds = qs.map((q) => q.id);
  const opts2 = qIds.length
    ? await db.select().from(schema.questionOptions).where(inArray(schema.questionOptions.questionId, qIds)).orderBy(asc(schema.questionOptions.sort))
    : [];
  const resp =
    attempts.length && qIds.length
      ? await db
          .select()
          .from(schema.responses)
          .where(and(inArray(schema.responses.attemptId, attempts.map((a) => a.id)), inArray(schema.responses.questionId, qIds)))
      : [];
  const respByAttempt = new Map<string, typeof resp>();
  for (const r of resp) respByAttempt.set(r.attemptId, [...(respByAttempt.get(r.attemptId) ?? []), r]);
  const optLabel = new Map(opts2.map((o) => [o.id, o.label]));
  // Only show questions that are current or that someone answered.
  const answeredQ = new Set(resp.map((r) => r.questionId));
  const comfortQs = qs.filter((q) => q.use === "comfort" && (q.active || answeredQ.has(q.id)));
  const profileQs = qs.filter((q) => q.use === "profile" && (q.active || answeredQ.has(q.id)));

  const levelName = new Map(levels.map((l) => [l.rank, l.name]));
  const jfName = new Map(jobFunctions.map((j) => [j.id, j.name]));

  const learners = enr.map((e) => {
    const a = attemptBy.get(e.enrollmentId);
    const result = (a?.result ?? null) as AssessmentResult | null;
    const ad = result?.adaptive;
    const rs = respByAttempt.get(a?.id ?? "") ?? [];
    const comfort = Object.fromEntries(
      comfortQs.map((q) => {
        const r = rs.find((x) => x.questionId === q.id);
        return [q.id, r?.ratingValue ? comfortPoints(r.ratingValue) : null];
      }),
    ) as Record<string, number | null>;
    const comfortVals = Object.values(comfort).filter((v): v is number => v !== null);
    const profile = Object.fromEntries(
      profileQs.map((q) => {
        const r = rs.find((x) => x.questionId === q.id);
        const ans = r?.textValue ?? (r?.optionId ? optLabel.get(r.optionId) : undefined) ?? (r?.optionIds?.length ? r.optionIds.map((id) => optLabel.get(id)).join("; ") : "");
        return [q.id, ans ?? ""];
      }),
    ) as Record<string, string>;
    const asked = ad?.asked ?? [];
    const status = a?.completedAt ? "Assessed" : a ? "In progress" : e.consentAt ? "Ready" : e.lastLoginAt ? "Signed in" : e.invitedAt ? "Invited" : "Added";
    const perLevel = Object.fromEntries(
      levels.map((l) => {
        const inL = asked.filter((x) => x.rank === l.rank);
        const outcome = ad?.outcomes?.[String(l.rank)];
        return [l.rank, inL.length ? { right: inL.filter((x) => x.correct).length, asked: inL.length, outcome } : null];
      }),
    ) as Record<number, { right: number; asked: number; outcome?: string } | null>;
    return {
      ...e,
      jobFunction: e.jobFunctionId ? (jfName.get(e.jobFunctionId) ?? "—") : "—",
      status,
      completedAt: a?.completedAt ?? null,
      attemptId: a?.id ?? null,
      comfortTotal: comfortVals.length ? comfortVals.reduce((x, y) => x + y, 0) : null,
      comfortMax: comfortQs.length * 4,
      startLevel: ad ? (levelName.get(ad.startRank) ?? null) : null,
      questions: asked.length,
      right: asked.filter((x) => x.correct).length,
      perLevel,
      placementRank: a?.completedAt ? (result?.suggestedLevelRank ?? null) : null,
      placement: a?.completedAt && result?.suggestedLevelRank ? (levelName.get(result.suggestedLevelRank) ?? null) : null,
      comfort,
      profile,
      skillScores: result?.skills ?? {},
    };
  });

  // ---- Summaries ----
  const assessed = learners.filter((l) => l.placementRank !== null);
  const placementCounts = levels.map((l) => ({ name: l.name, rank: l.rank, count: assessed.filter((x) => x.placementRank === l.rank).length }));

  // Placement × job function: the starting point for forming groups.
  const grid = {
    rows: [...jobFunctions.map((j) => ({ id: j.id, name: j.name })), { id: "", name: "Not set" }],
    cols: levels.map((l) => ({ rank: l.rank, name: l.name })),
    counts: {} as Record<string, number>,
  };
  for (const l of assessed) {
    const key = `${l.jobFunctionId ?? ""}|${l.placementRank}`;
    grid.counts[key] = (grid.counts[key] ?? 0) + 1;
  }
  grid.rows = grid.rows.filter((r) => r.id !== "" || assessed.some((l) => !l.jobFunctionId));

  // Skills missed most (across everyone who was asked about them).
  const skillAgg = new Map<string, { asked: number; wrong: number }>();
  for (const l of learners) {
    for (const [sid, s] of Object.entries(l.skillScores)) {
      if (!s.total) continue;
      const agg = skillAgg.get(sid) ?? { asked: 0, wrong: 0 };
      agg.asked += s.total;
      agg.wrong += s.total - s.correct;
      skillAgg.set(sid, agg);
    }
  }
  const levelRankById = new Map(levels.map((l) => [l.id, l.rank]));
  const skillGaps = skills
    .map((s) => {
      const agg = skillAgg.get(s.id);
      return {
        name: s.name,
        level: levelName.get(levelRankById.get(s.levelId) ?? 0) ?? "",
        asked: agg?.asked ?? 0,
        missedPct: agg && agg.asked ? Math.round((agg.wrong / agg.asked) * 100) : null,
      };
    })
    .sort((a, b) => (b.missedPct ?? -1) - (a.missedPct ?? -1));

  const comfortAverages = comfortQs.map((q) => {
    const vals = learners.map((l) => l.comfort[q.id]).filter((v): v is number => v !== null && v !== undefined);
    return { prompt: q.prompt, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, n: vals.length };
  });

  const profileBreakdowns = profileQs
    .filter((q) => q.kind === "multiple_choice" || q.kind === "multi_select")
    .map((q) => {
      const options = opts2.filter((o) => o.questionId === q.id);
      const counts = new Map<string, number>();
      let answered = 0;
      for (const l of learners) {
        const rs = respByAttempt.get(l.attemptId ?? "") ?? [];
        const r = rs.find((x) => x.questionId === q.id);
        if (!r) continue;
        const ids = r.optionIds?.length ? r.optionIds : r.optionId ? [r.optionId] : [];
        if (ids.length) answered++;
        for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      return {
        prompt: q.prompt,
        multi: q.kind === "multi_select",
        answered,
        options: options.map((o) => ({ label: o.label, count: counts.get(o.id) ?? 0 })).filter((o) => o.count > 0 || q.active),
      };
    })
    .filter((b) => b.answered > 0);

  const goals = profileQs
    .filter((q) => q.kind === "free_text")
    .flatMap((q) => learners.map((l) => ({ name: `${l.firstName} ${l.lastName}`, text: l.profile[q.id] })).filter((g) => g.text));

  return {
    cohort: cohort.cohort,
    orgName: cohort.orgName,
    levels,
    learners,
    comfortQs,
    profileQs,
    summary: {
      enrolled: learners.length,
      assessed: assessed.length,
      inProgress: learners.filter((l) => l.status === "In progress").length,
      notStarted: learners.filter((l) => !["Assessed", "In progress"].includes(l.status)).length,
      samples: learners.filter((l) => l.isSample).length,
      avgQuestions: assessed.length ? assessed.reduce((n, l) => n + l.questions, 0) / assessed.length : null,
      avgComfort:
        assessed.filter((l) => l.comfortTotal !== null).length
          ? assessed.reduce((n, l) => n + (l.comfortTotal ?? 0), 0) / assessed.filter((l) => l.comfortTotal !== null).length
          : null,
    },
    placementCounts,
    grid,
    skillGaps,
    comfortAverages,
    profileBreakdowns,
    goals,
  };
}

export type CohortResults = NonNullable<Awaited<ReturnType<typeof loadCohortResults>>>;
