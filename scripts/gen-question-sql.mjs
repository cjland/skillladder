#!/usr/bin/env node
/**
 * Builds setup/05-question-bank.sql from setup/question-bank/*.json.
 * Run: npm run gen:questions
 *
 * The SQL is safe to re-run: a question is only inserted if the same
 * subject doesn't already have a question with the same prompt.
 * Validates the bank first (one correct answer, known skill codes, etc.).
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bankDir = join(root, "setup", "question-bank");
const outFile = join(root, "setup", "question-bank.sql");

const q = (s) => (s === null || s === undefined ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);
const errors = [];

function validate(bank, file) {
  const seen = new Set();
  for (const [i, p] of (bank.profile ?? []).entries()) {
    const where = `${file} profile[${i}]`;
    if (!["multiple_choice", "multi_select", "free_text"].includes(p.kind)) errors.push(`${where}: bad kind ${p.kind}`);
    if (!p.prompt) errors.push(`${where}: missing prompt`);
    if (p.kind !== "free_text" && !(p.options?.length >= 2)) errors.push(`${where}: needs 2+ options`);
    if (seen.has(p.prompt)) errors.push(`${where}: duplicate prompt`);
    seen.add(p.prompt);
  }
  for (const [i, c] of (bank.comfort ?? []).entries()) {
    const where = `${file} comfort[${i}]`;
    if (!c.skill || !c.skill.startsWith(`${bank.subject}.`)) errors.push(`${where}: skill must start with "${bank.subject}."`);
    if (!c.prompt) errors.push(`${where}: missing prompt`);
    if (seen.has(c.prompt)) errors.push(`${where}: duplicate prompt`);
    seen.add(c.prompt);
  }
  for (const [i, k] of (bank.knowledge ?? []).entries()) {
    const where = `${file} knowledge[${i}] "${(k.prompt ?? "").slice(0, 40)}"`;
    if (!k.skill || !k.skill.startsWith(`${bank.subject}.`)) errors.push(`${where}: skill must start with "${bank.subject}."`);
    if (!k.prompt) errors.push(`${where}: missing prompt`);
    if (!(k.options?.length >= 2)) errors.push(`${where}: needs 2+ options`);
    const correct = (k.options ?? []).filter((o) => o.correct).length;
    if (correct !== 1) errors.push(`${where}: needs exactly 1 correct option (has ${correct})`);
    const labels = new Set((k.options ?? []).map((o) => o.label));
    if (labels.size !== (k.options ?? []).length) errors.push(`${where}: duplicate option labels`);
    if (k.data && (!Array.isArray(k.data.cols) || !Array.isArray(k.data.rows))) errors.push(`${where}: data needs cols[] and rows[]`);
    if (seen.has(k.prompt)) errors.push(`${where}: duplicate prompt`);
    seen.add(k.prompt);
  }
}

function insertQuestion({ subject, skill, kind, use, prompt, data, explanation, sort, options }) {
  const skillJoin = skill
    ? `JOIN skills sk ON sk.subject_id = s.id AND sk.code = ${q(skill)}`
    : "";
  const skillId = skill ? "sk.id" : "NULL::uuid";
  const insertQ = `INSERT INTO questions (subject_id, skill_id, kind, "use", prompt, data, explanation, sort)
  SELECT s.id, ${skillId}, ${q(kind)}, ${q(use)}, ${q(prompt)}, ${data ? `${q(JSON.stringify(data))}::jsonb` : "NULL"}, ${q(explanation)}, ${sort}
  FROM subjects s ${skillJoin}
  WHERE s.slug = ${q(subject)}
    AND NOT EXISTS (SELECT 1 FROM questions x WHERE x.subject_id = s.id AND x.prompt = ${q(prompt)})
  RETURNING id`;
  if (!options?.length) return `${insertQ};`;
  const values = options
    .map((o, i) => `(${q(o.label)}, ${o.correct ? "true" : "false"}, ${i})`)
    .join(",\n    ");
  return `WITH q AS (
  ${insertQ}
)
INSERT INTO question_options (question_id, label, is_correct, sort)
SELECT q.id, v.label, v.is_correct, v.sort
FROM q, (VALUES
    ${values}
  ) AS v(label, is_correct, sort);`;
}

const files = readdirSync(bankDir).filter((f) => f.endsWith(".json")).sort();
const parts = [];
const syncParts = [];
let total = 0;
for (const file of files) {
  const bank = JSON.parse(readFileSync(join(bankDir, file), "utf8"));
  validate(bank, file);
  parts.push(`-- ===== ${file}: subject "${bank.subject}" =====`);
  const prompts = [
    ...(bank.profile ?? []).map((p) => p.prompt),
    ...(bank.comfort ?? []).map((c) => c.prompt),
    ...(bank.knowledge ?? []).map((k) => k.prompt),
  ];
  // Keep display order in sync for questions that already existed.
  const sorted = [
    ...(bank.profile ?? []).map((p, i) => [p.prompt, i]),
    ...(bank.comfort ?? []).map((c, i) => [c.prompt, 50 + i]),
    ...(bank.knowledge ?? []).map((k, i) => [k.prompt, 100 + i]),
  ];
  syncParts.push(
    `-- Keep display order in sync.\n` +
      sorted
        .map(([prompt, sort]) => `UPDATE questions SET sort = ${sort} WHERE prompt = ${q(prompt)} AND subject_id = (SELECT id FROM subjects WHERE slug = ${q(bank.subject)});`)
        .join("\n"),
  );
  syncParts.push(`-- Retire ${bank.subject} questions that are no longer in the bank (answers are kept), re-enable the rest.
UPDATE questions SET active = (prompt IN (${prompts.map(q).join(", ")}))
WHERE subject_id = (SELECT id FROM subjects WHERE slug = ${q(bank.subject)});`);
  (bank.profile ?? []).forEach((p, i) => {
    parts.push(`-- profile: ${p.prompt}`);
    parts.push(
      insertQuestion({
        subject: bank.subject, skill: null, kind: p.kind, use: "profile", prompt: p.prompt,
        data: null, explanation: null, sort: i,
        options: (p.options ?? []).map((label) => ({ label })),
      }),
    );
    total++;
  });
  (bank.comfort ?? []).forEach((c, i) => {
    parts.push(`-- comfort: ${c.prompt}`);
    parts.push(
      insertQuestion({
        subject: bank.subject, skill: c.skill, kind: "self_rating", use: "comfort", prompt: c.prompt,
        data: null, explanation: null, sort: 50 + i, options: [],
      }),
    );
    total++;
  });
  (bank.knowledge ?? []).forEach((k, i) => {
    parts.push(`-- ${k.skill}: ${k.prompt}`);
    parts.push(
      insertQuestion({
        subject: bank.subject, skill: k.skill, kind: "multiple_choice", use: "both", prompt: k.prompt,
        data: k.data ?? null, explanation: k.explanation ?? null, sort: 100 + i, options: k.options,
      }),
    );
    total++;
  });
}

if (errors.length) {
  console.error("Question bank has problems:\n- " + errors.join("\n- "));
  process.exit(1);
}

const sql = `-- SkillLadder: question bank (GENERATED by scripts/gen-question-sql.mjs — edit setup/question-bank/*.json instead).
-- Paste into the Neon SQL Editor and click Run whenever the question bank changes.
-- Safe to re-run: questions that already exist (same prompt) are skipped; questions removed
-- from the bank are retired (set inactive), never deleted, so past answers stay intact.
-- ${total} questions.

BEGIN;

${parts.join("\n\n")}

${syncParts.join("\n\n")}

COMMIT;
`;
writeFileSync(outFile, sql);
console.log(`Wrote ${outFile} (${total} questions)`);
