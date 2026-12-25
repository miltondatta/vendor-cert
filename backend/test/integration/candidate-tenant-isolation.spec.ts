import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 09 §19/§22 — real PostgreSQL RLS proof for the new
 * self-scoped tables (`candidate_profiles`, `enrollments`,
 * `examination_attempts`, `candidate_responses`) and the additive
 * candidate-visibility policies on `examinations`/`examination_versions`
 * (catalogue tier — any active/published exam) and
 * `examination_sections`/`examination_questions`/`question_versions`/
 * `question_options` (content tier — only reachable from the candidate's
 * own attempt). Nothing here is a mocked application-level check.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Candidate tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'cand-rls-it';
    let academyId: string;
    let certificationId: string;
    let bankId: string;
    let questionId: string;
    let questionVersionId: string;
    let optionId: string;
    let examId: string;
    let versionId: string;
    let sectionId: string;
    let examQuestionId: string;
    let candidateAId: string;
    let candidateBId: string;
    let enrollmentAId: string;
    let attemptAId: string;
    let attemptBId: string;

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId: string; academyId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId}, true)`;
      if (ctx.academyId) {
        await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId}, true)`;
      }
    }

    async function cleanup(): Promise<void> {
      await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_responses WHERE attempt_id IN (SELECT id FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_attempts WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM enrollments WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE examinations SET current_version_id = NULL WHERE academy_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM examinations WHERE academy_id LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM question_options WHERE question_version_id IN (SELECT id FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%'))`,
      );
      await admin.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id LIKE '${prefix}-%'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
      await admin.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM certifications WHERE id LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM candidate_profiles WHERE user_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id LIKE '${prefix}-%'`,
      );
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const academy = await admin.academy.create({
        data: { id: `${prefix}-academy`, name: 'Cand RLS Academy', status: 'active' },
      });
      academyId = academy.id;

      const candidateA = await admin.user.create({
        data: { id: `${prefix}-candidate-a`, email: `${prefix}-a@example.com` },
      });
      candidateAId = candidateA.id;
      const candidateB = await admin.user.create({
        data: { id: `${prefix}-candidate-b`, email: `${prefix}-b@example.com` },
      });
      candidateBId = candidateB.id;

      const certification = await admin.certification.create({
        data: {
          id: `${prefix}-cert`,
          ownerType: 'academy',
          academyId,
          name: 'Cand RLS Cert',
        },
      });
      certificationId = certification.id;

      const bank = await admin.questionBank.create({
        data: { id: `${prefix}-bank`, ownerType: 'academy', academyId, name: 'Cand RLS Bank' },
      });
      bankId = bank.id;
      const question = await admin.question.create({
        data: {
          bankId,
          academyId,
          authorId: candidateAId,
          type: 'single_choice',
          status: 'published',
        },
      });
      questionId = question.id;
      const version = await admin.questionVersion.create({
        data: {
          questionId,
          versionNumber: 1,
          authorId: candidateAId,
          status: 'draft',
          content: { text: 'Pick the correct one' },
        },
      });
      questionVersionId = version.id;
      const option = await admin.questionOption.create({
        data: { questionVersionId, label: 'Correct', isCorrect: true, order: 0 },
      });
      optionId = option.id;
      await admin.questionVersion.update({
        where: { id: questionVersionId },
        data: { status: 'published' },
      });
      await admin.question.update({
        where: { id: questionId },
        data: { currentVersionId: questionVersionId },
      });

      const examination = await admin.examination.create({
        data: {
          id: `${prefix}-exam`,
          academyId,
          certificationId,
          authorId: candidateAId,
          name: 'Cand RLS Exam',
          examinationType: 'mock',
          status: 'active',
        },
      });
      examId = examination.id;
      const version2 = await admin.examinationVersion.create({
        data: {
          examinationId: examId,
          versionNumber: 1,
          authorId: candidateAId,
          status: 'draft',
          totalQuestions: 1,
          totalMarks: 5,
          totalDurationMinutes: 30,
          passingThreshold: 3,
          passingThresholdType: 'marks',
        },
      });
      versionId = version2.id;
      await admin.examination.update({
        where: { id: examId },
        data: { currentVersionId: versionId },
      });
      const section = await admin.examinationSection.create({
        data: {
          examinationVersionId: versionId,
          name: 'Section 1',
          sequence: 0,
          questionCount: 1,
          marks: 5,
        },
      });
      sectionId = section.id;
      const examQuestion = await admin.examinationQuestion.create({
        data: {
          examinationVersionId: versionId,
          sectionId,
          questionId,
          questionVersionId,
          marks: 5,
        },
      });
      examQuestionId = examQuestion.id;
      await admin.examinationVersion.update({
        where: { id: versionId },
        data: { status: 'published' },
      });

      const enrollment = await admin.enrollment.create({
        data: {
          candidateId: candidateAId,
          examinationId: examId,
          examinationVersionId: versionId,
          academyId,
        },
      });
      enrollmentAId = enrollment.id;

      const attemptA = await admin.examinationAttempt.create({
        data: {
          enrollmentId: enrollmentAId,
          candidateId: candidateAId,
          examinationId: examId,
          examinationVersionId: versionId,
          academyId,
          attemptNumber: 1,
          status: 'in_progress',
          questionOrder: [questionVersionId],
          optionOrder: { [questionVersionId]: [optionId] },
          startedAt: new Date(),
          deadlineAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      attemptAId = attemptA.id;

      const attemptB = await admin.examinationAttempt.create({
        data: {
          candidateId: candidateBId,
          examinationId: examId,
          examinationVersionId: versionId,
          academyId,
          attemptNumber: 1,
          status: 'in_progress',
          questionOrder: [questionVersionId],
          optionOrder: { [questionVersionId]: [optionId] },
          startedAt: new Date(),
          deadlineAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      attemptBId = attemptB.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it('candidate_profiles: self-match only — candidate A cannot see candidate B profile', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        await tx.candidateProfile.create({ data: { userId: candidateAId, displayName: 'A' } });
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        await tx.candidateProfile.create({ data: { userId: candidateBId, displayName: 'B' } });
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const own = await tx.candidateProfile.findUnique({ where: { userId: candidateAId } });
        expect(own?.displayName).toBe('A');
        const other = await tx.candidateProfile.findUnique({ where: { userId: candidateBId } });
        expect(other).toBeNull();
      });
    });

    it('enrollments: self-match for the candidate, and academy-scoped visibility for staff', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const own = await tx.enrollment.findUnique({ where: { id: enrollmentAId } });
        expect(own).not.toBeNull();
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        const notOwn = await tx.enrollment.findUnique({ where: { id: enrollmentAId } });
        expect(notOwn).toBeNull();
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId, academyId });
        const staffView = await tx.enrollment.findUnique({ where: { id: enrollmentAId } });
        expect(staffView).not.toBeNull();
      });
    });

    it('examination_attempts: candidate A cannot see candidate B session, and cannot update it', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const notOwn = await tx.examinationAttempt.findUnique({ where: { id: attemptBId } });
        expect(notOwn).toBeNull();
        await expect(
          tx.examinationAttempt.update({
            where: { id: attemptBId },
            data: { status: 'cancelled' },
          }),
        ).rejects.toThrow();
      });
    });

    it('candidate_responses: candidate A cannot read or write candidate B answers', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        await tx.candidateResponse.create({
          data: {
            attemptId: attemptBId,
            questionId,
            questionVersionId,
            response: { selected: optionId },
          },
        });
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const theirs = await tx.candidateResponse.findMany({ where: { attemptId: attemptBId } });
        expect(theirs).toHaveLength(0);
        await expect(
          tx.candidateResponse.create({
            data: {
              attemptId: attemptBId,
              questionId,
              questionVersionId,
              response: { selected: optionId },
            },
          }),
        ).rejects.toThrow();
      });
    });

    it('catalogue tier: an active/published examination is visible with no academy context at all', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const exam = await tx.examination.findUnique({ where: { id: examId } });
        expect(exam).not.toBeNull();
        const version = await tx.examinationVersion.findUnique({ where: { id: versionId } });
        expect(version).not.toBeNull();
      });
    });

    it("content tier: sections/questions/question_versions/options are visible only via the candidate's own attempt", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        const section = await tx.examinationSection.findUnique({ where: { id: sectionId } });
        expect(section).not.toBeNull();
        const eq = await tx.examinationQuestion.findUnique({ where: { id: examQuestionId } });
        expect(eq).not.toBeNull();
        const qv = await tx.questionVersion.findUnique({ where: { id: questionVersionId } });
        expect(qv).not.toBeNull();
        const option = await tx.questionOption.findUnique({ where: { id: optionId } });
        expect(option).not.toBeNull();
      });

      // A third candidate with *no* attempt on this version at all must
      // not see its content tier, even though the catalogue tier (the
      // exam/version rows themselves) stays visible to everyone.
      const candidateC = await admin.user.create({
        data: { id: `${prefix}-candidate-c`, email: `${prefix}-c@example.com` },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateC.id });
        const exam = await tx.examination.findUnique({ where: { id: examId } });
        expect(exam).not.toBeNull();
        const section = await tx.examinationSection.findUnique({ where: { id: sectionId } });
        expect(section).toBeNull();
        const qv = await tx.questionVersion.findUnique({ where: { id: questionVersionId } });
        expect(qv).toBeNull();
      });
    });

    it('app_admin bypasses RLS entirely', async () => {
      const profile = await admin.candidateProfile.findUnique({ where: { userId: candidateBId } });
      expect(profile).not.toBeNull();
      const attempt = await admin.examinationAttempt.findUnique({ where: { id: attemptBId } });
      expect(attempt).not.toBeNull();
    });

    it('immutability trigger: a terminal attempt rejects further updates', async () => {
      await admin.examinationAttempt.update({
        where: { id: attemptBId },
        data: { status: 'submitted' },
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateBId });
        await expect(
          tx.examinationAttempt.update({
            where: { id: attemptBId },
            data: { status: 'in_progress' },
          }),
        ).rejects.toThrow();
      });
    });

    it('consistency trigger: a response for a question never presented in the attempt is rejected', async () => {
      const otherQuestion = await admin.question.create({
        data: {
          bankId,
          academyId,
          authorId: candidateAId,
          type: 'true_false',
          status: 'published',
        },
      });
      const otherVersion = await admin.questionVersion.create({
        data: {
          questionId: otherQuestion.id,
          versionNumber: 1,
          authorId: candidateAId,
          status: 'published',
          content: { text: 'Unrelated question', correctAnswer: true },
        },
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateAId });
        await expect(
          tx.candidateResponse.create({
            data: {
              attemptId: attemptAId,
              questionId: otherQuestion.id,
              questionVersionId: otherVersion.id,
              response: { selected: true },
            },
          }),
        ).rejects.toThrow();
      });

      await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
      await owner.questionVersion.delete({ where: { id: otherVersion.id } });
      await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
      await admin.question.delete({ where: { id: otherQuestion.id } });
    });
  },
);
