-- Milestone 10 §4.3 item 6 — "recalculate the final score after manual
-- evaluation is completed" extends to section-level marks too (brief
-- §4.6's own result snapshot includes "section-level marks"). The manual-
-- evaluation finalize step (`ManualEvaluationService.recomputeResultTotals`)
-- runs inside the ordinary tenant-scoped `app_user` transaction, the same
-- as every other Academy-staff write, so `result_sections` needs an
-- app_user write path too — this was append-only (SELECT-only for
-- app_user) in the original migration, written only by the worker. A new
-- trigger provides the real boundary (mirroring
-- `check_examination_result_immutable`): a section's marks may only be
-- (re)written while its parent result is still `pending_manual_evaluation`
-- — once the result finalizes, this table locks down exactly like
-- `examination_results` itself does.

-- Only UPDATE needs a grant/guard here: the initial rows are always
-- INSERTed once, by the worker (AdminPrismaService, already has INSERT).
GRANT UPDATE ON result_sections TO app_user;

-- Fires on UPDATE only — initial creation is always an INSERT (no "old"
-- row to compare), so only a later rewrite needs the parent-classification
-- check (an UPDATE while the result is already finalized is never
-- legitimate; the one real UPDATE path is the manual-evaluation finalize
-- step, which only ever runs while the parent is 'pending_manual_evaluation').
CREATE OR REPLACE FUNCTION check_result_section_writable()
RETURNS TRIGGER AS $$
DECLARE
  parent_classification result_classification;
BEGIN
  SELECT classification INTO parent_classification FROM examination_results WHERE id = NEW.result_id;
  IF parent_classification IS NOT NULL AND parent_classification <> 'pending_manual_evaluation' THEN
    RAISE EXCEPTION 'Result % is finalized and its section scores cannot be modified.', NEW.result_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_result_section_writable
BEFORE UPDATE ON result_sections
FOR EACH ROW EXECUTE FUNCTION check_result_section_writable();
