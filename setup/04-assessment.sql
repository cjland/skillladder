-- SkillLadder: skills check support (step 4).
-- Paste into the Neon SQL Editor and click Run, then run 05-question-bank.sql.
-- Safe to re-run.

-- New answer/question types (these two lines can't run inside a transaction).
ALTER TYPE "question_kind" ADD VALUE IF NOT EXISTS 'multi_select';
ALTER TYPE "question_use" ADD VALUE IF NOT EXISTS 'profile';

ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "data" jsonb;
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "explanation" text;
ALTER TABLE "responses" ADD COLUMN IF NOT EXISTS "option_ids" uuid[];
ALTER TABLE "attempts" ADD COLUMN IF NOT EXISTS "stage" text;
ALTER TABLE "attempts" ADD COLUMN IF NOT EXISTS "result" jsonb;
ALTER TABLE "cohorts" ADD COLUMN IF NOT EXISTS "show_level_to_learner" boolean DEFAULT false NOT NULL;
