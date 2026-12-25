-- Milestone 09 follow-up — the previous content-delivery migration
-- (20261225072500) added a candidate-visibility SELECT policy for
-- `question_versions`/`question_options`/`examination_sections`/
-- `examination_questions`, but missed the `questions` parent table
-- itself. `ExaminationSessionsService.assembleDelivery` includes
-- `question: { select: { type: true } }` on its `questionVersion`
-- query, and Prisma's relation-join requires the related row to be
-- readable — under RLS it silently came back null, surfacing as
-- "Inconsistent query result: Field question is required to return
-- data, got null instead." Same additive, SELECT-only, non-narrowing
-- pattern as the rest of that migration.

CREATE POLICY questions_candidate_content_select ON questions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    JOIN question_versions qv ON qv.question_id = questions.id
    WHERE a.candidate_id = current_setting('app.current_user_id', true)
      AND a.question_order ? qv.id
  )
);
