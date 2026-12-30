-- Phase 3B: Academies write their own certification templates (custom, or
-- adapted from an official version) and create examinations from them.
--
-- No new table. One nullable column is added; no column, constraint, policy,
-- trigger or row that exists is changed or removed. One existing function,
-- check_examination_template_source (20270105090000), is replaced: for an
-- official template it checks what it checked before.
--
-- Rollback: see docs/PHASE_3B_COMPLETION_REPORT.md.

-- ---------------------------------------------------------------------------
-- 1. The official version behind an examination made from an adapted template.
--    template_id/template_version_id name the Academy's own version then. NULL
--    for a custom template, and for an examination made directly from an
--    official template, where template_version_id already is the official one.
-- ---------------------------------------------------------------------------

ALTER TABLE "examination_template_sources" ADD COLUMN "official_template_version_id" TEXT;
CREATE INDEX "examination_template_sources_official_template_version_id_idx" ON "examination_template_sources"("official_template_version_id");
ALTER TABLE "examination_template_sources" ADD CONSTRAINT "examination_template_sources_official_template_version_id_fkey" FOREIGN KEY ("official_template_version_id") REFERENCES "certification_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The notices look for the templates that were adapted from an official version.
CREATE INDEX "certification_template_versions_copied_from_version_id_idx" ON "certification_template_versions"("copied_from_version_id");

-- ---------------------------------------------------------------------------
-- 2. Owner, kind and certification of a template never change. An Academy
--    template is for a certification the Academy may use.
-- ---------------------------------------------------------------------------

CREATE FUNCTION check_academy_template()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.kind IS DISTINCT FROM OLD.kind OR
    NEW.academy_id IS DISTINCT FROM OLD.academy_id
  ) THEN
    RAISE EXCEPTION 'certification_templates: the kind and the owner of a template never change';
  END IF;
  IF NEW.academy_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.certification_id IS DISTINCT FROM OLD.certification_id OR
      NEW.certification_exam_id IS DISTINCT FROM OLD.certification_exam_id OR
      NEW.authority_id IS DISTINCT FROM OLD.authority_id OR
      NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
    THEN
      RAISE EXCEPTION 'certification_templates: what an Academy template is for never changes';
    END IF;
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM certifications c
    WHERE c.id = NEW.certification_id
      AND (c.owner_type = 'platform' OR c.academy_id = NEW.academy_id)
  ) THEN
    RAISE EXCEPTION 'certification_templates: an Academy template needs a certification of the platform or of this Academy';
  END IF;
  IF NEW.kind = 'academy_custom' AND
    (NEW.certification_exam_id IS NOT NULL OR NEW.authority_id IS NOT NULL)
  THEN
    RAISE EXCEPTION 'certification_templates: a custom template does not stand for an authority''s exam';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_templates_academy_chk
  BEFORE INSERT OR UPDATE ON certification_templates
  FOR EACH ROW EXECUTE FUNCTION check_academy_template();

-- ---------------------------------------------------------------------------
-- 3. The life of an Academy version: draft -> published -> superseded. It is
--    never "verified" and has no official sources. What content may change,
--    and when, is already decided by check_template_version_immutable.
--
--    copied_from_version_id is the exact official version an adapted template
--    is based on. Every version of the template names the same one, so the
--    source can be read from any of them and never moves on by itself.
-- ---------------------------------------------------------------------------

CREATE FUNCTION check_academy_template_version()
RETURNS TRIGGER AS $$
DECLARE
  v_kind certification_template_kind;
  v_certification TEXT;
  v_exam TEXT;
  v_source RECORD;
  v_first TEXT;
BEGIN
  IF NEW.academy_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.submitted_at IS NOT NULL OR NEW.verified_at IS NOT NULL OR
    NEW.verified_by_user_id IS NOT NULL OR NEW.last_verified_on IS NOT NULL OR
    NEW.frozen_sources IS NOT NULL OR NEW.ai_draft_id IS NOT NULL
  THEN
    RAISE EXCEPTION 'certification_template_versions: an Academy version is not verified and has no official sources';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.template_id IS DISTINCT FROM OLD.template_id OR
      NEW.version_number IS DISTINCT FROM OLD.version_number OR
      NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id OR
      NEW.copied_from_version_id IS DISTINCT FROM OLD.copied_from_version_id
    THEN
      RAISE EXCEPTION 'certification_template_versions: the origin of an Academy version never changes';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
      (OLD.status = 'draft' AND NEW.status = 'published') OR
      (OLD.status = 'published' AND NEW.status = 'superseded')
    ) THEN
      RAISE EXCEPTION 'certification_template_versions: an Academy version cannot go from % to %', OLD.status, NEW.status;
    END IF;
  ELSIF NEW.status <> 'draft' THEN
    RAISE EXCEPTION 'certification_template_versions: a version starts as a draft';
  END IF;

  IF (NEW.status = 'draft') <> (NEW.published_at IS NULL) OR
    (NEW.status = 'draft') <> (NEW.published_by_user_id IS NULL) OR
    (NEW.status = 'draft') <> (NEW.frozen_fields IS NULL)
  THEN
    RAISE EXCEPTION 'certification_template_versions: who published a version, when, and the origin of its values are recorded by publishing it';
  END IF;
  IF NEW.supersedes_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM certification_template_versions v
    WHERE v.id = NEW.supersedes_version_id AND v.template_id = NEW.template_id
  ) THEN
    RAISE EXCEPTION 'certification_template_versions: a version replaces only one of the same template';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;

  SELECT kind, certification_id, certification_exam_id INTO v_kind, v_certification, v_exam
    FROM certification_templates WHERE id = NEW.template_id;
  IF v_kind = 'academy_custom' THEN
    IF NEW.copied_from_version_id IS NOT NULL THEN
      RAISE EXCEPTION 'certification_template_versions: a custom template has no official source';
    END IF;
    RETURN NEW;
  END IF;

  -- A further version. The official template itself may no longer be in the library.
  SELECT copied_from_version_id INTO v_first FROM certification_template_versions
    WHERE template_id = NEW.template_id LIMIT 1;
  IF FOUND THEN
    IF v_first IS DISTINCT FROM NEW.copied_from_version_id THEN
      RAISE EXCEPTION 'certification_template_versions: every version of an adapted template has the same official source';
    END IF;
    RETURN NEW;
  END IF;

  SELECT v.academy_id, v.status, t.certification_id, t.certification_exam_id INTO v_source
    FROM certification_template_versions v JOIN certification_templates t ON t.id = v.template_id
    WHERE v.id = NEW.copied_from_version_id;
  IF NOT FOUND OR v_source.academy_id IS NOT NULL OR
    v_source.status NOT IN ('published', 'superseded', 'retired')
  THEN
    RAISE EXCEPTION 'certification_template_versions: an adapted template names a released official version that is not suspended';
  END IF;
  IF v_source.certification_id IS DISTINCT FROM v_certification OR
    v_source.certification_exam_id IS DISTINCT FROM v_exam
  THEN
    RAISE EXCEPTION 'certification_template_versions: the official version is for another certification';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER certification_template_versions_academy_chk
  BEFORE INSERT OR UPDATE ON certification_template_versions
  FOR EACH ROW EXECUTE FUNCTION check_academy_template_version();

-- ---------------------------------------------------------------------------
-- 4. Write access for Academies, to their own rows only. The policies of
--    20270103090000 are for SELECT and stay as they are. Nothing here lets
--    app_user write a row without an academy_id, that is, an official one.
--    Templates and versions are never deleted.
-- ---------------------------------------------------------------------------

GRANT INSERT ON certification_templates TO app_user;
GRANT UPDATE ("title", "status", "dismissed_official_version_id", "updated_at") ON certification_templates TO app_user;
GRANT INSERT, UPDATE ON certification_template_versions TO app_user;
GRANT INSERT, DELETE ON template_domains, template_topics, template_sections TO app_user;

CREATE POLICY certification_templates_academy_insert ON certification_templates FOR INSERT WITH CHECK (
  kind <> 'official' AND academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY certification_templates_academy_update ON certification_templates FOR UPDATE USING (
  kind <> 'official' AND academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  kind <> 'official' AND academy_id = current_setting('app.current_academy_id', true)
);

CREATE POLICY certification_template_versions_academy_insert ON certification_template_versions FOR INSERT WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY certification_template_versions_academy_update ON certification_template_versions FOR UPDATE USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);

CREATE POLICY template_domains_academy_insert ON template_domains FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_domains.template_version_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);
CREATE POLICY template_domains_academy_delete ON template_domains FOR DELETE USING (
  EXISTS (SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_domains.template_version_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);

CREATE POLICY template_topics_academy_insert ON template_topics FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM template_domains d
    JOIN certification_template_versions v ON v.id = d.template_version_id
    WHERE d.id = template_topics.domain_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);
CREATE POLICY template_topics_academy_delete ON template_topics FOR DELETE USING (
  EXISTS (SELECT 1 FROM template_domains d
    JOIN certification_template_versions v ON v.id = d.template_version_id
    WHERE d.id = template_topics.domain_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);

CREATE POLICY template_sections_academy_insert ON template_sections FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_sections.template_version_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);
CREATE POLICY template_sections_academy_delete ON template_sections FOR DELETE USING (
  EXISTS (SELECT 1 FROM certification_template_versions v
    WHERE v.id = template_sections.template_version_id
      AND v.academy_id = current_setting('app.current_academy_id', true))
);

-- ---------------------------------------------------------------------------
-- 5. What an examination may be linked to: as before, or a published version
--    of an active template of the same Academy. An adapted one always brings
--    its official version along.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_examination_template_source()
RETURNS TRIGGER AS $$
DECLARE
  v_examination_id TEXT;
  v_exam_status examination_version_status;
  v_exam_certification TEXT;
  v_exam_academy TEXT;
  v_template_id TEXT;
  v_status template_version_status;
  v_kind certification_template_kind;
  v_certification TEXT;
  v_academy TEXT;
  v_template_status certification_template_status;
  v_official TEXT;
BEGIN
  SELECT ev.examination_id, ev.status, e.certification_id, e.academy_id
    INTO v_examination_id, v_exam_status, v_exam_certification, v_exam_academy
    FROM examination_versions ev JOIN examinations e ON e.id = ev.examination_id
    WHERE ev.id = NEW.examination_version_id;
  SELECT tv.template_id, tv.status, t.kind, t.certification_id, t.academy_id, t.status, tv.copied_from_version_id
    INTO v_template_id, v_status, v_kind, v_certification, v_academy, v_template_status, v_official
    FROM certification_template_versions tv JOIN certification_templates t ON t.id = tv.template_id
    WHERE tv.id = NEW.template_version_id;

  IF v_exam_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'examination_template_sources: a template is linked only when a draft is created';
  END IF;
  IF v_template_id IS DISTINCT FROM NEW.template_id THEN
    RAISE EXCEPTION 'examination_template_sources: the version does not belong to this template';
  END IF;
  IF v_kind <> 'official' AND v_academy IS DISTINCT FROM v_exam_academy THEN
    RAISE EXCEPTION 'examination_template_sources: the template belongs to another Academy';
  END IF;
  IF v_certification IS DISTINCT FROM v_exam_certification THEN
    RAISE EXCEPTION 'examination_template_sources: the template is for another certification';
  END IF;
  IF NEW.official_template_version_id IS DISTINCT FROM
    (CASE WHEN v_kind = 'academy_adapted' THEN v_official END)
  THEN
    RAISE EXCEPTION 'examination_template_sources: the official version is not the one this template is based on';
  END IF;
  IF NEW.template_snapshot ->> 'id' IS DISTINCT FROM NEW.template_id
    OR NEW.template_snapshot -> 'version' ->> 'id' IS DISTINCT FROM NEW.template_version_id
    OR NEW.template_snapshot -> 'basedOn' -> 'version' ->> 'id' IS DISTINCT FROM NEW.official_template_version_id
  THEN
    RAISE EXCEPTION 'examination_template_sources: the snapshot is of another version';
  END IF;

  -- A further version of the same examination keeps the template it came from,
  -- unchanged, even after that template version was replaced or withdrawn.
  IF EXISTS (
    SELECT 1 FROM examination_template_sources s
    JOIN examination_versions ev ON ev.id = s.examination_version_id
    WHERE ev.examination_id = v_examination_id
      AND s.template_version_id = NEW.template_version_id
      AND s.template_snapshot = NEW.template_snapshot
  ) THEN
    RETURN NEW;
  END IF;
  IF v_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'examination_template_sources: only a published template version can be selected';
  END IF;
  IF v_kind <> 'official' AND v_template_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'examination_template_sources: the template is archived';
  END IF;
  IF EXISTS (
    SELECT 1 FROM certification_template_versions
    WHERE id = NEW.official_template_version_id AND status = 'suspended'
  ) THEN
    RAISE EXCEPTION 'examination_template_sources: the official version behind this template is suspended';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
