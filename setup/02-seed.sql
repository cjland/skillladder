-- SkillLadder: starter data (step 2 of 2).
-- Paste into the Neon SQL Editor and click Run, after 01-schema.sql.
-- Creates: Excel subject, 3 levels, 5 topics, 16 skills, a self-rating
-- question per skill, one sample knowledge-check question, and a demo
-- organization + cohort reachable at /c/demo.
-- Safe to re-run: does nothing if the "excel" subject already exists.

DO $$
DECLARE
  v_subject uuid;
  v_l1 uuid; v_l2 uuid; v_l3 uuid;
  v_topic uuid;
  v_q uuid;
  v_org uuid;
  v_cohort uuid;
  r record;
BEGIN
  IF EXISTS (SELECT 1 FROM subjects WHERE slug = 'excel') THEN
    RAISE NOTICE 'Seed already applied - skipping.';
    RETURN;
  END IF;

  INSERT INTO subjects (slug, name) VALUES ('excel', 'Microsoft Excel') RETURNING id INTO v_subject;

  INSERT INTO levels (subject_id, name, rank) VALUES (v_subject, 'Beginner', 1) RETURNING id INTO v_l1;
  INSERT INTO levels (subject_id, name, rank) VALUES (v_subject, 'Intermediate', 2) RETURNING id INTO v_l2;
  INSERT INTO levels (subject_id, name, rank) VALUES (v_subject, 'Advanced', 3) RETURNING id INTO v_l3;

  -- topic_sort | topic | skill_sort | code | skill name | level rank
  FOR r IN
    SELECT * FROM (VALUES
      (0, 'Workbook basics',   0, 'basics.cells',                'Cells, rows, columns and ranges', 1),
      (0, 'Workbook basics',   1, 'basics.navigate',             'Navigating sheets and workbooks', 1),
      (0, 'Workbook basics',   2, 'basics.save',                 'Saving, file types and sharing', 1),
      (1, 'Formatting',        0, 'format.text',                 'Bold, fonts, fill and borders', 1),
      (1, 'Formatting',        1, 'format.numbers',              'Number, currency and date formats', 1),
      (1, 'Formatting',        2, 'format.conditional',          'Conditional formatting', 2),
      (2, 'Formulas',          0, 'formulas.basic',              'SUM, AVERAGE, MIN, MAX, COUNT', 1),
      (2, 'Formulas',          1, 'formulas.references',         'Relative vs absolute references ($)', 2),
      (2, 'Formulas',          2, 'formulas.logic',              'IF, AND, OR', 2),
      (2, 'Formulas',          3, 'formulas.lookup',             'XLOOKUP / VLOOKUP', 3),
      (2, 'Formulas',          4, 'formulas.conditional_agg',    'SUMIFS / COUNTIFS', 2),
      (3, 'Working with data', 0, 'data.sort_filter',            'Sort and filter', 1),
      (3, 'Working with data', 1, 'data.tables',                 'Excel Tables', 2),
      (3, 'Working with data', 2, 'data.pivot',                  'PivotTables', 3),
      (3, 'Working with data', 3, 'data.clean',                  'Cleaning data (TRIM, text to columns, remove duplicates)', 3),
      (4, 'Charts',            0, 'charts.basic',                'Creating and formatting charts', 2)
    ) AS t(topic_sort, topic, skill_sort, code, skill_name, lvl)
    ORDER BY topic_sort, skill_sort
  LOOP
    SELECT id INTO v_topic FROM topics WHERE subject_id = v_subject AND name = r.topic;
    IF v_topic IS NULL THEN
      INSERT INTO topics (subject_id, name, sort) VALUES (v_subject, r.topic, r.topic_sort) RETURNING id INTO v_topic;
    END IF;

    WITH s AS (
      INSERT INTO skills (subject_id, topic_id, level_id, code, name, sort)
      VALUES (
        v_subject, v_topic,
        CASE r.lvl WHEN 1 THEN v_l1 WHEN 2 THEN v_l2 ELSE v_l3 END,
        'excel.' || r.code, r.skill_name, r.skill_sort
      )
      RETURNING id, name, sort
    )
    INSERT INTO questions (subject_id, skill_id, kind, use, prompt, sort)
    SELECT v_subject, s.id, 'self_rating', 'both', 'How confident are you with: ' || s.name || '?', s.sort
    FROM s;

    v_topic := NULL;
  END LOOP;

  -- Sample knowledge-check question
  INSERT INTO questions (subject_id, skill_id, kind, use, prompt)
  SELECT v_subject, id, 'multiple_choice', 'both',
         'Cells B2:B5 contain 10, 20, 30 and 40. What does =SUM(B2:B5) return?'
  FROM skills WHERE subject_id = v_subject AND code = 'excel.formulas.basic'
  RETURNING id INTO v_q;

  INSERT INTO question_options (question_id, label, is_correct, sort) VALUES
    (v_q, '4', false, 0),
    (v_q, '25', false, 1),
    (v_q, '100', true, 2),
    (v_q, 'An error', false, 3);

  -- Demo tenant
  INSERT INTO organizations (slug, name, primary_color, accent_color)
  VALUES ('demo-nonprofit', 'Demo Nonprofit', '#0f766e', '#f59e0b')
  RETURNING id INTO v_org;

  INSERT INTO cohorts (org_id, subject_id, slug, name, status, welcome_message, visibility_notice)
  VALUES (
    v_org, v_subject, 'demo', 'Excel Training – Demo Cohort', 'registration',
    'Welcome! Create your profile, then take a short skills check so we can place you in the right class.',
    'Your organization''s program administrators will be able to see your assessment results and progress.'
  )
  RETURNING id INTO v_cohort;

  INSERT INTO job_functions (cohort_id, name, sort) VALUES
    (v_cohort, 'Finance / Grants', 0),
    (v_cohort, 'Programs / Services', 1),
    (v_cohort, 'Development / Fundraising', 2),
    (v_cohort, 'Operations / Admin', 3),
    (v_cohort, 'Other', 4);

  RAISE NOTICE 'Seeded Excel skill map and demo cohort at /c/demo';
END $$;
