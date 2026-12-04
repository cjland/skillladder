-- SkillLadder: sign in with emailed codes + admin invitations (step 7).
-- Paste into the Neon SQL Editor and click Run. Safe to re-run.

BEGIN;

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamp with time zone;

CREATE TABLE IF NOT EXISTS "login_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"cohort_slug" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "login_codes_user_time" ON "login_codes" USING btree ("user_id","created_at");

ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "invited_at" timestamp with time zone;
ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "invited_by" uuid REFERENCES "users"("id") ON DELETE set null;
ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "invite_sent_at" timestamp with time zone;

COMMIT;
