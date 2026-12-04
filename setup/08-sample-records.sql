-- SkillLadder: sample records flag (step 8).
-- Paste into the Neon SQL Editor and click Run. Safe to re-run.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_sample" boolean DEFAULT false NOT NULL;
CREATE INDEX IF NOT EXISTS "users_is_sample" ON "users" USING btree ("is_sample") WHERE "is_sample";
