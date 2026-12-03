-- SkillLadder: sign-in support (step 3).
-- Paste into the Neon SQL Editor and click Run, after 01 and 02.
-- Safe to re-run (uses IF NOT EXISTS).

BEGIN;

ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "cohort_slug" text;
ALTER TABLE "password_reset_tokens" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;

CREATE TABLE IF NOT EXISTS "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"token_hash" text NOT NULL UNIQUE,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "user_sessions_user" ON "user_sessions" USING btree ("user_id");

CREATE TABLE IF NOT EXISTS "auth_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"email" text NOT NULL,
	"ip" text,
	"success" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "auth_attempts_email_time" ON "auth_attempts" USING btree ("email","created_at");
CREATE INDEX IF NOT EXISTS "auth_attempts_ip_time" ON "auth_attempts" USING btree ("ip","created_at");

COMMIT;

-- ------------------------------------------------------------------
-- Make yourself the super admin (run separately, AFTER you register
-- an account at /c/demo). Replace the email with yours:
--
--   UPDATE users SET platform_role = 'super_admin' WHERE email = 'you@example.org';
-- ------------------------------------------------------------------
