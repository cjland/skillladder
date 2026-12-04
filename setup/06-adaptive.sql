-- SkillLadder: adaptive Skills Assessment (step 6).
-- Paste into the Neon SQL Editor and click Run, THEN run question-bank.sql.
-- Safe to re-run.

-- New question group: quick comfort ratings (can't run inside a transaction).
ALTER TYPE "question_use" ADD VALUE IF NOT EXISTS 'comfort';
