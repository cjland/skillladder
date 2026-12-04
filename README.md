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
| `/c/{slug}/login` | Learners | Sign in with an emailed 6-digit code (`?email=` pre-fills it, used by invites) |
| `/c/{slug}/join` | Existing / invited users | Join another cohort, or finish an invited profile (job function + consent) |
| `/c/{slug}/me` | Learners | Learner home: progress steps and profile |
| `/admin`, `/admin/login` | Super admins | Admin console (role-protected, code sign-in) |
| `/admin/cohorts` | Super Admins | Create cohorts (new or existing organization, brand color, logo, link, job functions), change status |
| `/admin/people` | Super Admins | Add people (one or a pasted list), email invites, see status, resend |
| `/admin/people/{id}` | Super Admins | Make/remove Super Admin, cohort role, assessment details, reset assessment, remove from cohort, delete person |
| `/admin/admins` | Super Admins | **Admin** tab: list, add and remove Super Admins; email delivery test |
| `/admin/questions` | Super Admins | Every question (part, level, skill, options with the correct one, answer stats) and which cohorts use it |
| `/admin/results` | Super Admins | Dashboard, every learner's scores, CSV export, sample records |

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
5. Paste and run `setup/04-assessment.sql`, then `setup/06-adaptive.sql`, then `setup/question-bank.sql`
   (Skills Assessment; all safe to re-run). Re-run `question-bank.sql` whenever the questions change.
   Then run `setup/07-codes-invites.sql` (email-code sign-in and invitations) and `setup/08-sample-records.sql`.
6. Register at `/c/demo`, then make yourself an admin in the SQL Editor:
   `UPDATE users SET platform_role = 'super_admin' WHERE email = 'you@example.org';`
7. Check `https://<your-app>/api/health` — with `ERROR_MODE=on` it lists missing tables and row counts.

Later schema changes: `npm run db:push` from a machine with `DATABASE_URL` in `.env.local`
(or a new SQL file in `setup/`).

## Skills Assessment (placement)

Learner flow: `/c/{slug}/assess` → `/assess/run` → `/assess/results`. Three parts:

1. **Getting started** — used Excel before? how often? Mac or PC? what for? one goal (not scored)
2. **Your comfort level** — 6 areas scored 0–4 (Never done it = 0 … Could teach it = 4), each tied to a skill/level.
   The total (0–24) sets where questions start: **0–8 → Beginner, 9–17 → Intermediate, 18–24 → Advanced**.
   (Stored as 1–5 in `responses.rating_value`; points = value − 1.)
3. **Scenario questions, one at a time** ("If you were asked to…"), each tied to a skill and level:
   - after 4 questions in a level: **3+ right → move up**, **0–1 right → move down**, **2 right → 2 more** (4 of 6 to pass)
   - **placement = the lowest level not passed** (or the top level if every level tried was passed)
   - most people answer 8–14 questions; "I'm not sure" counts as not right

Rules live in `src/lib/scoring.ts` (`ADAPTIVE`), tested in isolation. Progress saves after every answer
(resume any time); options are shuffled per learner; correct answers never reach the browser; questions
rotate through skills so one person doesn't get two questions on the same skill in a row.
Results: strengths (skills answered right) and "what we'll work on" (the placement level's skills plus any
missed skills below it). The level name is shown to learners only if `cohorts.show_level_to_learner` is on.
With `ERROR_MODE=on`, the results page also shows a **test-mode section** (hidden from learners): suggested
class, comfort total, starting level, pass/fail per level, every scenario question with their answer and the
correct one, comfort and getting-started answers, and a draft 3-class content plan (missed skills first, quick
review of lower-level misses, practice files matched to what they use Excel for, instructor notes). Content rules
live in `src/lib/test-insights.ts`; they'll later be driven by cohort-wide results. There's also a
**Retake my assessment** button for testing.

**Editing questions:** edit `setup/question-bank/excel.json` (sections: `profile`, `comfort`, `knowledge`),
run `npm run gen:questions` (validates: exactly one correct answer, known skill codes, no duplicates), then run
`setup/question-bank.sql` in Neon. Questions are matched by prompt: new prompts are added, removed ones are
retired (never deleted, so past answers stay intact). Another subject (e.g. Claude) = another JSON file.

## Sign-in (no passwords)

- Everyone signs in with their email and a **6-digit code** sent by email (`src/lib/login-codes.ts`).
  Codes expire in 10 minutes, are single-use, allow 5 tries each, and only a hash is stored.
- Rate limits (`auth_attempts`): 5 code requests per email / 30 per IP, and 10 wrong codes per email /
  50 per IP, per 15 minutes.
- Self-registration on a cohort link asks for name, email, job function, title and consent, then confirms
  the email with a code. Learner sign-in tells people when an email isn't registered (with a link to create a
  profile); admin sign-in never reveals whether an email exists.
- Sessions: random token in an httpOnly cookie, SHA-256 hash in `user_sessions`, 30 days.
- With `ERROR_MODE=on`, if an email can't be sent the code is shown on screen so you can still test.
- Admin access = `users.platform_role = 'super_admin'`.

## Invitations

`/admin/people`: choose a cohort, role (learner / instructor / org admin) and optional job function, then
**add one person** or **paste a list** (one per line: `First, Last, email`, tab-separated from Excel, or
`First Last <email>`; up to 200 at a time). Each person gets an account (reused if they already have one)
and an enrollment, and, if ticked, an invite email linking to `/c/{slug}/login?email=…`. On first sign-in they
confirm their job function and the privacy notice, then land on their home page with **Start the assessment**.
The list shows status (Invited → Signed in → Profile done → Assessment in progress → Assessment done · level)
with **Resend invite** for anyone who hasn't finished signing up.

## Super Admins, people and results

- **Super Admin** (`users.platform_role = 'super_admin'`) manages the full system. Any Super Admin can make
  someone else a Super Admin from their person page. Super Admins can't be deleted, can't remove their own
  access, and there must always be at least one.
- Cohort roles: **Learner** and **Organization admin** (Instructor is retired for now; existing values still show).
- **Person page:** assessment details (every question, scores, comfort, placement path, suggested content),
  reset assessment, remove from a cohort (deletes their answers there), delete person (non-admins only;
  removes everything). Destructive actions need an "I'm sure" tick.
- **Results** (`src/lib/results.ts`): learners / assessed / in progress / not started, average questions and
  comfort, placement counts, **placement × job function** grid (the starting point for forming classes),
  skills missed most, average comfort per area, getting-started answers, goals, and a table of every learner
  (right/asked per level, placement). **Download CSV** exports everything, including per-skill right/asked.
- **Sample records** (`src/lib/samples.ts`): adds realistic fake learners (`users.is_sample`) who go through the
  real adaptive engine with simulated answers (about 40% beginner / 40% intermediate / 20% advanced ability;
  most finished, some in progress or not started). Labeled "Sample" everywhere; can be hidden on Results;
  **Remove all sample records** deletes them and their data in one step.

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
- [x] Sign in with emailed codes (no passwords), sessions, rate limits
- [x] Admin invitations: one or many, invite emails, status list, resend
- [x] Skills Assessment: getting started, comfort check, adaptive scenario questions → suggested level
- [x] Admin: cohorts + organizations (branding, link, job functions, status)
- [x] People management: Super Admins, roles, reset/remove/delete, assessment details
- [x] Results dashboard, full data table, CSV export, sample records
- [ ] Placement: groups by level × job function, manual overrides
- [ ] Sessions: schedule, skills covered, QR post-class survey, attendance
- [ ] Learner profile & progress charts; recommended resources per weak skill
- [ ] Org admin dashboard (cohort → group → person)
- [ ] Grant report export (PDF/CSV): reach, attendance, pre/post gain, satisfaction
- [ ] Follow-up survey (30–60 days), certificates
- [ ] Row-level security per cohort
- [ ] Gamification (badges, streaks, opt-in leaderboard)
