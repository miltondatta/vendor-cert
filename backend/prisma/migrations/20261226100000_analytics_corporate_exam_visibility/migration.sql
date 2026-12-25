-- Milestone 15 Part B — Corporate Analytics (brief §11: "Examination
-- participation. Average examination performance. Pass/fail distribution.").
--
-- Before this migration, `examination_attempts`/`examination_results` grant
-- SELECT only to the attempt's own candidate or the owning academy
-- (Milestones 09/10) — a corporate buyer whose employees sit those exams
-- had no RLS path to read the outcome at all, even in aggregate. This adds
-- one narrowly-scoped, additive SELECT policy per table: a row is visible
-- to a corporate session only when it is reachable via that corporate's
-- own `employee_training_assignments` row (itself already RLS-scoped to
-- `app.current_corporate_id`) through its `enrollment_id`. Postgres
-- combines multiple permissive policies for the same command with OR, so
-- this strictly adds a visibility path and narrows nothing already granted
-- to a candidate or an academy.
CREATE POLICY examination_attempts_corporate_select ON examination_attempts FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM employee_training_assignments eta
    WHERE eta.enrollment_id = examination_attempts.enrollment_id
      AND eta.corporate_id = current_setting('app.current_corporate_id', true)
  )
);

CREATE POLICY examination_results_corporate_select ON examination_results FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts ea
    JOIN employee_training_assignments eta ON eta.enrollment_id = ea.enrollment_id
    WHERE ea.id = examination_results.attempt_id
      AND eta.corporate_id = current_setting('app.current_corporate_id', true)
  )
);
