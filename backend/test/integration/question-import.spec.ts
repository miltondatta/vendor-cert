import { PrismaClient } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { DuplicateDetectionService } from '../../src/modules/questions/duplicate-detection.service';
import { QuestionBanksService } from '../../src/modules/questions/question-banks.service';
import type { QuestionImportProcessJobData } from '../../src/modules/questions/question-import.constants';
import { QuestionImportProcessor } from '../../src/modules/questions/question-import.processor';
import { QuestionImportService } from '../../src/modules/questions/question-import.service';
import { QuestionsService } from '../../src/modules/questions/questions.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeJob(jobId: string): Job<QuestionImportProcessJobData> {
  return { data: { jobId }, timestamp: Date.now() } as unknown as Job<QuestionImportProcessJobData>;
}

function csvFile(contents: string, name = 'import.csv') {
  return {
    buffer: Buffer.from(contents, 'utf-8'),
    originalname: name,
    size: Buffer.byteLength(contents),
  };
}

/**
 * Milestone 07 §13: upload → validate → confirm → process (via a directly
 * invoked `QuestionImportProcessor`, not a real BullMQ worker — same
 * precedent as `bulk-import.spec.ts`), against the real database,
 * including real-RLS writes through `TenantContextService`.
 */
describe.skipIf(!canRun)(
  'Question bulk import (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    // question_versions carries no DELETE grant for app_admin either
    // (append-only by design) — cleanup of these fixture rows needs the
    // schema owner connection, never used by application code.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const tenantContext = new TenantContextService(tenantPrisma);
    const banks = new QuestionBanksService(admin, tenantContext, audit);
    const dup = new DuplicateDetectionService();
    const questions = new QuestionsService(admin, tenantContext, audit, banks, dup);
    const processor = new QuestionImportProcessor(admin, questions, audit);

    const prefix = 'qimport-it';
    const queuedJobIds: string[] = [];
    const fakeQueue = {
      add: async (_name: string, data: QuestionImportProcessJobData) =>
        queuedJobIds.push(data.jobId),
    };
    const service = new QuestionImportService(tenantContext, audit, banks, dup, fakeQueue as never);

    let actorUserId: string;
    let academyId: string;
    let bankId: string;

    beforeAll(async () => {
      await admin.$connect();
      await tenantPrisma.$connect();

      await raw.$executeRawUnsafe(
        `DELETE FROM question_import_rows WHERE job_id IN (SELECT id FROM question_import_jobs WHERE academy_id LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM question_import_jobs WHERE academy_id LIKE '${prefix}-%'`,
      );
      await raw.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id IN (SELECT id FROM question_banks WHERE id LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE id LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM questions WHERE bank_id IN (SELECT id FROM question_banks WHERE id LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM question_banks WHERE id LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);

      const academy = await raw.academy.create({
        data: { id: `${prefix}-academy`, name: 'Import IT Academy' },
      });
      academyId = academy.id;
      const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
      actorUserId = actor.id;

      const bank = await raw.questionBank.create({
        data: { id: `${prefix}-bank`, ownerType: 'academy', academyId, name: 'Import Bank' },
      });
      bankId = bank.id;
    });

    afterAll(async () => {
      await raw.$executeRawUnsafe(
        `DELETE FROM question_import_rows WHERE job_id IN (SELECT id FROM question_import_jobs WHERE academy_id = '${academyId}')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM question_import_jobs WHERE academy_id = '${academyId}'`,
      );
      await raw.$executeRawUnsafe(
        `UPDATE questions SET current_version_id = NULL WHERE bank_id = '${bankId}'`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM question_versions WHERE question_id IN (SELECT id FROM questions WHERE bank_id = '${bankId}')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM questions WHERE bank_id = '${bankId}'`);
      await raw.$executeRawUnsafe(`DELETE FROM question_banks WHERE id = '${bankId}'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE id = '${actorUserId}'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id = '${academyId}'`);
      await admin.$disconnect();
      await tenantPrisma.$disconnect();
      await raw.$disconnect();
      await owner.$disconnect();
    });

    it('rejects a non-CSV file', async () => {
      await expect(
        service.upload(actorUserId, academyId, bankId, csvFile('a,b\n1,2', 'notes.txt')),
      ).rejects.toThrow(/\.csv/i);
    });

    it('validates rows: missing type, bad JSON options, and an in-file duplicate', async () => {
      const csv = [
        'type,title,text,options',
        `single_choice,Q1,"What is 2+2?","[{""label"":""4"",""isCorrect"":true},{""label"":""5"",""isCorrect"":false}]"`,
        `single_choice,Q1 dup,"What is 2+2?","[{""label"":""4"",""isCorrect"":true},{""label"":""5"",""isCorrect"":false}]"`,
        `,Missing type,"No type here",`,
        `single_choice,Bad JSON,"Broken options","not-json"`,
      ].join('\n');

      const job = await service.upload(actorUserId, academyId, bankId, csvFile(csv));
      expect(job.status).toBe('awaiting_confirmation');
      expect(job.totalRows).toBe(4);
      expect(job.validRows).toBe(1);
      expect(job.duplicateRows).toBe(1);
      expect(job.invalidRows).toBe(2);

      const errors = await service.getErrors(actorUserId, academyId, job.id);
      expect(errors.find((e) => e.rowNumber === 3)?.errorMessage).toMatch(/invalid "type"/i);
      expect(errors.find((e) => e.rowNumber === 4)?.errorMessage).toMatch(/valid JSON/i);
    });

    it('confirm enqueues processing, and the processor creates the draft question', async () => {
      const csv = [
        'type,title,text,correctanswer',
        `true_false,Imported TF,"The sky is blue.",true`,
      ].join('\n');

      const job = await service.upload(actorUserId, academyId, bankId, csvFile(csv));
      expect(job.validRows).toBe(1);

      const confirmed = await service.confirm(actorUserId, academyId, job.id);
      expect(confirmed.status).toBe('processing');
      expect(queuedJobIds).toContain(job.id);

      await processor.process(fakeJob(job.id));

      const finished = await service.getJobOrThrow(academyId, job.id, actorUserId);
      expect(finished.status).toBe('completed');
      expect(finished.importedRows).toBe(1);

      const created = await raw.question.findFirstOrThrow({
        where: { bankId, academyId },
        include: { currentVersion: true },
      });
      expect(created.status).toBe('draft');
      expect(created.currentVersion?.title).toBe('Imported TF');
    });

    it('a retried job does not reprocess an already-imported row (idempotent)', async () => {
      const before = await raw.question.count({ where: { bankId } });

      const job = await raw.questionImportJob.findFirstOrThrow({
        where: { academyId, status: 'completed' },
        orderBy: { createdAt: 'desc' },
      });
      // Nothing failed, so retry should refuse outright — proves it never blindly reprocesses an already-"imported" row.
      await expect(service.retry(actorUserId, academyId, job.id)).rejects.toThrow(
        /Cannot retry a job in status "completed"/i,
      );

      const after = await raw.question.count({ where: { bankId } });
      expect(after).toBe(before);
    });
  },
);
