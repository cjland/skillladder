/**
 * SkillLadder database schema.
 *
 * Two halves:
 *  1. CONTENT (global, reusable): subjects → levels / topics → skills,
 *     plus questions and resources tagged to skills. Nothing here is
 *     Excel-specific, so a new subject (Claude, Teams, ...) is just data.
 *  2. TENANCY (siloed): organizations → cohorts → enrollments, groups,
 *     sessions, assessment attempts, feedback and events. Every tenant
 *     row carries cohort_id so data can be filtered (and later locked
 *     down with Postgres row-level security) per cohort.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  date,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = (name = "created_at") =>
  timestamp(name, { withTimezone: true }).notNull().defaultNow();

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const platformRole = pgEnum("platform_role", ["super_admin", "user"]);
export const enrollmentRole = pgEnum("enrollment_role", [
  "learner",
  "instructor",
  "org_admin",
]);
export const questionKind = pgEnum("question_kind", [
  "self_rating", // 1–5 confidence scale
  "multiple_choice", // knowledge check, one correct option
  "practical", // do a task in a workbook, enter the result
  "free_text", // open answer, not scored
  "multi_select", // pick any number of options (profile questions)
]);
export const questionUse = pgEnum("question_use", [
  "assessment", // placement + pre/post comparison
  "post_class", // QR survey after a session
  "both",
  "profile", // "about your work" questions, not tied to a skill, not scored
  "comfort", // quick self-ratings tied to a skill; their total sets the starting level
]);
export const attemptKind = pgEnum("attempt_kind", [
  "pre", // placement assessment
  "session", // after a class (QR)
  "post", // end of program
  "followup", // 30–60 days later
]);
export const resourceKind = pgEnum("resource_kind", [
  "video",
  "article",
  "file",
  "course",
]);
export const cohortStatus = pgEnum("cohort_status", [
  "draft",
  "registration",
  "active",
  "closed",
]);

/* ------------------------------------------------------------------ */
/* CONTENT (global)                                                    */
/* ------------------------------------------------------------------ */

export const subjects = pgTable("subjects", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(), // "Microsoft Excel", "Claude"
  description: text("description"),
  createdAt: createdAt(),
});

export const levels = pgTable(
  "levels",
  {
    id: id(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // Beginner / Intermediate / Advanced
    rank: integer("rank").notNull(), // 1, 2, 3 ...
  },
  (t) => [uniqueIndex("levels_subject_rank").on(t.subjectId, t.rank)],
);

export const topics = pgTable("topics", {
  id: id(),
  subjectId: uuid("subject_id")
    .notNull()
    .references(() => subjects.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // "Formatting", "Formulas", "Lookups"
  sort: integer("sort").notNull().default(0),
});

export const skills = pgTable(
  "skills",
  {
    id: id(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    levelId: uuid("level_id")
      .notNull()
      .references(() => levels.id),
    code: text("code").notNull(), // stable key, e.g. "excel.format.bold"
    name: text("name").notNull(),
    description: text("description"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("skills_subject_code").on(t.subjectId, t.code)],
);

export const questions = pgTable(
  "questions",
  {
    id: id(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").references(() => skills.id, {
      onDelete: "set null",
    }),
    kind: questionKind("kind").notNull(),
    use: questionUse("use").notNull().default("assessment"),
    prompt: text("prompt").notNull(),
    imageUrl: text("image_url"),
    // For practical questions: the expected answer to compare against.
    expectedAnswer: text("expected_answer"),
    // Optional mini spreadsheet shown with the question:
    // { "cols": ["A","B"], "rows": [["Name","Amount"],["Ana","25"]], "firstRow": 1, "highlight": "B2" }
    data: jsonb("data"),
    // Shown after answering (post-class reviews); not shown during placement.
    explanation: text("explanation"),
    // Editing a question creates a new version; old answers keep pointing
    // at the version they answered.
    version: integer("version").notNull().default(1),
    active: boolean("active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("questions_skill").on(t.skillId)],
);

export const questionOptions = pgTable("question_options", {
  id: id(),
  questionId: uuid("question_id")
    .notNull()
    .references(() => questions.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  isCorrect: boolean("is_correct").notNull().default(false),
  sort: integer("sort").notNull().default(0),
});

export const resources = pgTable("resources", {
  id: id(),
  skillId: uuid("skill_id")
    .notNull()
    .references(() => skills.id, { onDelete: "cascade" }),
  kind: resourceKind("kind").notNull().default("video"),
  title: text("title").notNull(),
  url: text("url").notNull(),
  minutes: integer("minutes"),
  sort: integer("sort").notNull().default(0),
});

/* ------------------------------------------------------------------ */
/* TENANCY (siloed per organization / cohort)                          */
/* ------------------------------------------------------------------ */

export const organizations = pgTable("organizations", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color").default("#1d4ed8"),
  accentColor: text("accent_color").default("#f59e0b"),
  createdAt: createdAt(),
});

export const cohorts = pgTable("cohorts", {
  id: id(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  subjectId: uuid("subject_id")
    .notNull()
    .references(() => subjects.id),
  // Public URL: /c/{slug}
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(), // "Excel Training – Spring 2027"
  status: cohortStatus("status").notNull().default("draft"),
  welcomeMessage: text("welcome_message"),
  // Text shown at registration about who can see results.
  visibilityNotice: text("visibility_notice"),
  // Show the suggested level ("Intermediate") on the learner's results page.
  showLevelToLearner: boolean("show_level_to_learner").notNull().default(false),
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
  createdAt: createdAt(),
});

/** Functional areas a learner picks at registration (configurable per cohort). */
export const jobFunctions = pgTable("job_functions", {
  id: id(),
  cohortId: uuid("cohort_id")
    .notNull()
    .references(() => cohorts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // "Finance / Grants", "Programs", ...
  sort: integer("sort").notNull().default(0),
});

/** One login per person; history follows them across cohorts. */
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(), // stored lower-cased
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  passwordHash: text("password_hash"), // legacy; sign-in now uses emailed codes
  platformRole: platformRole("platform_role").notNull().default("user"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  // Generated demo data ("sample records"); can be removed in one click from /admin/results.
  isSample: boolean("is_sample").notNull().default(false),
  createdAt: createdAt(),
});

/** One-time 6-digit sign-in codes sent by email. Only a hash of the code is stored. */
export const loginCodes = pgTable(
  "login_codes",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: timestamp("used_at", { withTimezone: true }),
    cohortSlug: text("cohort_slug"), // where they were signing in (for redirects); null = admin
    createdAt: createdAt(),
  },
  (t) => [index("login_codes_user_time").on(t.userId, t.createdAt)],
);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  // Cohort the request came from, so the reset page keeps that branding.
  cohortSlug: text("cohort_slug"),
  createdAt: createdAt(),
});

/** Signed-in sessions. The browser holds a random token; only its SHA-256 hash is stored. */
export const userSessions = pgTable(
  "user_sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("user_sessions_user").on(t.userId)],
);

/** Sign-in and reset attempts, for rate limiting and audit. */
export const authAttempts = pgTable(
  "auth_attempts",
  {
    id: id(),
    kind: text("kind").notNull(), // "login" | "reset_request"
    email: text("email").notNull(),
    ip: text("ip"),
    success: boolean("success").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("auth_attempts_email_time").on(t.email, t.createdAt),
    index("auth_attempts_ip_time").on(t.ip, t.createdAt),
  ],
);

export const classGroups = pgTable("class_groups", {
  id: id(),
  cohortId: uuid("cohort_id")
    .notNull()
    .references(() => cohorts.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // "Finance – Beginner"
  levelId: uuid("level_id").references(() => levels.id),
  jobFunctionId: uuid("job_function_id").references(() => jobFunctions.id),
  capacity: integer("capacity").default(15),
});

/** A person's membership in one cohort, with their profile for that cohort. */
export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    role: enrollmentRole("role").notNull().default("learner"),
    jobFunctionId: uuid("job_function_id").references(() => jobFunctions.id),
    title: text("title"),
    // Placement: suggested by the assessment, can be overridden by admin.
    suggestedLevelId: uuid("suggested_level_id").references(() => levels.id),
    placedLevelId: uuid("placed_level_id").references(() => levels.id),
    groupId: uuid("group_id").references(() => classGroups.id, {
      onDelete: "set null",
    }),
    // Learner acknowledged that the org admin can see their results.
    consentAt: timestamp("consent_at", { withTimezone: true }),
    // Invitations sent by an admin (null for people who signed up from the cohort link).
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    inviteSentAt: timestamp("invite_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("enrollments_user_cohort").on(t.userId, t.cohortId),
    index("enrollments_cohort").on(t.cohortId),
  ],
);

export const classSessions = pgTable("class_sessions", {
  id: id(),
  cohortId: uuid("cohort_id")
    .notNull()
    .references(() => cohorts.id, { onDelete: "cascade" }),
  groupId: uuid("group_id")
    .notNull()
    .references(() => classGroups.id, { onDelete: "cascade" }),
  number: integer("number").notNull(), // 1, 2, 3
  title: text("title"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  // Random token encoded in the post-class QR code.
  qrToken: text("qr_token").notNull().unique(),
});

/** Which skills a session covered — drives the post-class survey. */
export const sessionSkills = pgTable(
  "session_skills",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.skillId] })],
);

export const attendance = pgTable(
  "attendance",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id, { onDelete: "cascade" }),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    checkedInAt: createdAt("checked_in_at"),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.enrollmentId] })],
);

/** One sitting of an assessment or survey. */
export const attempts = pgTable(
  "attempts",
  {
    id: id(),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id, { onDelete: "cascade" }),
    kind: attemptKind("kind").notNull(),
    sessionId: uuid("session_id").references(() => classSessions.id),
    // Where the learner is: "profile", "level:1", "level:2", ... or "done".
    stage: text("stage"),
    // Scores per level and per skill, suggested level (written at each stage).
    result: jsonb("result"),
    startedAt: createdAt("started_at"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("attempts_enrollment").on(t.enrollmentId)],
);

export const responses = pgTable(
  "responses",
  {
    id: id(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
    // Copied from the question so skill reports don't need extra joins.
    skillId: uuid("skill_id").references(() => skills.id),
    optionId: uuid("option_id").references(() => questionOptions.id),
    optionIds: uuid("option_ids").array(), // multi_select answers
    ratingValue: integer("rating_value"), // 1–5 for self_rating
    textValue: text("text_value"),
    isCorrect: boolean("is_correct"),
    answeredAt: createdAt("answered_at"),
  },
  (t) => [uniqueIndex("responses_attempt_question").on(t.attemptId, t.questionId)],
);

/** Post-class feedback. enrollment_id is null when submitted anonymously. */
export const feedback = pgTable("feedback", {
  id: id(),
  cohortId: uuid("cohort_id")
    .notNull()
    .references(() => cohorts.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => classSessions.id, { onDelete: "cascade" }),
  enrollmentId: uuid("enrollment_id").references(() => enrollments.id, {
    onDelete: "set null",
  }),
  rating: integer("rating"), // 1–5 overall
  comment: text("comment"),
  nextClassRequest: text("next_class_request"),
  createdAt: createdAt(),
});

/**
 * Append-only activity log. Feeds progress timelines now and
 * gamification (badges, streaks, leaderboards) later.
 */
export const events = pgTable(
  "events",
  {
    id: id(),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    enrollmentId: uuid("enrollment_id").references(() => enrollments.id, {
      onDelete: "cascade",
    }),
    type: text("type").notNull(), // "registered", "assessment_completed", "resource_opened" ...
    skillId: uuid("skill_id").references(() => skills.id),
    data: jsonb("data"),
    createdAt: createdAt(),
  },
  (t) => [index("events_cohort_type").on(t.cohortId, t.type)],
);
