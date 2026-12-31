-- Recovered certification exam blueprints. Additive only: three nullable columns.
--   exam_details  what an authority says about an exam in words (break policy, document
--                 revision, exam formats, candidate instructions ...), by field name.
--                 State and origin of each one stay in template_field_records.
--   citations     what an imported value cites. No copy of the source exists, so this is
--                 not evidence (template_field_evidence) and never satisfies a review.
--   import_ref    the record a version was imported from, so a repeated import finds it.

ALTER TABLE certification_template_versions ADD COLUMN exam_details JSONB;
ALTER TABLE certification_template_versions ADD COLUMN import_ref TEXT;
ALTER TABLE template_field_records ADD COLUMN citations JSONB;

CREATE UNIQUE INDEX certification_template_versions_import_ref_key
  ON certification_template_versions (import_ref);

-- The same rule check_template_version_immutable applies to the other content columns.
CREATE FUNCTION check_template_exam_details_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.import_ref IS DISTINCT FROM OLD.import_ref THEN
    RAISE EXCEPTION 'certification_template_versions: the import reference never changes';
  END IF;
  IF OLD.status <> 'draft' AND NEW.exam_details IS DISTINCT FROM OLD.exam_details THEN
    RAISE EXCEPTION 'certification_template_versions: the exam details of a submitted version are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_template_versions_exam_details_chk
  BEFORE UPDATE ON certification_template_versions
  FOR EACH ROW EXECUTE FUNCTION check_template_exam_details_immutable();

CREATE FUNCTION check_template_citations_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.citations IS DISTINCT FROM OLD.citations
    AND template_version_status_of(NEW.template_version_id) <> 'draft'
  THEN
    RAISE EXCEPTION 'template_field_records: the citations of a submitted version are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER template_field_records_citations_chk
  BEFORE UPDATE ON template_field_records
  FOR EACH ROW EXECUTE FUNCTION check_template_citations_immutable();
