-- Publishing an official template version no longer requires a third person
-- distinct from its author and its verifier. Reviewer independence (an
-- author may not verify their own submission) is unchanged.
CREATE OR REPLACE FUNCTION check_template_review_separation_of_duty()
RETURNS TRIGGER AS $$
DECLARE
  v_status template_version_status;
  v_verifier_user_id TEXT;
  v_suspended_by TEXT;
BEGIN
  SELECT status, verified_by_user_id INTO v_status, v_verifier_user_id
    FROM certification_template_versions WHERE id = NEW.template_version_id;

  IF NOT (
    (NEW.decision IN ('verify', 'reject') AND v_status = 'in_review') OR
    (NEW.decision = 'request_changes' AND v_status IN ('in_review', 'verified')) OR
    (NEW.decision = 'publish' AND v_status = 'verified') OR
    (NEW.decision = 'suspend' AND v_status = 'published') OR
    (NEW.decision = 'reinstate' AND v_status = 'suspended') OR
    (NEW.decision = 'retire' AND v_status IN ('published', 'superseded', 'suspended'))
  ) THEN
    RAISE EXCEPTION 'template_reviews: decision % is not possible while the version is %', NEW.decision, v_status;
  END IF;

  IF NEW.decision IN ('verify', 'reject', 'request_changes') AND EXISTS (
    SELECT 1 FROM template_version_contributors
    WHERE template_version_id = NEW.template_version_id AND user_id = NEW.actor_user_id
  ) THEN
    RAISE EXCEPTION 'template_reviews: a contributor to this version may not review it';
  END IF;

  IF NEW.decision IN ('publish', 'reinstate') THEN
    IF NOT EXISTS (
      SELECT 1 FROM template_version_contributors WHERE template_version_id = NEW.template_version_id
    ) THEN
      RAISE EXCEPTION 'template_reviews: the author of this version is not recorded';
    END IF;
    IF v_verifier_user_id IS NULL THEN
      RAISE EXCEPTION 'template_reviews: this version has not been verified';
    END IF;
  END IF;

  IF NEW.decision = 'reinstate' THEN
    SELECT actor_user_id INTO v_suspended_by FROM template_reviews
      WHERE template_version_id = NEW.template_version_id AND decision = 'suspend'
      ORDER BY created_at DESC, id DESC LIMIT 1;
    IF v_suspended_by = NEW.actor_user_id THEN
      RAISE EXCEPTION 'template_reviews: the person who suspended a version may not reinstate it';
    END IF;
  END IF;

  -- The time of the decision itself, not of the transaction's start: decisions on one
  -- version are made one after another, and the latest one decides its status below.
  NEW.created_at := clock_timestamp() AT TIME ZONE 'UTC';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
