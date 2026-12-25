-- CreateEnum
CREATE TYPE "academy_member_kind" AS ENUM ('staff', 'candidate');

-- CreateEnum
CREATE TYPE "candidate_profile_status" AS ENUM ('active', 'deactivated');

-- CreateEnum
CREATE TYPE "enrollment_source" AS ENUM ('self', 'academy');

-- CreateEnum
CREATE TYPE "enrollment_status" AS ENUM ('active', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "examination_attempt_status" AS ENUM ('created', 'ready', 'in_progress', 'paused', 'submitted', 'timed_out', 'cancelled', 'interrupted');

-- AlterTable
ALTER TABLE "academy_members" ADD COLUMN     "member_kind" "academy_member_kind" NOT NULL DEFAULT 'staff';

-- AlterTable
ALTER TABLE "examination_versions" ADD COLUMN     "availability_end" TIMESTAMP(3),
ADD COLUMN     "availability_start" TIMESTAMP(3),
ADD COLUMN     "enrollment_deadline" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "candidate_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "display_name" TEXT,
    "profile_image_url" TEXT,
    "phone" TEXT,
    "country" TEXT,
    "preferred_language" TEXT NOT NULL DEFAULT 'en',
    "time_zone" TEXT,
    "professional_background" TEXT,
    "status" "candidate_profile_status" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candidate_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" TEXT NOT NULL,
    "candidate_id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "source" "enrollment_source" NOT NULL DEFAULT 'self',
    "status" "enrollment_status" NOT NULL DEFAULT 'active',
    "enrolled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_attempts" (
    "id" TEXT NOT NULL,
    "enrollment_id" TEXT,
    "candidate_id" TEXT NOT NULL,
    "examination_id" TEXT NOT NULL,
    "examination_version_id" TEXT NOT NULL,
    "academy_id" TEXT NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "status" "examination_attempt_status" NOT NULL DEFAULT 'created',
    "question_order" JSONB NOT NULL,
    "option_order" JSONB NOT NULL,
    "started_at" TIMESTAMP(3),
    "deadline_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "examination_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_responses" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "question_version_id" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "marked_score" DECIMAL(6,2),
    "answered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candidate_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "candidate_profiles_user_id_key" ON "candidate_profiles"("user_id");

-- CreateIndex
CREATE INDEX "enrollments_candidate_id_idx" ON "enrollments"("candidate_id");

-- CreateIndex
CREATE INDEX "enrollments_examination_id_idx" ON "enrollments"("examination_id");

-- CreateIndex
CREATE INDEX "enrollments_academy_id_idx" ON "enrollments"("academy_id");

-- CreateIndex
CREATE UNIQUE INDEX "examination_attempts_idempotency_key_key" ON "examination_attempts"("idempotency_key");

-- CreateIndex
CREATE INDEX "examination_attempts_candidate_id_idx" ON "examination_attempts"("candidate_id");

-- CreateIndex
CREATE INDEX "examination_attempts_examination_id_idx" ON "examination_attempts"("examination_id");

-- CreateIndex
CREATE INDEX "examination_attempts_academy_id_idx" ON "examination_attempts"("academy_id");

-- CreateIndex
CREATE INDEX "candidate_responses_attempt_id_idx" ON "candidate_responses"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_responses_attempt_id_question_version_id_key" ON "candidate_responses"("attempt_id", "question_version_id");

-- AddForeignKey
ALTER TABLE "candidate_profiles" ADD CONSTRAINT "candidate_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_attempts" ADD CONSTRAINT "examination_attempts_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_attempts" ADD CONSTRAINT "examination_attempts_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_attempts" ADD CONSTRAINT "examination_attempts_examination_id_fkey" FOREIGN KEY ("examination_id") REFERENCES "examinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_attempts" ADD CONSTRAINT "examination_attempts_examination_version_id_fkey" FOREIGN KEY ("examination_version_id") REFERENCES "examination_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_attempts" ADD CONSTRAINT "examination_attempts_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_responses" ADD CONSTRAINT "candidate_responses_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "examination_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_responses" ADD CONSTRAINT "candidate_responses_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_responses" ADD CONSTRAINT "candidate_responses_question_version_id_fkey" FOREIGN KEY ("question_version_id") REFERENCES "question_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Milestone 09 §9/§11: partial unique indexes — Prisma's schema DSL cannot
-- express a WHERE clause on @@unique, so these are hand-authored.
-- ---------------------------------------------------------------------------

-- Brief §9: "Prevent duplicate active enrollments" — at most one `active`
-- enrollment per candidate per examination (a cancelled/expired one does
-- not block re-enrollment).
CREATE UNIQUE INDEX "enrollments_one_active_per_candidate_exam" ON "enrollments"("candidate_id", "examination_id") WHERE "status" = 'active';

-- Brief §11: "Prevent multiple simultaneous active sessions" — at most one
-- non-terminal attempt per candidate per examination.
CREATE UNIQUE INDEX "examination_attempts_one_active_per_candidate_exam" ON "examination_attempts"("candidate_id", "examination_id") WHERE "status" IN ('created', 'ready', 'in_progress', 'paused', 'interrupted');

-- ---------------------------------------------------------------------------
-- Grants (DATABASE_DESIGN.md §11.1 split). No DELETE anywhere except
-- candidate_responses (brief §13 "Clear answer where permitted" — safe
-- because the immutability trigger below blocks it once the attempt is
-- terminal; nothing here is a historical/audit table the way
-- examination_attempts itself is).
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON candidate_profiles TO app_user, app_admin;
GRANT SELECT, INSERT, UPDATE ON enrollments TO app_user, app_admin;
GRANT SELECT, INSERT, UPDATE ON examination_attempts TO app_user, app_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON candidate_responses TO app_user, app_admin;

-- ---------------------------------------------------------------------------
-- Row-Level Security. candidate_profiles/candidate_responses are
-- self-match only (brief §6/§20: a candidate's profile and answers are
-- never visible to another candidate, and academy staff get no RLS path
-- to either — any legitimate staff-facing read stays on academy_members/
-- users, which carry no private candidate fields). enrollments/
-- examination_attempts add the academy_id branch (parent-derived
-- visibility for future staff-facing reporting), matching the
-- academy_members_select precedent exactly.
-- ---------------------------------------------------------------------------

ALTER TABLE candidate_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidate_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY candidate_profiles_select ON candidate_profiles FOR SELECT USING (
  user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY candidate_profiles_insert ON candidate_profiles FOR INSERT WITH CHECK (
  user_id = current_setting('app.current_user_id', true)
);
CREATE POLICY candidate_profiles_update ON candidate_profiles FOR UPDATE USING (
  user_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  user_id = current_setting('app.current_user_id', true)
);

ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments FORCE ROW LEVEL SECURITY;

CREATE POLICY enrollments_select ON enrollments FOR SELECT USING (
  academy_id = current_setting('app.current_academy_id', true)
  OR candidate_id = current_setting('app.current_user_id', true)
);
CREATE POLICY enrollments_insert ON enrollments FOR INSERT WITH CHECK (
  candidate_id = current_setting('app.current_user_id', true)
  OR academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY enrollments_update ON enrollments FOR UPDATE USING (
  candidate_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  candidate_id = current_setting('app.current_user_id', true)
);

ALTER TABLE examination_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE examination_attempts FORCE ROW LEVEL SECURITY;

CREATE POLICY examination_attempts_select ON examination_attempts FOR SELECT USING (
  candidate_id = current_setting('app.current_user_id', true)
  OR academy_id = current_setting('app.current_academy_id', true)
);
CREATE POLICY examination_attempts_insert ON examination_attempts FOR INSERT WITH CHECK (
  candidate_id = current_setting('app.current_user_id', true)
);
CREATE POLICY examination_attempts_update ON examination_attempts FOR UPDATE USING (
  candidate_id = current_setting('app.current_user_id', true)
) WITH CHECK (
  candidate_id = current_setting('app.current_user_id', true)
);

ALTER TABLE candidate_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidate_responses FORCE ROW LEVEL SECURITY;

CREATE POLICY candidate_responses_select ON candidate_responses FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = candidate_responses.attempt_id
    AND a.candidate_id = current_setting('app.current_user_id', true)
  )
);
CREATE POLICY candidate_responses_insert ON candidate_responses FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = candidate_responses.attempt_id
    AND a.candidate_id = current_setting('app.current_user_id', true)
  )
);
CREATE POLICY candidate_responses_update ON candidate_responses FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = candidate_responses.attempt_id
    AND a.candidate_id = current_setting('app.current_user_id', true)
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = candidate_responses.attempt_id
    AND a.candidate_id = current_setting('app.current_user_id', true)
  )
);
CREATE POLICY candidate_responses_delete ON candidate_responses FOR DELETE USING (
  EXISTS (
    SELECT 1 FROM examination_attempts a
    WHERE a.id = candidate_responses.attempt_id
    AND a.candidate_id = current_setting('app.current_user_id', true)
  )
);

-- ---------------------------------------------------------------------------
-- Immutability/consistency triggers (brief §20: "unauthorized answer
-- modification", "session expiration bypass" — enforced at the database
-- level, not only in application code, matching Milestone 07/08's
-- precedent of a trigger as the last line of defense).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_examination_attempt_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('submitted', 'timed_out', 'cancelled') THEN
    RAISE EXCEPTION 'Examination attempt % is terminal (status=%) and cannot be modified further.', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_examination_attempt_immutable
BEFORE UPDATE ON examination_attempts
FOR EACH ROW EXECUTE FUNCTION check_examination_attempt_immutable();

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

CREATE TRIGGER trg_candidate_response_writable
BEFORE INSERT OR UPDATE OR DELETE ON candidate_responses
FOR EACH ROW EXECUTE FUNCTION check_candidate_response_writable();
