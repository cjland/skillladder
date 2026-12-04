# SkillLadder

Skills assessment, class placement and progress tracking for cohort-based training.
Built first for Excel training at nonprofits, but subject-agnostic: Excel, Claude,
or any other tool is just a different skill map in the database.

**Stack:** Next.js (App Router) · Neon Postgres · Drizzle ORM · Tailwind · Vercel

## How it's organized

| URL | Who | What |
|---|---|---|
| `/` | Anyone | Generic page: "use the link your organization gave you" |
| `/c/{cohort-slug}` | Learners | Branded cohort page: register (signs you in) |
| `/c/{slug}/login`, `/forgot`, `/reset/{token}` | Learners | Sign in, forgot password, set new password |
| `/c/{slug}/join` | Existing users | Join another cohort with the same account |
| `/c/{slug}/me` | Learners | Learner home: progress steps and profile |
| `/admin`, `/admin/login` | Super admins | Admin console (role-protected) |

### Data model (`src/db/schema.ts`)

**Content (global, reusable)**
`subjects → levels, topics → skills`, with `questions` / `question_options` and
`resources` (videos, articles) tagged to skills. Every assessment item, class
session, post-class rating and resource points at a **skill**, so pre/post
progress lines up automatically.

**Tenancy (siloed)**
`organizations → cohorts → job_functions, class_groups, class_sessions`.
People have one `users` login and an `enrollments` row per cohort (role, job
function, title, suggested/placed level, group, consent). `attempts` /
`responses` hold assessment and survey answers; `attendance`, `feedback` and an
append-only `events` log support reporting and future gamification. Every
tenant table carries `cohort_id` so data can be filtered — and later locked
down with Postgres row-level security — per cohort.

## Database setup (Neon SQL Editor — no local tools needed)

1. Neon console → your project → **SQL Editor**.
2. Paste and run `setup/01-schema.sql` (creates all tables; run once on an empty database).
3. Paste and run `setup/02-seed.sql` (starter Excel skill map + `/c/demo` cohort; safe to re-run).
4. Paste and run `setup/03-auth.sql` (sign-in tables; safe to re-run, and upgrades databases created before sign-in existed).
5. Paste and run `setup/04-assessment.sql`, then `setup/05-question-bank.sql` (skills check; both safe to re-run).
6. Register at `/c/demo`, then make yourself an admin in the SQL Editor:
   `UPDATE users SET platform_role = 'super_admin' WHERE email = 'you@example.org';`
7. Check `https://<your-app>/api/health` — with `ERROR_MODE=on` it lists missing tables and row counts.

Later schema changes: `npm run db:push` from a machine with `DATABASE_URL` in `.env.local`
(or a new SQL file in `setup/`).

## Skills check (placement)

Learner flow: `/c/{slug}/assess` → `/assess/run` (one page per part) → `/assess/results`.

1. **About your work** (profile questions: Excel version, how often, what for, goals; not scored)
2. **Beginner**: self-rate each Beginner skill (1–5) + knowledge questions (with an "I'm not sure" choice)
3. **Intermediate**, then **Advanced**: only if the previous level was passed

Scoring (`src/lib/scoring.ts`, easy to tune): per skill/level `0.7 × knowledge + 0.3 × confidence`;
a level passes at ≥ 0.70 with ≥ 60% knowledge correct. Suggested level = first level not passed
(or the top level). Saved to `enrollments.suggested_level_id` and `attempts.result`.
Progress saves after each part, so learners can stop and resume. Answer options are shuffled per learner;
correct answers never reach the browser.

Results page shows strengths and "what we'll work on". The level name is shown to learners only when
`cohorts.show_level_to_learner` is true (off by default).

**Editing questions:** edit `setup/question-bank/excel.json`, run `npm run gen:questions` (validates: exactly one
correct answer, known skill codes, no duplicates), then run the regenerated `setup/05-question-bank.sql` in Neon.
New questions are added; existing prompts are skipped. Another subject (e.g. Claude) = another JSON file.

## Sign-in

- Email + password (scrypt hashes). Sessions are random tokens in an httpOnly cookie; the database stores only
  a SHA-256 hash (`user_sessions`), 30-day expiry.
- Rate limiting via `auth_attempts`: 8 failed sign-ins per email / 30 per IP in 15 minutes; 3 reset requests per email.
- Password reset links are single-use, expire in 60 minutes, and sign out other devices.
- Forgot-password gives the same answer whether or not the email exists.
- Email: see **Email (Amazon SES)** below. Until it's configured, with `ERROR_MODE=on` the reset link is shown on screen.
- Admin access = `users.platform_role = 'super_admin'`.

## Email (Amazon SES)

Vercel env vars (`SES_` prefix because Vercel reserves `AWS_*`):

| Variable | Example |
|---|---|
| `SES_REGION` | `us-east-2` (where your identities are verified) |
| `SES_ACCESS_KEY_ID` | IAM access key ID (mark Sensitive) |
| `SES_SECRET_ACCESS_KEY` | IAM secret (mark Sensitive) |
| `EMAIL_FROM` | `SkillLadder <no-reply@nssa.org>` — must be a verified identity or on a verified domain |

IAM: a dedicated user (`skillladder-ses-sender`, no console access) with only this policy:

```json
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": ["ses:SendEmail", "ses:SendRawEmail"], "Resource": "*" }] }
```

Test from **/admin → Email delivery → Send test email**. Failures show SES's error with a fix-it hint
(unverified address/sandbox, bad key, missing permission, wrong region). While the SES account is in the
sandbox, recipients must also be verified identities.

Resend is also supported (`RESEND_API_KEY` + `EMAIL_FROM`); SES wins if both are set.

## Error handling & ERROR_MODE

| `ERROR_MODE` | What users see | What you see |
|---|---|---|
| `on` | Yellow banner; error panels with code, message, **hint**, context, stack | `/api/health` shows env vars (set/missing — never values), DB latency, missing tables, row counts |
| unset / `off` | Friendly message + short **Error ID** | Search the Error ID in Vercel → Logs for the full JSON log line |

- `src/lib/errors.ts` — `AppError` (expected errors with a user message), `reportError()` (logs a structured
  line with an ID and returns safe info), and plain-English hints for common Postgres/Neon failures.
- Pages catch data errors and render `ErrorPanel` instead of crashing; server actions return errors in state
  and keep the user's form input.
- `app/error.tsx` / `global-error.tsx` catch anything unhandled; `instrumentation.ts` logs those with their digest.
- Home page shows a **Developer links** panel (health check, admin, every cohort URL from the database);
  add new routes to `STATIC_LINKS` in `src/components/dev-links.tsx` as they are built.
- Change `ERROR_MODE` in Vercel → Settings → Environment Variables, then **Redeploy**.
- **Turn it off before real learners use the site.**

## Getting started (local development)

```bash
npm install
cp .env.example .env.local     # add your Neon DATABASE_URL
npm run db:push                # create tables in Neon
npm run db:seed                # starter Excel skill map + demo cohort
npm run dev                    # http://localhost:3000/c/demo
# Using a plain local Postgres instead of Neon? Also set DATABASE_DRIVER=pg
```

| Script | Does |
|---|---|
| `db:push` | Sync schema to the database (fast, for early development) |
| `db:generate` / `db:migrate` | Versioned SQL migrations (use once real data exists) |
| `db:seed` | Seed Excel skills, sample questions, and the `/c/demo` cohort |
| `db:studio` | Browse the database in Drizzle Studio |

## Deploying

1. Import this repo in Vercel (framework: Next.js).
2. In the Vercel project → **Storage** → add **Neon**. This sets `DATABASE_URL`.
3. Run `npm run db:push` and `npm run db:seed` once against that database.
4. Add the `skillladder.app` domain when purchased.

## Roadmap

- [x] Schema: subjects/skills, orgs/cohorts, enrollments, assessments, sessions, feedback, events
- [x] Branded cohort page with registration (profile + consent)
- [x] Sign in, sessions, password reset (email via Resend once configured)
- [x] Skills check (profile questions, self-rating + knowledge checks, branching) → suggested level
- [ ] Admin: orgs, branding, cohorts, job functions
- [ ] Placement: groups by level × job function, manual overrides
- [ ] Sessions: schedule, skills covered, QR post-class survey, attendance
- [ ] Learner profile & progress charts; recommended resources per weak skill
- [ ] Org admin dashboard (cohort → group → person)
- [ ] Grant report export (PDF/CSV): reach, attendance, pre/post gain, satisfaction
- [ ] Follow-up survey (30–60 days), certificates
- [ ] Row-level security per cohort
- [ ] Gamification (badges, streaks, opt-in leaderboard)
