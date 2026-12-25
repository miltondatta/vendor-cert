-- Milestone 09 — additive candidate read-visibility policies.
--
-- Every policy below is a second, SELECT-only PERMISSIVE policy stacked on
-- top of the existing staff-facing `..._tenant_isolation` policy for the
-- same table (Postgres OR's multiple permissive policies for the same
-- command together) — nothing here narrows or replaces the Milestone
-- 06/07/08 staff-facing access those policies already grant; it only adds
-- a second, independent way in for an authenticated Candidate, who has no
-- `app.current_academy_id` set at all on these flat `/examinations/...`,
-- `/sessions/...` routes (MILESTONE_09_REPORT.md §2 on why: no
-- `:academyId` path segment exists for TenantGuard/PermissionGuard to
-- resolve a tenant from).
--
-- Two distinct visibility tiers, deliberately not the same condition:
--
-- 1. "Catalogue" tier (examinations, examination_versions): a published,
--    active examination's own metadata/duration/attempt-policy is visible
--    to *any* authenticated candidate, before they have enrolled or
--    started anything — same as a storefront listing. This is the
--    eligibility/availability-check surface (brief §8/§10).
--
-- 2. "Content" tier (examination_sections, examination_questions,
--    question_versions, question_options): visible *only* once the
--    content is reachable from one of this candidate's own
--    `examination_attempts` rows (i.e. they already have a live session
--    for that exact examination_version) — never just because the exam is
--    active. This is what keeps exam content hidden from a candidate who
--    has not started an attempt (brief §12 "correct answers cannot be
--    extracted through ... unprotected version endpoints" generalizes to
--    "no content endpoint at all" before a session exists). Field-level
--    answer-key redaction (isCorrect/matchKey/correctAnswer/
--    acceptedAnswers/rubric/order) is a separate, additional guarantee the
--    delivery service's serializer provides — RLS here only controls row
--    visibility, never field visibility (same split M08's `preview()`
--    relied on).

CREATE POLICY examinations_candidate_catalogue_select ON examinations FOR SELECT USING (
  status = 'active' AND deleted_at IS NULL
);

CREATE POLICY examination_versions_candidate_catalogue_select ON examination_versions FOR SELECT USING (
  status = 'published'
  AND EXISTS (
    SELECT 1 FROM examinations e
    WHERE e.id = examination_versions.examination_id
      AND e.status = 'active'
      AND e.deleted_at IS NULL
  )
);

CREATE POLICY examination_sections_candidate_content_select ON examination_sections FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND a.examination_version_id = examination_sections.examination_version_id
  )
);

CREATE POLICY examination_questions_candidate_content_select ON examination_questions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND a.examination_version_id = examination_questions.examination_version_id
  )
);

CREATE POLICY question_versions_candidate_content_select ON question_versions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND a.question_order ? question_versions.id
  )
);

CREATE POLICY question_options_candidate_content_select ON question_options FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND a.question_order ? question_options.question_version_id
  )
);
