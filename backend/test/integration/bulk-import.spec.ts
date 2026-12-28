import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Job } from 'bullmq';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { BulkImportProcessJobData } from '../../src/modules/platform-administration/bulk-import.constants';
import { BulkImportProcessor } from '../../src/modules/platform-administration/bulk-import.processor';
import { BulkImportService } from '../../src/modules/platform-administration/bulk-import.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeJob(jobId: string): Job<BulkImportProcessJobData> {
  return { data: { jobId }, timestamp: Date.now() } as unknown as Job<BulkImportProcessJobData>;
}

function csvFile(contents: string, name = 'import.csv') {
  return {
    buffer: Buffer.from(contents, 'utf-8'),
    originalname: name,
    size: Buffer.byteLength(contents),
  };
}

/**
 * Milestone 04 §7: upload → validate → confirm → process (via a directly
 * invoked `BulkImportProcessor`, not a real BullMQ worker — the queue
 * wiring itself is proven separately by the existing
 * test/integration/queue.spec.ts and the manual worker-boot check
 * recorded in MILESTONE_04_REPORT.md), against the real database.
 */
describe.skipIf(!canRun)(
  'Bulk user import (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const audit = new AuditService(admin);
    const tenantContext = new TenantContextService(tenantPrisma);
    const { users, roleAssignment } = identityServices(admin, tenantContext, audit);
    const processor = new BulkImportProcessor(admin, users, roleAssignment, audit);

    const prefix = 'bulk-it';
    const queuedJobIds: string[] = [];
    const fakeQueue = {
      add: async (_name: string, data: BulkImportProcessJobData) => queuedJobIds.push(data.jobId),
    };
    const service = new BulkImportService(admin, audit, roleAssignment, fakeQueue as never);

    let actorUserId: string;
    let academyId: string;
    let academyOwnerRoleId: string;

    beforeAll(async () => {
      await admin.$connect();
      await tenantPrisma.$connect();

      await raw.$executeRawUnsafe(
        `DELETE FROM bulk_import_rows WHERE job_id IN (SELECT id FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM bulk_import_jobs WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id LIKE '${prefix}-%'`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id LIKE '${prefix}-%'`);

      const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
      actorUserId = actor.id;

      const academy = await raw.academy.create({
        data: { id: `${prefix}-academy`, name: 'Bulk IT Academy' },
      });
      academyId = academy.id;

      const owner = await raw.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null, corporateId: null },
      });
      academyOwnerRoleId = owner.id;
      // The actor needs to be an active Owner of this academy for an academy-scope row to validate.
      await raw.academyMember.create({ data: { userId: actorUserId, academyId } });
      await raw.userRole.create({
        data: { userId: actorUserId, academyId, roleId: owner.id, status: 'active' },
      });
    });

    afterAll(async () => {
      await raw.$executeRawUnsafe(
        `DELETE FROM bulk_import_rows WHERE job_id IN (SELECT id FROM bulk_import_jobs WHERE actor_user_id = '${actorUserId}')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM bulk_import_jobs WHERE actor_user_id = '${actorUserId}'`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%') OR academy_id = '${academyId}'`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE id = '${academyId}'`);
      await admin.$disconnect();
      await tenantPrisma.$disconnect();
      await raw.$disconnect();
    });

    it('rejects a non-CSV file', async () => {
      await expect(service.upload(actorUserId, csvFile('a,b\n1,2', 'notes.txt'))).rejects.toThrow(
        /\.csv/i,
      );
    });

    it('validates rows: duplicate email, bad email, and an unauthorized role assignment', async () => {
      const csv = [
        'firstName,lastName,email,userContext,academyId,roleId',
        `A,One,${prefix}-a@example.com,academy,${academyId},${academyOwnerRoleId}`,
        `B,Two,${prefix}-a@example.com,academy,${academyId},${academyOwnerRoleId}`, // duplicate
        `C,Three,not-an-email,,,`,
        `D,Four,${prefix}-d@example.com,platform,,${academyOwnerRoleId}`, // academy role but no academyId
      ].join('\n');

      const job = await service.upload(actorUserId, csvFile(csv));
      expect(job.status).toBe('awaiting_confirmation');
      expect(job.totalRows).toBe(4);
      expect(job.validRows).toBe(1);
      expect(job.invalidRows).toBe(3);

      const errors = await service.getErrors(job.id);
      expect(errors.find((e) => e.email === `${prefix}-a@example.com`)?.errorMessage).toMatch(
        /duplicate/i,
      );
      expect(errors.find((e) => e.email === 'not-an-email')?.errorMessage).toMatch(
        /invalid email/i,
      );
      expect(errors.find((e) => e.email === `${prefix}-d@example.com`)?.errorMessage).toMatch(
        /academyId is required/i,
      );
    });

    it('confirm enqueues processing, and the processor creates the user and assigns the role', async () => {
      const csv = [
        'firstName,lastName,email,academyId,roleId',
        `E,Five,${prefix}-e@example.com,${academyId},${academyOwnerRoleId}`,
      ].join('\n');

      const job = await service.upload(actorUserId, csvFile(csv));
      expect(job.validRows).toBe(1);

      const confirmed = await service.confirm(actorUserId, job.id);
      expect(confirmed.status).toBe('processing');
      expect(queuedJobIds).toContain(job.id);

      await processor.process(fakeJob(job.id));

      const finished = await service.getJobOrThrow(job.id);
      expect(finished.status).toBe('completed');
      expect(finished.succeededRows).toBe(1);

      const created = await raw.user.findUniqueOrThrow({
        where: { email: `${prefix}-e@example.com` },
      });
      expect(created.status).toBe('pending');

      const role = await raw.userRole.findFirst({
        where: { userId: created.id, academyId, roleId: academyOwnerRoleId },
      });
      expect(role).not.toBeNull();
    });

    it('a second confirm+process run does not duplicate the user or the role (idempotent)', async () => {
      const csv = [
        'firstName,lastName,email,academyId,roleId',
        `E,Five,${prefix}-e@example.com,${academyId},${academyOwnerRoleId}`,
      ].join('\n');

      const job = await service.upload(actorUserId, csvFile(csv));
      await service.confirm(actorUserId, job.id);
      await processor.process(fakeJob(job.id));

      const finished = await service.getJobOrThrow(job.id);
      expect(finished.status).toBe('completed');

      const matchingUsers = await raw.user.findMany({
        where: { email: `${prefix}-e@example.com` },
      });
      expect(matchingUsers).toHaveLength(1);
      const roles = await raw.userRole.findMany({
        where: { userId: matchingUsers[0]!.id, academyId, roleId: academyOwnerRoleId },
      });
      expect(roles).toHaveLength(1);
    });
  },
);
