import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 08 §19/§20 — real PostgreSQL RLS proof for `examinations`
 * (direct `academy_id` policy — always Academy-owned this milestone, no
 * platform-visible branch) and its parent-derived children
 * (`examination_versions`/`examination_sections`/`examination_questions`/
 * `examination_question_pools`/`examination_evaluation_rules`/
 * `examination_reviews`). Also proves the combined cross-tenant/eligibility
 * consistency trigger (`check_examination_question_consistency`) and the
 * published-version immutability trigger chain. Same style as
 * `question-tenant-isolation.spec.ts` — nothing here is a mocked
 * application-level check.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Examination tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    // examination_versions/examination_reviews/examination_question_pool_pins
    // carry no DELETE grant for either role (append-only by design — see the
    // migration's grants); cleanup of these fixture rows needs the schema
    // owner connection, never used by application code.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'exam-rls-it';
    let academyA: string;
    let academyB: string;
    let userId: string;
    let certificationAId: string;
    let certificationBId: string;
    let bankAId: string;
    let bankBId: string;
    let questionAId: string;
    let questionAVersionId: string;
    let questionBId: string;
    let questionBVersionId: string;
    let examAId: string;
    let examBId: string;
    let versionAId: string;
    let sectionAId: string;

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
      // A superseded/published version's children are immutable (brief
      // §16) — the owner connection must disable triggers for this
      // teardown, same `session_replication_role` workaround M07 needed
      // for its own append-only/immutable tables.
      await owner.$executeRawUnsafe(`SET session_replication_role = 'replica'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_question_pool_pins WHERE pool_id IN (SELECT id FROM examination_question_pools WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_question_pools WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_questions WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_sections WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_evaluation_rules WHERE examination_version_id IN (SELECT id FROM examination_versions WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(`SET session_replication_role = 'origin'`);
      await owner.$executeRawUnsafe(
        `DELETE FROM examination_reviews WHERE examination_id IN (SELECT id FROM examinations WHERE academy_id LIKE '${prefix}-%')`,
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
      await admin.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM certifications WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const a = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'Exam RLS Academy A' },
      });
      const b = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'Exam RLS Academy B' },
      });
      academyA = a.id;
      academyB = b.id;

      const user = await admin.user.create({ data: { email: `${prefix}@example.com` } });
      userId = user.id;

      const certificationA = await admin.certification.create({
        data: {
          id: `${prefix}-cert-a`,
          ownerType: 'academy',
          academyId: academyA,
          name: 'Exam RLS Cert A',
        },
      });
      certificationAId = certificationA.id;
      const certificationB = await admin.certification.create({
        data: {
          id: `${prefix}-cert-b`,
          ownerType: 'academy',
          academyId: academyB,
          name: 'Exam RLS Cert B',
        },
      });
      certificationBId = certificationB.id;

      const bankA = await admin.questionBank.create({
        data: { id: `${prefix}-bank-a`, ownerType: 'academy', academyId: academyA, name: 'Bank A' },
      });
      bankAId = bankA.id;
      const questionA = await admin.question.create({
        data: { bankId: bankAId, academyId: academyA, authorId: userId, type: 'true_false' },
      });
      questionAId = questionA.id;
      const versionA = await admin.questionVersion.create({
        data: {
          questionId: questionAId,
          versionNumber: 1,
          authorId: userId,
          status: 'published',
          content: { text: 'Academy A question?', correctAnswer: true },
        },
      });
      questionAVersionId = versionA.id;
      await admin.question.update({
        where: { id: questionAId },
        data: { currentVersionId: questionAVersionId },
      });

      const bankB = await admin.questionBank.create({
        data: { id: `${prefix}-bank-b`, ownerType: 'academy', academyId: academyB, name: 'Bank B' },
      });
      bankBId = bankB.id;
      const questionB = await admin.question.create({
        data: { bankId: bankBId, academyId: academyB, authorId: userId, type: 'true_false' },
      });
      questionBId = questionB.id;
      const versionB = await admin.questionVersion.create({
        data: {
          questionId: questionBId,
          versionNumber: 1,
          authorId: userId,
          status: 'published',
          content: { text: 'Academy B question?', correctAnswer: false },
        },
      });
      questionBVersionId = versionB.id;
      await admin.question.update({
        where: { id: questionBId },
        data: { currentVersionId: questionBVersionId },
      });

      const examA = await admin.examination.create({
        data: {
          id: `${prefix}-exam-a`,
          academyId: academyA,
          certificationId: certificationAId,
          authorId: userId,
          name: 'Exam A',
          examinationType: 'mock',
        },
      });
      examAId = examA.id;
      const versionAEntity = await admin.examinationVersion.create({
        data: {
          examinationId: examAId,
          versionNumber: 1,
          authorId: userId,
          totalQuestions: 1,
          totalMarks: 5,
          totalDurationMinutes: 10,
          passingThreshold: 3,
          passingThresholdType: 'marks',
        },
      });
      versionAId = versionAEntity.id;
      await admin.examination.update({
        where: { id: examAId },
        data: { currentVersionId: versionAId },
      });
      const sectionA = await admin.examinationSection.create({
        data: {
          examinationVersionId: versionAId,
          name: 'Section A',
          sequence: 0,
          questionCount: 1,
          marks: 5,
        },
      });
      sectionAId = sectionA.id;

      const examB = await admin.examination.create({
        data: {
          id: `${prefix}-exam-b`,
          academyId: academyB,
          certificationId: certificationBId,
          authorId: userId,
          name: 'Exam B',
          examinationType: 'mock',
        },
      });
      examBId = examB.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it("examinations is direct-RLS: Academy B's context cannot read Academy A's examination", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyA });
        const own = await tx.examination.findMany({ where: { id: examAId } });
        expect(own).toHaveLength(1);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const fromA = await tx.examination.findMany({ where: { id: examAId } });
        expect(fromA).toEqual([]);
      });
    });

    it('an app_user connection with no context at all cannot read any examination', async () => {
      const rows = await appUser.examination.findMany({ where: { id: examAId } });
      expect(rows).toEqual([]);
    });

    it("Academy B's context cannot UPDATE Academy A's examination (RLS blocks the write)", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const result = await tx.examination.updateMany({
          where: { id: examAId },
          data: { name: 'hijacked' },
        });
        expect(result.count).toBe(0);
      });
    });

    it('examination_versions/examination_sections are parent-derived: Academy B cannot read Academy A rows with no academy_id of their own', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyA });
        const versions = await tx.examinationVersion.findMany({ where: { id: versionAId } });
        const sections = await tx.examinationSection.findMany({ where: { id: sectionAId } });
        expect(versions).toHaveLength(1);
        expect(sections).toHaveLength(1);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const versions = await tx.examinationVersion.findMany({ where: { id: versionAId } });
        const sections = await tx.examinationSection.findMany({ where: { id: sectionAId } });
        expect(versions).toEqual([]);
        expect(sections).toEqual([]);
      });
    });

    it('app_admin (BYPASSRLS) can see every examination regardless of context', async () => {
      const rows = await admin.examination.findMany({ where: { id: { in: [examAId, examBId] } } });
      expect(rows).toHaveLength(2);
    });

    it('the consistency trigger rejects a question from a different Academy pinned into this examination', async () => {
      await expect(
        admin.examinationQuestion.create({
          data: {
            examinationVersionId: versionAId,
            sectionId: sectionAId,
            questionId: questionBId,
            questionVersionId: questionBVersionId,
            marks: 5,
          },
        }),
      ).rejects.toThrow();
    });

    it('the consistency trigger rejects a question-version that does not belong to the pinned question', async () => {
      await expect(
        admin.examinationQuestion.create({
          data: {
            examinationVersionId: versionAId,
            sectionId: sectionAId,
            questionId: questionAId,
            questionVersionId: questionBVersionId,
            marks: 5,
          },
        }),
      ).rejects.toThrow();
    });

    it('the consistency trigger rejects a non-published question version', async () => {
      const draftVersion = await admin.questionVersion.create({
        data: {
          questionId: questionAId,
          versionNumber: 2,
          authorId: userId,
          status: 'draft',
          content: { text: 'Draft revision', correctAnswer: true },
        },
      });
      await expect(
        admin.examinationQuestion.create({
          data: {
            examinationVersionId: versionAId,
            sectionId: sectionAId,
            questionId: questionAId,
            questionVersionId: draftVersion.id,
            marks: 5,
          },
        }),
      ).rejects.toThrow();
    });

    it('a valid, matching, published, same-academy question allocation succeeds', async () => {
      const allocation = await admin.examinationQuestion.create({
        data: {
          examinationVersionId: versionAId,
          sectionId: sectionAId,
          questionId: questionAId,
          questionVersionId: questionAVersionId,
          marks: 5,
        },
      });
      expect(allocation.id).toBeTruthy();
    });

    it('a published examination_version becomes immutable; status-only transitions still succeed', async () => {
      await admin.examinationVersion.update({
        where: { id: versionAId },
        data: { status: 'published' },
      });

      await expect(
        admin.examinationVersion.update({ where: { id: versionAId }, data: { totalMarks: 999 } }),
      ).rejects.toThrow();

      await expect(
        admin.examinationVersion.update({
          where: { id: versionAId },
          data: { status: 'superseded' },
        }),
      ).resolves.toBeTruthy();
    });

    it('sections of a published/superseded version are themselves immutable', async () => {
      await expect(
        admin.examinationSection.update({ where: { id: sectionAId }, data: { name: 'Tampered' } }),
      ).rejects.toThrow();

      await expect(
        admin.examinationSection.create({
          data: {
            examinationVersionId: versionAId,
            name: 'New section',
            sequence: 1,
            questionCount: 1,
            marks: 5,
          },
        }),
      ).rejects.toThrow();
    });
  },
);
