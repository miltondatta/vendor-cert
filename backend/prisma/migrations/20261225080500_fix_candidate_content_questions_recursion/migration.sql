-- Fixes 20261225080000: that migration's `questions_candidate_content_select`
-- joined through `question_versions`, whose own pre-existing M06 staff
-- policy (`question_versions_tenant_isolation`) joins back to `questions`
-- — PostgreSQL detects this as infinite recursion ("infinite recursion
-- detected in policy for relation question_versions") the moment any
-- query touches `questions` under RLS. Rewritten to join through
-- `examination_questions` instead (which has its own `question_id`
-- column and a policy that never references `questions`), breaking the
-- cycle while keeping the identical visibility rule: a question is
-- visible to a candidate once it is allocated into a version they have
-- an attempt for.

DROP POLICY IF EXISTS questions_candidate_content_select ON questions;

CREATE POLICY questions_candidate_content_select ON questions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    JOIN examination_questions eq ON eq.examination_version_id = a.examination_version_id
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND eq.question_id = questions.id
  )
);
