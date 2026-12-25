-- CreateEnum
CREATE TYPE "evaluation_status" AS ENUM ('pending', 'processing', 'completed', 'failed', 'requires_manual_review', 'cancelled');

-- CreateEnum
CREATE TYPE "result_classification" AS ENUM ('pass', 'fail', 'pending_manual_evaluation', 'incomplete');

-- CreateEnum
CREATE TYPE "result_release_status" AS ENUM ('pending_review', 'approved', 'released', 'withheld');

-- CreateEnum
CREATE TYPE "evaluator_type" AS ENUM ('auto', 'manual');

-- CreateEnum
CREATE TYPE "manual_evaluation_status" AS ENUM ('pending', 'completed');

-- CreateEnum
CREATE TYPE "re_evaluation_request_status" AS ENUM ('pending', 'completed', 'rejected');

-- CreateEnum
CREATE TYPE "result_release_action" AS ENUM ('approved', 'released', 'withheld');

-- AlterTable
ALTER TABLE "examination_sections" ADD COLUMN     "passing_threshold" DECIMAL(6,2);

-- AlterTable
ALTER TABLE "examination_versions" ADD COLUMN     "negative_marking_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "negative_marking_fraction" DECIMAL(4,3);

-- CreateTable
CREATE TABLE "evaluations" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "status" "evaluation_status" NOT NULL DEFAULT 'pending',
    "trigger" TEXT NOT NULL DEFAULT 'auto',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "correlation_id" TEXT,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_results" (
    "id" TEXT NOT NULL,
    "evaluation_id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "candidate_id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "result_version" INTEGER NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "total_marks_awarded" DECIMAL(8,2) NOT NULL,
    "total_max_marks" DECIMAL(8,2) NOT NULL,
    "percentage" DECIMAL(6,2) NOT NULL,
    "classification" "result_classification" NOT NULL,
    "grade" TEXT,
    "domain_scores" JSONB,
    "scoring_config_snapshot" JSONB NOT NULL,
    "evaluator_type" "evaluator_type" NOT NULL DEFAULT 'auto',
    "evaluated_at" TIMESTAMP(3) NOT NULL,
    "release_status" "result_release_status" NOT NULL DEFAULT 'pending_review',
    "released_at" TIMESTAMP(3),
    "superseded_at" TIMESTAMP(3),
    "re_evaluation_reason" TEXT,
    "re_evaluation_requested_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result_sections" (
    "id" TEXT NOT NULL,
    "result_id" TEXT NOT NULL,
    "section_id" TEXT NOT NULL,
    "marks_awarded" DECIMAL(7,2) NOT NULL,
    "max_marks" DECIMAL(7,2) NOT NULL,
    "percentage" DECIMAL(6,2) NOT NULL,
    "classification" "result_classification",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "result_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result_questions" (
    "id" TEXT NOT NULL,
    "result_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "marks_awarded" DECIMAL(6,2),
    "max_marks" DECIMAL(6,2) NOT NULL,
    "is_correct" BOOLEAN,
    "requires_manual_review" BOOLEAN NOT NULL DEFAULT false,
    "manual_evaluation_status" "manual_evaluation_status",
    "evaluator_feedback" TEXT,
    "evaluated_by_id" TEXT,
    "evaluated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "result_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_criteria" (
    "id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "max_marks" DECIMAL(6,2) NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "evaluation_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "criterion_marks" (
    "id" TEXT NOT NULL,
    "result_question_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "awarded_marks" DECIMAL(6,2) NOT NULL,
    "comment" TEXT,
    "evaluator_id" TEXT NOT NULL,
    "evaluated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "criterion_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "re_evaluation_requests" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "previous_result_id" TEXT NOT NULL,
    "new_result_id" TEXT,
    "requested_by_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "re_evaluation_request_status" NOT NULL DEFAULT 'pending',
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "re_evaluation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result_release_events" (
    "id" TEXT NOT NULL,
    "result_id" TEXT NOT NULL,
    "action" "result_release_action" NOT NULL,
    "actor_id" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "result_release_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evaluations_attempt_id_idx" ON "evaluations"("attempt_id");

-- CreateIndex
CREATE INDEX "evaluations_status_idx" ON "evaluations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "examination_results_evaluation_id_key" ON "examination_results"("evaluation_id");

-- CreateIndex
CREATE INDEX "examination_results_attempt_id_idx" ON "examination_results"("attempt_id");

-- CreateIndex
CREATE INDEX "examination_results_candidate_id_idx" ON "examination_results"("candidate_id");

-- CreateIndex
CREATE INDEX "examination_results_examination_id_idx" ON "examination_results"("examination_id");

-- CreateIndex
CREATE INDEX "examination_results_academy_id_idx" ON "examination_results"("academy_id");

-- CreateIndex
CREATE INDEX "result_sections_result_id_idx" ON "result_sections"("result_id");

-- CreateIndex
CREATE UNIQUE INDEX "result_sections_result_id_section_id_key" ON "result_sections"("result_id", "section_id");

-- CreateIndex
CREATE INDEX "result_questions_result_id_idx" ON "result_questions"("result_id");

-- CreateIndex
CREATE UNIQUE INDEX "result_questions_result_id_question_version_id_key" ON "result_questions"("result_id", "question_version_id");

-- CreateIndex
CREATE INDEX "evaluation_criteria_question_version_id_idx" ON "evaluation_criteria"("question_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_criteria_question_version_id_sequence_key" ON "evaluation_criteria"("question_version_id", "sequence");

-- CreateIndex
CREATE INDEX "criterion_marks_result_question_id_idx" ON "criterion_marks"("result_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "criterion_marks_result_question_id_criterion_id_key" ON "criterion_marks"("result_question_id", "criterion_id");

-- CreateIndex
CREATE UNIQUE INDEX "re_evaluation_requests_new_result_id_key" ON "re_evaluation_requests"("new_result_id");

-- CreateIndex
CREATE INDEX "re_evaluation_requests_attempt_id_idx" ON "re_evaluation_requests"("attempt_id");

-- CreateIndex
CREATE INDEX "result_release_events_result_id_idx" ON "result_release_events"("result_id");

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "examination_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "examination_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_results" ADD CONSTRAINT "examination_results_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_sections" ADD CONSTRAINT "result_sections_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "examination_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_sections" ADD CONSTRAINT "result_sections_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "examination_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_questions" ADD CONSTRAINT "result_questions_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "examination_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_questions" ADD CONSTRAINT "result_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_questions" ADD CONSTRAINT "result_questions_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_questions" ADD CONSTRAINT "result_questions_evaluated_by_id_fkey" FOREIGN KEY ("evaluated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_criteria" ADD CONSTRAINT "evaluation_criteria_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_marks" ADD CONSTRAINT "criterion_marks_result_question_id_fkey" FOREIGN KEY ("result_question_id") REFERENCES "result_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_marks" ADD CONSTRAINT "criterion_marks_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "evaluation_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_marks" ADD CONSTRAINT "criterion_marks_evaluator_id_fkey" FOREIGN KEY ("evaluator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "re_evaluation_requests" ADD CONSTRAINT "re_evaluation_requests_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "examination_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "re_evaluation_requests" ADD CONSTRAINT "re_evaluation_requests_previous_result_id_fkey" FOREIGN KEY ("previous_result_id") REFERENCES "examination_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "re_evaluation_requests" ADD CONSTRAINT "re_evaluation_requests_new_result_id_fkey" FOREIGN KEY ("new_result_id") REFERENCES "examination_results"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "re_evaluation_requests" ADD CONSTRAINT "re_evaluation_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_release_events" ADD CONSTRAINT "result_release_events_result_id_fkey" FOREIGN KEY ("result_id") REFERENCES "examination_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_release_events" ADD CONSTRAINT "result_release_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Milestone 10 §4.1/§4.6 — partial unique indexes (Prisma's schema DSL
-- cannot express a WHERE clause on @@unique, hand-authored same as every
-- prior milestone's partial-unique needs).
-- ---------------------------------------------------------------------------

-- Brief §4.1: "prevent duplicate evaluation of the same submission" — at
-- most one concurrently active (pending/processing) evaluation run per
-- attempt; a completed/failed/cancelled run never blocks a later one
-- (e.g. a re-evaluation), matching examination_attempts' own
-- one-active-session-per-candidate-exam precedent exactly.
CREATE UNIQUE INDEX "evaluations_one_active_per_attempt" ON "evaluations"("attempt_id") WHERE "status" IN ('pending', 'processing');

-- Brief §4.6: "a completed result must not be silently overwritten" / "one
-- current result per attempt" — enforced here, not only in application
-- code: exactly one isCurrent=true row per attempt at any time.
CREATE UNIQUE INDEX "examination_results_one_current_per_attempt" ON "examination_results"("attempt_id") WHERE "is_current" = true;

-- ---------------------------------------------------------------------------
-- Grants (DATABASE_DESIGN.md §11.1 split). `evaluations`/`result_sections`
-- are system/worker-written only (AdminPrismaService, same class of write
-- as ExaminationTimeoutProcessor) — app_user gets SELECT only.
-- `examination_results`/`result_questions` are worker-created but also
-- need a narrow, trigger-gated app_user UPDATE path for the manual-
-- evaluation finalize step (brief §4.3/§4.7). `evaluation_criteria`/
-- `criterion_marks`/`re_evaluation_requests` are ordinary request-time
-- Academy-staff writes. `result_release_events` is append-only.
-- ---------------------------------------------------------------------------

GRANT SELECT ON evaluations TO app_user;
GRANT SELECT, INSERT, UPDATE ON evaluations TO app_admin;

GRANT SELECT, UPDATE ON examination_results TO app_user;
GRANT SELECT, INSERT, UPDATE ON examination_results TO app_admin;

GRANT SELECT ON result_sections TO app_user;
GRANT SELECT, INSERT ON result_sections TO app_admin;

GRANT SELECT, UPDATE ON result_questions TO app_user;
GRANT SELECT, INSERT ON result_questions TO app_admin;

GRANT SELECT, INSERT, UPDATE, DELETE ON evaluation_criteria TO app_user, app_admin;

GRANT SELECT, INSERT, UPDATE ON criterion_marks TO app_user, app_admin;

GRANT SELECT, INSERT ON re_evaluation_requests TO app_user;
GRANT SELECT, INSERT, UPDATE ON re_evaluation_requests TO app_admin;

GRANT SELECT, INSERT ON result_release_events TO app_user, app_admin;

-- ---------------------------------------------------------------------------
-- Row-Level Security.
-- ---------------------------------------------------------------------------

ALTER TABLE evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluations FORCE ROW LEVEL SECURITY;

CREATE POLICY evaluations_select ON evaluations FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = evaluations.attempt_id
      AND (a.candidate_id = current_setting('app.current_user_id', true)
           OR a.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE examination_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_results FORCE ROW LEVEL SECURITY;

CREATE POLICY examination_results_select ON examination_results FOR SELECT USING (
  candidate_id = current_setting('app.current_user_id', true)
  OR academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY examination_results_update ON examination_results FOR UPDATE USING (
  academy_id = current_setting('app.current_academy_id', true)
) WITH CHECK (
  academy_id = current_setting('app.current_academy_id', true)
);

ALTER TABLE result_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_sections FORCE ROW LEVEL SECURITY;

CREATE POLICY result_sections_select ON result_sections FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_sections.result_id
      AND (r.candidate_id = current_setting('app.current_user_id', true)
           OR r.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE result_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_questions FORCE ROW LEVEL SECURITY;

CREATE POLICY result_questions_select ON result_questions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_questions.result_id
      AND (r.candidate_id = current_setting('app.current_user_id', true)
           OR r.academy_id = current_setting('app.current_academy_id', true))
  )
);
CREATE POLICY result_questions_update ON result_questions FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_questions.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_questions.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE evaluation_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_criteria FORCE ROW LEVEL SECURITY;

CREATE POLICY evaluation_criteria_tenant_isolation ON evaluation_criteria FOR ALL USING (
  EXISTS (
    SELECT 1 FROM question_versions qv
    JOIN questions q ON q.id = qv.question_id
    WHERE qv.id = evaluation_criteria.question_version_id
      AND (q.academy_id IS NULL OR q.academy_id = current_setting('app.current_academy_id', true))
  )
);

ALTER TABLE criterion_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE criterion_marks FORCE ROW LEVEL SECURITY;

CREATE POLICY criterion_marks_tenant_isolation ON criterion_marks FOR ALL USING (
  EXISTS (
    SELECT 1 FROM result_questions rq
    JOIN examination_results r ON r.id = rq.result_id
    WHERE rq.id = criterion_marks.result_question_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE re_evaluation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE re_evaluation_requests FORCE ROW LEVEL SECURITY;

CREATE POLICY re_evaluation_requests_select ON re_evaluation_requests FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = re_evaluation_requests.attempt_id
      AND a.academy_id = current_setting('app.current_academy_id', true)
  )
);
CREATE POLICY re_evaluation_requests_insert ON re_evaluation_requests FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = re_evaluation_requests.attempt_id
      AND a.academy_id = current_setting('app.current_academy_id', true)
  )
);

ALTER TABLE result_release_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_release_events FORCE ROW LEVEL SECURITY;

CREATE POLICY result_release_events_select ON result_release_events FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_release_events.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
);
CREATE POLICY result_release_events_insert ON result_release_events FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_results r
    WHERE r.id = result_release_events.result_id
      AND r.academy_id = current_setting('app.current_academy_id', true)
  )
);

-- ---------------------------------------------------------------------------
-- Immutability triggers (brief §4.6: "a completed result must not be
-- silently overwritten" — the last line of defense, not only RLS/grants).
-- ---------------------------------------------------------------------------

-- Scoring fields lock permanently once the result leaves
-- 'pending_manual_evaluation' (the one anticipated transition: the manual-
-- evaluation finalize step recomputing totals after the last subjective
-- question is marked). release_status/released_at/superseded_at/is_current/
-- re_evaluation_reason/re_evaluation_requested_by remain mutable always —
-- the release workflow and re-evaluation superseding never touch scoring.
CREATE OR REPLACE FUNCTION check_examination_result_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.classification <> 'pending_manual_evaluation' AND (
       NEW.total_marks_awarded IS DISTINCT FROM OLD.total_marks_awarded
    OR NEW.total_max_marks IS DISTINCT FROM OLD.total_max_marks
    OR NEW.percentage IS DISTINCT FROM OLD.percentage
    OR NEW.classification IS DISTINCT FROM OLD.classification
    OR NEW.grade IS DISTINCT FROM OLD.grade
    OR NEW.domain_scores IS DISTINCT FROM OLD.domain_scores
    OR NEW.scoring_config_snapshot IS DISTINCT FROM OLD.scoring_config_snapshot
    OR NEW.evaluated_at IS DISTINCT FROM OLD.evaluated_at
    OR NEW.evaluator_type IS DISTINCT FROM OLD.evaluator_type
  ) THEN
    RAISE EXCEPTION 'Examination result % is finalized (classification=%) and its scoring fields cannot be modified; re-evaluate instead.', OLD.id, OLD.classification;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_examination_result_immutable
BEFORE UPDATE ON examination_results
FOR EACH ROW EXECUTE FUNCTION check_examination_result_immutable();

-- A result_question's manual-evaluation fields may change freely while
-- manual_evaluation_status is null/'pending'; once it reaches 'completed'
-- the row locks permanently, and its identity/allocation fields
-- (result/question/questionVersion/sequence/maxMarks) never change at all.
CREATE OR REPLACE FUNCTION check_result_question_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.manual_evaluation_status = 'completed' THEN
    RAISE EXCEPTION 'Result question % has completed manual evaluation and cannot be modified further.', OLD.id;
  END IF;
  IF NEW.result_id IS DISTINCT FROM OLD.result_id
     OR NEW.question_id IS DISTINCT FROM OLD.question_id
     OR NEW.question_version_id IS DISTINCT FROM OLD.question_version_id
     OR NEW.sequence IS DISTINCT FROM OLD.sequence
     OR NEW.max_marks IS DISTINCT FROM OLD.max_marks THEN
    RAISE EXCEPTION 'Result question % allocation fields are immutable.', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_result_question_immutable
BEFORE UPDATE ON result_questions
FOR EACH ROW EXECUTE FUNCTION check_result_question_immutable();

-- A criterion mark may not be entered/changed once its parent
-- result_question has completed manual evaluation (defense in depth,
-- alongside the application-level check and the trigger above).
CREATE OR REPLACE FUNCTION check_criterion_mark_writable()
RETURNS TRIGGER AS $$
DECLARE
  parent_status manual_evaluation_status;
BEGIN
  SELECT manual_evaluation_status INTO parent_status FROM result_questions WHERE id = NEW.result_question_id;
  IF parent_status = 'completed' THEN
    RAISE EXCEPTION 'Result question % has completed manual evaluation; its criterion marks cannot be modified.', NEW.result_question_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_criterion_mark_writable
BEFORE INSERT OR UPDATE ON criterion_marks
FOR EACH ROW EXECUTE FUNCTION check_criterion_mark_writable();

-- ---------------------------------------------------------------------------
-- Milestone 09 pre-existing gap, found and fixed here (brief §2: "inspect
-- the actual code... do not assume the M09 implementation matches its
-- original specification"). `check_candidate_response_writable`
-- (migration 20261225071326) blocked *every* UPDATE to candidate_responses
-- once the parent attempt was terminal — including the one M09 itself
-- reserved `marked_score` for ("so M10 can populate it without a new
-- migration," MILESTONE_09_REPORT.md §1). The candidate's own answer
-- (`response`/`question_id`/`question_version_id`/`attempt_id`) remains
-- exactly as immutable as M09 intended; only a score-only update, which no
-- candidate request path can produce, is now permitted post-terminal.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_candidate_response_writable()
RETURNS TRIGGER AS $$
DECLARE
  target_attempt_id TEXT;
  attempt_status examination_attempt_status;
  attempt_question_order JSONB;
  expected_question_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_attempt_id := OLD.attempt_id;
  ELSE
    target_attempt_id := NEW.attempt_id;
  END IF;

  SELECT status, question_order INTO attempt_status, attempt_question_order
  FROM examination_attempts WHERE id = target_attempt_id;

  IF attempt_status IS NULL THEN
    RAISE EXCEPTION 'Examination attempt % does not exist.', target_attempt_id;
  END IF;

  IF attempt_status IN ('submitted', 'timed_out', 'cancelled') THEN
    IF TG_OP = 'UPDATE'
       AND NEW.response IS NOT DISTINCT FROM OLD.response
       AND NEW.question_id IS NOT DISTINCT FROM OLD.question_id
       AND NEW.question_version_id IS NOT DISTINCT FROM OLD.question_version_id
       AND NEW.attempt_id IS NOT DISTINCT FROM OLD.attempt_id THEN
      -- Milestone 10: a score-only update (marked_score/updated_at) on an
      -- already-written response is the evaluation engine recording its
      -- result, not an answer change — allowed through.
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Examination attempt % is terminal (status=%) and no longer accepts response changes.', target_attempt_id, attempt_status;
  END IF;

  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    IF NOT (attempt_question_order ? NEW.question_version_id) THEN
      RAISE EXCEPTION 'Question version % was never presented in examination attempt %.', NEW.question_version_id, target_attempt_id;
    END IF;

    SELECT question_id INTO expected_question_id FROM question_versions WHERE id = NEW.question_version_id;
    IF expected_question_id IS NULL OR expected_question_id <> NEW.question_id THEN
      RAISE EXCEPTION 'Question version % does not belong to question %.', NEW.question_version_id, NEW.question_id;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
