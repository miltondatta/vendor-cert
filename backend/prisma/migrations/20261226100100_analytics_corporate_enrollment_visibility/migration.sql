-- Milestone 15 Part B — `CorporateAnalyticsService.overview()` traverses
-- `examination_results -> examination_attempts -> enrollments ->
-- employee_training_assignments` via Prisma relation filters, which reads
-- the intermediate `enrollments` row directly (not only via EXISTS on the
-- attempt/result tables, which the prior migration already covers). Before
-- this, `enrollments_select` granted visibility only to the enrollment's
-- own candidate or the owning academy — a corporate session had no path to
-- it at all, which would have silently zeroed out the join. Additive, same
-- shape as the previous migration's two policies.
CREATE POLICY enrollments_corporate_select ON enrollments FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM employee_training_assignments eta
    WHERE eta.enrollment_id = enrollments.id
      AND eta.corporate_id = current_setting('app.current_corporate_id', true)
  )
);
