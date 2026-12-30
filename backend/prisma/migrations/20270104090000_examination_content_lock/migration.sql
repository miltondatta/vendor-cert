-- Phase 3A: examination content is locked from review onwards.
--
-- Triggers and trigger functions only: no table, column, type, grant, policy
-- or row is changed, and the Milestone 08 triggers stay as they are. Those
-- lock some columns, and only from publication on. This adds:
--   * the lock starts when a version is submitted for review, so nobody can
--     change what a reviewer is reading or has approved;
--   * it covers every column, also ones added later (such as negative
--     marking, the start date, and a future template snapshot);
--   * after publication only the end date and the enrolment deadline change;
--   * a version that was published never becomes editable again.
--
-- Rollback: see docs/PHASE_3A_DATABASE_CHANGE.md.

CREATE FUNCTION check_examination_version_locked()
RETURNS TRIGGER AS $$
DECLARE
  may_change TEXT[] := ARRAY['status', 'updated_at'];
BEGIN
  -- A version never moves to another examination, author or place in the history.
  IF (NEW.examination_id, NEW.author_id, NEW.version_number, NEW.previous_version_id)
     IS DISTINCT FROM
     (OLD.examination_id, OLD.author_id, OLD.version_number, OLD.previous_version_id) THEN
    RAISE EXCEPTION 'examination_versions: examination, author, number and previous version are immutable';
  END IF;

  IF OLD.status IN ('published', 'superseded', 'archived')
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NOT (OLD.status = 'published' AND NEW.status IN ('superseded', 'archived'))
     AND NOT (OLD.status = 'superseded' AND NEW.status = 'archived') THEN
    RAISE EXCEPTION 'examination_versions: a % version cannot become %', OLD.status, NEW.status;
  END IF;

  IF OLD.status IN ('draft', 'changes_requested') THEN
    RETURN NEW;
  ELSIF OLD.status = 'in_review' THEN
    may_change := may_change || ARRAY['reviewer_id'];
  ELSIF OLD.status = 'approved' AND NEW.status = 'published' THEN
    may_change := may_change || ARRAY['published_at', 'official_blueprint_snapshot'];
  ELSIF OLD.status = 'published' THEN
    may_change := may_change || ARRAY['availability_end', 'enrollment_deadline'];
  END IF;

  IF (to_jsonb(NEW) - may_change) IS DISTINCT FROM (to_jsonb(OLD) - may_change) THEN
    RAISE EXCEPTION 'examination_versions: the content of a % version is immutable', OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_versions_locked_chk
  BEFORE UPDATE ON examination_versions
  FOR EACH ROW EXECUTE FUNCTION check_examination_version_locked();

-- Sections, questions, draw rules and the scoring rule. Both the old and the
-- new version are checked, so a row cannot be moved out of a locked version.
-- Publication itself adds the questions its draw rules picked.
CREATE FUNCTION check_examination_content_locked()
RETURNS TRIGGER AS $$
DECLARE
  version_ids TEXT[] := ARRAY[]::TEXT[];
  locked examination_version_status;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    version_ids := version_ids || OLD.examination_version_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    version_ids := version_ids || NEW.examination_version_id;
  END IF;

  SELECT status INTO locked FROM examination_versions
    WHERE id = ANY (version_ids) AND status NOT IN ('draft', 'changes_requested')
    LIMIT 1;

  IF locked IS NOT NULL AND NOT (
    locked = 'approved' AND TG_OP = 'INSERT' AND TG_TABLE_NAME = 'examination_questions'
    AND to_jsonb(NEW) ->> 'selection_method' = 'rule_based'
  ) THEN
    RAISE EXCEPTION '%: the content of a % version is immutable', TG_TABLE_NAME, locked;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_sections_locked_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_sections
  FOR EACH ROW EXECUTE FUNCTION check_examination_content_locked();
CREATE TRIGGER examination_questions_locked_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_questions
  FOR EACH ROW EXECUTE FUNCTION check_examination_content_locked();
CREATE TRIGGER examination_question_pools_locked_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_question_pools
  FOR EACH ROW EXECUTE FUNCTION check_examination_content_locked();
CREATE TRIGGER examination_evaluation_rules_locked_chk
  BEFORE INSERT OR UPDATE OR DELETE ON examination_evaluation_rules
  FOR EACH ROW EXECUTE FUNCTION check_examination_content_locked();

-- The name, description and certification belong to the examination and are
-- part of what is reviewed and published.
CREATE FUNCTION check_examination_details_locked()
RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.academy_id, NEW.author_id) IS DISTINCT FROM (OLD.academy_id, OLD.author_id) THEN
    RAISE EXCEPTION 'examinations: the Academy and author are immutable';
  END IF;
  IF (NEW.name, NEW.code, NEW.description, NEW.certification_id, NEW.examination_type, NEW.language)
     IS DISTINCT FROM
     (OLD.name, OLD.code, OLD.description, OLD.certification_id, OLD.examination_type, OLD.language)
     AND EXISTS (
       SELECT 1 FROM examination_versions
       WHERE examination_id = OLD.id AND status IN ('in_review', 'approved', 'published')
     ) THEN
    RAISE EXCEPTION 'examinations: the details of an examination under review, approved or published are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examinations_details_locked_chk
  BEFORE UPDATE ON examinations
  FOR EACH ROW EXECUTE FUNCTION check_examination_details_locked();
