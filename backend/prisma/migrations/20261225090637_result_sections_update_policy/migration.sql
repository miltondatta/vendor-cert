-- Fixes a gap in the immediately preceding migration
-- (`20261225085123_result_sections_manual_finalize_update`): it granted
-- UPDATE on `result_sections` to app_user and added the
-- classification-gated trigger, but never added an RLS policy permitting
-- the UPDATE itself. With FORCE ROW LEVEL SECURITY and only a `FOR
-- SELECT` policy defined, app_user's UPDATE command finds zero
-- candidate rows (Postgres requires an applicable policy to locate rows
-- for UPDATE, independent of the GRANT) — caught by
-- `evaluation-tenant-isolation.spec.ts`'s manual-finalize trigger tests.
CREATE POLICY result_sections_update ON result_sections FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_sections.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_sections.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
);
