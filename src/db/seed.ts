/**
 * Seeds a starter Excel skill map and a demo organization/cohort.
 * Run with: npm run db:seed   (needs DATABASE_URL in .env.local)
 * Safe to re-run: skips if the "excel" subject already exists.
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "./index";

type SkillSeed = { code: string; name: string; level: 1 | 2 | 3 };

const EXCEL_MAP: Record<string, SkillSeed[]> = {
  "Workbook basics": [
    { code: "basics.cells", name: "Cells, rows, columns and ranges", level: 1 },
    { code: "basics.navigate", name: "Navigating sheets and workbooks", level: 1 },
    { code: "basics.save", name: "Saving, file types and sharing", level: 1 },
  ],
  Formatting: [
    { code: "format.text", name: "Bold, fonts, fill and borders", level: 1 },
    { code: "format.numbers", name: "Number, currency and date formats", level: 1 },
    { code: "format.conditional", name: "Conditional formatting", level: 2 },
  ],
  Formulas: [
    { code: "formulas.basic", name: "SUM, AVERAGE, MIN, MAX, COUNT", level: 1 },
    { code: "formulas.references", name: "Relative vs absolute references ($)", level: 2 },
    { code: "formulas.logic", name: "IF, AND, OR", level: 2 },
    { code: "formulas.lookup", name: "XLOOKUP / VLOOKUP", level: 3 },
    { code: "formulas.conditional_agg", name: "SUMIFS / COUNTIFS", level: 2 },
  ],
  "Working with data": [
    { code: "data.sort_filter", name: "Sort and filter", level: 1 },
    { code: "data.tables", name: "Excel Tables", level: 2 },
    { code: "data.pivot", name: "PivotTables", level: 3 },
    { code: "data.clean", name: "Cleaning data (TRIM, text to columns, remove duplicates)", level: 3 },
  ],
  Charts: [
    { code: "charts.basic", name: "Creating and formatting charts", level: 2 },
  ],
};

async function main() {
  const db = getDb();

  const existing = await db
    .select()
    .from(schema.subjects)
    .where(eq(schema.subjects.slug, "excel"));
  if (existing.length) {
    console.log("Seed already applied — skipping.");
    return;
  }

  const [excel] = await db
    .insert(schema.subjects)
    .values({ slug: "excel", name: "Microsoft Excel" })
    .returning();

  const levelRows = await db
    .insert(schema.levels)
    .values([
      { subjectId: excel.id, name: "Beginner", rank: 1 },
      { subjectId: excel.id, name: "Intermediate", rank: 2 },
      { subjectId: excel.id, name: "Advanced", rank: 3 },
    ])
    .returning();
  const levelByRank = Object.fromEntries(levelRows.map((l) => [l.rank, l.id]));

  let topicSort = 0;
  for (const [topicName, skillSeeds] of Object.entries(EXCEL_MAP)) {
    const [topic] = await db
      .insert(schema.topics)
      .values({ subjectId: excel.id, name: topicName, sort: topicSort++ })
      .returning();

    const skillRows = await db
      .insert(schema.skills)
      .values(
        skillSeeds.map((s, i) => ({
          subjectId: excel.id,
          topicId: topic.id,
          levelId: levelByRank[s.level],
          code: `excel.${s.code}`,
          name: s.name,
          sort: i,
        })),
      )
      .returning();

    // One self-rating question per skill, usable before and after class.
    await db.insert(schema.questions).values(
      skillRows.map((sk, i) => ({
        subjectId: excel.id,
        skillId: sk.id,
        kind: "self_rating" as const,
        use: "both" as const,
        prompt: `How confident are you with: ${sk.name}?`,
        sort: i,
      })),
    );
  }

  // A sample knowledge-check question.
  const [sumSkill] = await db
    .select()
    .from(schema.skills)
    .where(eq(schema.skills.code, "excel.formulas.basic"));
  const [q] = await db
    .insert(schema.questions)
    .values({
      subjectId: excel.id,
      skillId: sumSkill.id,
      kind: "multiple_choice",
      use: "both",
      prompt: "Cells B2:B5 contain 10, 20, 30 and 40. What does =SUM(B2:B5) return?",
    })
    .returning();
  await db.insert(schema.questionOptions).values([
    { questionId: q.id, label: "4", sort: 0 },
    { questionId: q.id, label: "25", sort: 1 },
    { questionId: q.id, label: "100", isCorrect: true, sort: 2 },
    { questionId: q.id, label: "An error", sort: 3 },
  ]);

  // Demo tenant.
  const [org] = await db
    .insert(schema.organizations)
    .values({
      slug: "demo-nonprofit",
      name: "Demo Nonprofit",
      primaryColor: "#0f766e",
      accentColor: "#f59e0b",
    })
    .returning();
  const [cohort] = await db
    .insert(schema.cohorts)
    .values({
      orgId: org.id,
      subjectId: excel.id,
      slug: "demo",
      name: "Excel Training – Demo Cohort",
      status: "registration",
      welcomeMessage:
        "Welcome! Create your profile, then take a short skills check so we can place you in the right class.",
      visibilityNotice:
        "Your organization's program administrators will be able to see your assessment results and progress.",
    })
    .returning();
  await db.insert(schema.jobFunctions).values(
    ["Finance / Grants", "Programs / Services", "Development / Fundraising", "Operations / Admin", "Other"].map(
      (name, i) => ({ cohortId: cohort.id, name, sort: i }),
    ),
  );

  console.log("Seeded Excel skill map and demo cohort at /c/demo");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
