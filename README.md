# SkillLadder

Skills assessment, class placement and progress tracking for cohort-based training.
Built first for Excel training at nonprofits, but subject-agnostic: Excel, Claude,
or any other tool is just a different skill map in the database.

**Stack:** Next.js (App Router) · Neon Postgres · Drizzle ORM · Tailwind · Vercel

## How it's organized

| URL | Who | What |
|---|---|---|
| `/` | Anyone | Generic page: "use the link your organization gave you" |
| `/c/{cohort-slug}` | Learners | Branded cohort page: register, sign in, assessments, progress |
| `/admin` | Super admin / org admins | Manage orgs, cohorts, content, groups, reports *(placeholder; protected before it shows data)* |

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

## Getting started

```bash
npm install
cp .env.example .env.local     # add your Neon DATABASE_URL
npm run db:push                # create tables in Neon
npm run db:seed                # starter Excel skill map + demo cohort
npm run dev                    # http://localhost:3000/c/demo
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
- [ ] Sign in, sessions, password reset by email
- [ ] Skills assessment (self-rating + knowledge checks, branching) → suggested level
- [ ] Admin: orgs, branding, cohorts, job functions
- [ ] Placement: groups by level × job function, manual overrides
- [ ] Sessions: schedule, skills covered, QR post-class survey, attendance
- [ ] Learner profile & progress charts; recommended resources per weak skill
- [ ] Org admin dashboard (cohort → group → person)
- [ ] Grant report export (PDF/CSV): reach, attendance, pre/post gain, satisfaction
- [ ] Follow-up survey (30–60 days), certificates
- [ ] Row-level security per cohort
- [ ] Gamification (badges, streaks, opt-in leaderboard)
