-- Phase 3A completion: which official template version an examination version
-- was created from, with a permanent copy of it.
--
-- One new table; no existing table, column, trigger, policy, grant or row is
-- changed. A row is written once, together with its examination version, and
-- is never changed or deleted by any account.
--
-- Rollback: see docs/PHASE_3A_TEMPLATE_INTEGRATION_COMPLETION_REPORT.md.

-- CreateTable
CREATE TABLE "examination_template_sources" (
    "examination_version_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "template_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_template_sources_pkey" PRIMARY KEY ("examination_version_id")
);

-- CreateIndex
CREATE INDEX "examination_template_sources_template_id_idx" ON "examination_template_sources"("template_id");
CREATE INDEX "examination_template_sources_template_version_id_idx" ON "examination_template_sources"("template_version_id");

-- AddForeignKey
ALTER TABLE "examination_template_sources" ADD CONSTRAINT "examination_template_sources_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examination_template_sources" ADD CONSTRAINT "examination_template_sources_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "certification_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examination_template_sources" ADD CONSTRAINT "examination_template_sources_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- What may be linked. Effective dates and the state of the exam are checked by
-- the application, which can explain them.
CREATE FUNCTION check_examination_template_source()
RETURNS TRIGGER AS $$
DECLARE
  v_examination_id TEXT;
  v_exam_status examination_version_status;
  v_exam_certification TEXT;
  v_template_id TEXT;
  v_status template_version_status;
  v_kind certification_template_kind;
  v_certification TEXT;
BEGIN
  SELECT ev.examination_id, ev.status, e.certification_id
    INTO v_examination_id, v_exam_status, v_exam_certification
    FROM examination_versions ev JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = NEW.examination_version_id;
  SELECT tv.template_id, tv.status, t.kind, t.certification_id
    INTO v_template_id, v_status, v_kind, v_certification
    FROM certification_template_versions tv JOIN certification_templates t ON t.id = tv.template_id
    WHERE tv.id = NEW.template_version_id;

  IF v_exam_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'examination_template_sources: a template is linked only when a draft is created';
  END IF;
  IF v_template_id IS DISTINCT FROM NEW.template_id THEN
    RAISE EXCEPTION 'examination_template_sources: the version does not belong to this template';
  END IF;
  IF v_kind IS DISTINCT FROM 'official' THEN
    RAISE EXCEPTION 'examination_template_sources: only an official template can be linked';
  END IF;
  IF v_certification IS DISTINCT FROM v_exam_certification THEN
    RAISE EXCEPTION 'examination_template_sources: the template is for another certification';
  END IF;
  IF NEW.template_snapshot ->> 'id' IS DISTINCT FROM NEW.template_id
    OR NEW.template_snapshot -> 'version' ->> 'id' IS DISTINCT FROM NEW.template_version_id THEN
    RAISE EXCEPTION 'examination_template_sources: the snapshot is of another version';
  END IF;

  -- A further version of the same examination keeps the template it came from,
  -- unchanged, even after that template version was replaced or withdrawn.
  IF v_status IS DISTINCT FROM 'published' AND NOT EXISTS (
    SELECT 1 FROM examination_template_sources s
    JOIN examination_versions ev ON ev.id = s.examination_version_id
    WHERE ev.examination_id = v_examination_id
      AND s.template_version_id = NEW.template_version_id
      AND s.template_snapshot = NEW.template_snapshot
  ) THEN
    RAISE EXCEPTION 'examination_template_sources: only a published template version can be selected';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_template_sources_eligible_chk
  BEFORE INSERT ON examination_template_sources
  FOR EACH ROW EXECUTE FUNCTION check_examination_template_source();

CREATE FUNCTION refuse_examination_template_source_change()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'examination_template_sources: the template of an examination is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER examination_template_sources_immutable_chk
  BEFORE UPDATE OR DELETE ON examination_template_sources
  FOR EACH ROW EXECUTE FUNCTION refuse_examination_template_source_change();

GRANT SELECT, INSERT ON examination_template_sources TO app_user, app_admin;
REVOKE UPDATE, DELETE, TRUNCATE ON examination_template_sources FROM app_user, app_admin, PUBLIC;

-- The Academy that owns the examination, and nobody else.
ALTER TABLE examination_template_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_template_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY examination_template_sources_tenant_isolation ON examination_template_sources FOR ALL USING (
  EXISTS (
    SELECT 1 FROM examination_versions ev
    JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = examination_template_sources.examination_version_id
      AND e.academy_id = current_setting('app.current_academy_id', true)
  )
);
