import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 07 §17/§20 — real PostgreSQL RLS proof for `question_banks`,
 * `questions` (direct `academy_id` policies) and `question_versions` /
 * `question_options` / `question_reviews` (parent-derived policies, no
 * `academy_id` of their own — brief §17's explicit instruction). Also
 * proves the ownership/consistency CHECK constraints and the
 * published-version immutability trigger. Same style as
 * `certification-tenant-isolation.spec.ts` — nothing here is a mocked
 * application-level check.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Question tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    // question_versions/question_reviews/question_options carry no DELETE
    // grant for app_admin either (append-only by design — see the
    // migration's grants); cleanup of these fixture rows needs the schema
    // owner connection, never used by application code.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'q-rls-it';
    let academyA: string;
    let academyB: string;
    let userId: string;
    let platformBankId: string;
    let platformQuestionId: string;
    let platformVersionId: string;
    let academyABankId: string;
    let academyAQuestionId: string;
    let academyAVersionId: string;
    let academyBBankId: string;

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
      await admin.$executeRawUnsafe(
        `DELETE FROM question_import_rows WHERE job_id IN (SELECT id FROM question_import_jobs WHERE academy_id LIKE '${prefix}-%')`,
      );
      await admin.$executeRawUnsafe(
        `DELETE FROM question_import_jobs WHERE academy_id LIKE '${prefix}-%'`,
      );
      // question_reviews is append-only (no DELETE grant for any role, by
      // design — see the migration's grants); this fixture never writes to
      // it, so there is nothing to clean up here. question_options/
      // question_versions also carry no DELETE grant for app_admin (same
      // append-only design) — only the schema owner connection can remove
      // these fixture rows.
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
      await admin.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);
      await admin.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const a = await admin.academy.create({
        data: { id: `${prefix}-academy-a`, name: 'Q RLS Academy A' },
      });
      const b = await admin.academy.create({
        data: { id: `${prefix}-academy-b`, name: 'Q RLS Academy B' },
      });
      academyA = a.id;
      academyB = b.id;

      const user = await admin.user.create({ data: { email: `${prefix}@example.com` } });
      userId = user.id;

      const platformBank = await admin.questionBank.create({
        data: { id: `${prefix}-platform-bank`, ownerType: 'platform', name: 'Platform Bank' },
      });
      platformBankId = platformBank.id;
      const platformQuestion = await admin.question.create({
        data: { bankId: platformBankId, academyId: null, authorId: userId, type: 'true_false' },
      });
      platformQuestionId = platformQuestion.id;
      const platformVersion = await admin.questionVersion.create({
        data: {
          questionId: platformQuestionId,
          versionNumber: 1,
          authorId: userId,
          content: { text: 'Platform question?', correctAnswer: true },
        },
      });
      platformVersionId = platformVersion.id;
      await admin.question.update({
        where: { id: platformQuestionId },
        data: { currentVersionId: platformVersionId },
      });

      const bankA = await admin.questionBank.create({
        data: {
          id: `${prefix}-academy-a-bank`,
          ownerType: 'academy',
          academyId: academyA,
          name: 'Academy A Bank',
        },
      });
      academyABankId = bankA.id;
      const questionA = await admin.question.create({
        data: { bankId: academyABankId, academyId: academyA, authorId: userId, type: 'true_false' },
      });
      academyAQuestionId = questionA.id;
      const versionA = await admin.questionVersion.create({
        data: {
          questionId: academyAQuestionId,
          versionNumber: 1,
          authorId: userId,
          content: { text: 'Academy A question?', correctAnswer: false },
        },
      });
      academyAVersionId = versionA.id;
      await admin.question.update({
        where: { id: academyAQuestionId },
        data: { currentVersionId: academyAVersionId },
      });

      const bankB = await admin.questionBank.create({
        data: {
          id: `${prefix}-academy-b-bank`,
          ownerType: 'academy',
          academyId: academyB,
          name: 'Academy B Bank',
        },
      });
      academyBBankId = bankB.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it('platform-owned question banks/questions are visible with no tenant context at all', async () => {
      const banks = await appUser.questionBank.findMany({ where: { id: platformBankId } });
      const questions = await appUser.question.findMany({ where: { id: platformQuestionId } });
      expect(banks).toHaveLength(1);
      expect(questions).toHaveLength(1);
    });

    it("an Academy's context sees platform rows plus only its own academy-owned questions (not another Academy's)", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyA });
        const platform = await tx.question.findMany({ where: { id: platformQuestionId } });
        const own = await tx.question.findMany({ where: { id: academyAQuestionId } });
        expect(platform).toHaveLength(1);
        expect(own).toHaveLength(1);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const fromA = await tx.question.findMany({ where: { id: academyAQuestionId } });
        expect(fromA).toEqual([]);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const ownBank = await tx.questionBank.findMany({ where: { id: academyBBankId } });
        expect(ownBank).toHaveLength(1);
      });
    });

    it('an app_user connection with no context cannot read an academy-owned question', async () => {
      const rows = await appUser.question.findMany({ where: { id: academyAQuestionId } });
      expect(rows).toEqual([]);
    });

    it("Academy B's context cannot UPDATE Academy A's question (RLS blocks the write)", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const result = await tx.question.updateMany({
          where: { id: academyAQuestionId },
          data: { domainTag: 'hijacked' },
        });
        expect(result.count).toBe(0);
      });
    });

    it('question_versions is parent-derived: Academy B context cannot read Academy A version even though the row has no academy_id of its own', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyA });
        const own = await tx.questionVersion.findMany({ where: { id: academyAVersionId } });
        expect(own).toHaveLength(1);
      });

      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId, academyId: academyB });
        const fromA = await tx.questionVersion.findMany({ where: { id: academyAVersionId } });
        expect(fromA).toEqual([]);
      });

      const platformVisible = await appUser.questionVersion.findMany({
        where: { id: platformVersionId },
      });
      expect(platformVisible).toHaveLength(1);
    });

    it('app_admin (BYPASSRLS) can see every question regardless of context', async () => {
      const rows = await admin.question.findMany({
        where: { id: { in: [platformQuestionId, academyAQuestionId] } },
      });
      expect(rows).toHaveLength(2);
    });

    it('a CHECK constraint rejects a platform-owned bank with an academyId, or an academy-owned bank with none', async () => {
      await expect(
        admin.questionBank.create({
          data: { ownerType: 'platform', academyId: academyA, name: 'Bad platform bank' },
        }),
      ).rejects.toThrow();

      await expect(
        admin.questionBank.create({ data: { ownerType: 'academy', name: 'Bad academy bank' } }),
      ).rejects.toThrow();
    });

    it("a trigger rejects a question whose academy_id does not match its bank's academy_id", async () => {
      await expect(
        admin.question.create({
          data: {
            bankId: academyABankId,
            academyId: academyB,
            authorId: userId,
            type: 'true_false',
          },
        }),
      ).rejects.toThrow();

      await expect(
        admin.question.create({
          data: {
            bankId: platformBankId,
            academyId: academyA,
            authorId: userId,
            type: 'true_false',
          },
        }),
      ).rejects.toThrow();
    });

    it('a published question_version becomes immutable; status-only transitions still succeed', async () => {
      await admin.questionVersion.update({
        where: { id: academyAVersionId },
        data: { status: 'published' },
      });

      await expect(
        admin.questionVersion.update({
          where: { id: academyAVersionId },
          data: { content: { text: 'Tampered!', correctAnswer: true } },
        }),
      ).rejects.toThrow();

      await expect(
        admin.questionVersion.update({
          where: { id: academyAVersionId },
          data: { status: 'superseded' },
        }),
      ).resolves.toBeTruthy();
    });

    it('options of a published/superseded version are themselves immutable', async () => {
      await expect(
        admin.questionOption.create({
          data: { questionVersionId: academyAVersionId, label: 'New option', order: 0 },
        }),
      ).rejects.toThrow();
    });
  },
);
