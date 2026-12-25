import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Job } from 'bullmq';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CorporateEmployeesService } from '../../src/modules/corporate/corporate-employees.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import type { EmployeeImportProcessJobData } from '../../src/modules/corporate/employee-import.constants';
import { EmployeeImportProcessor } from '../../src/modules/corporate/employee-import.processor';
import { EmployeeImportService } from '../../src/modules/corporate/employee-import.service';
import { RoleAssignmentService } from '../../src/modules/identity/role-assignment.service';
import { UsersService } from '../../src/modules/identity/users.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeJob(jobId: string): Job<EmployeeImportProcessJobData> {
  return { data: { jobId }, timestamp: Date.now() } as unknown as Job<EmployeeImportProcessJobData>;
}

function csvFile(contents: string, name = 'employees.csv') {
  return {
    buffer: Buffer.from(contents, 'utf-8'),
    originalname: name,
    size: Buffer.byteLength(contents),
  };
}

/**
 * Milestone 13 §7 — upload → validate → confirm → process (via a directly
 * invoked `EmployeeImportProcessor`, not a real BullMQ worker — the queue
 * wiring itself is proven separately by test/integration/queue.spec.ts
 * and the manual worker-boot check recorded in MILESTONE_13_REPORT.md),
 * against the real database. Proves the brief's "existing user → link,
 * new email → invite, never a duplicate identity" guarantee end to end.
 */
describe.skipIf(!canRun)(
  'Employee bulk import (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const tenantContext = new TenantContextService(tenantPrisma);
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    /** Schema-owning connection for cleanup — `employee_import_rows`/`employee_import_jobs` grant `app_admin` no DELETE (append-only-by-convention), same precedent as other specs' `owner` client. */
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const users = new UsersService(admin, audit);
    const roleAssignment = new RoleAssignmentService(admin, tenantContext, audit);
    const entitlements = new EntitlementsService(admin);
    const notificationPreferences = new NotificationPreferencesService(tenantContext);
    const fakeNotificationQueue = { add: async () => undefined } as never;
    const notifications = new NotificationsService(
      admin,
      tenantContext,
      notificationPreferences,
      fakeNotificationQueue,
    );
    const fakeWebhooks = { dispatch: async () => undefined } as never;
    const employees = new CorporateEmployeesService(
      tenantContext,
      tenantPrisma,
      users,
      roleAssignment,
      audit,
      entitlements,
      notifications,
      fakeWebhooks,
    );
    const processor = new EmployeeImportProcessor(admin, employees, audit);

    const prefix = 'emp-import-it';
    const queuedJobIds: string[] = [];
    const fakeQueue = {
      add: async (_name: string, data: EmployeeImportProcessJobData) =>
        queuedJobIds.push(data.jobId),
    };
    const service = new EmployeeImportService(tenantContext, audit, fakeQueue as never);

    let actorUserId: string;
    let corporateId: string;
    let existingUserId: string;

    async function cleanup() {
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM employee_import_rows WHERE job_id IN (SELECT id FROM employee_import_jobs WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM employee_import_jobs WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE code LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await cleanup();
      const actor = await raw.user.create({ data: { email: `${prefix}-actor@example.com` } });
      actorUserId = actor.id;
      const existing = await raw.user.create({ data: { email: `${prefix}-existing@example.com` } });
      existingUserId = existing.id;
      const corporate = await raw.corporateAccount.create({
        data: { code: `${prefix}-corp`, legalName: `${prefix} Corp`, status: 'active' },
      });
      corporateId = corporate.id;
    });

    afterAll(async () => {
      await cleanup();
      await raw.$disconnect();
      await owner.$disconnect();
    });

    it('upload parses and validates rows, flagging an in-file duplicate email as invalid', async () => {
      const csv = [
        'email,firstname,lastname',
        `${prefix}-existing@example.com,Exist,Ing`,
        `${prefix}-new@example.com,New,Hire`,
        `${prefix}-new@example.com,Dup,Licate`,
      ].join('\n');

      const job = await service.upload(actorUserId, corporateId, csvFile(csv));
      expect(job.totalRows).toBe(3);
      expect(job.validRows).toBe(2);
      expect(job.invalidRows).toBe(1);
      expect(job.status).toBe('awaiting_confirmation');
    });

    it('confirm enqueues processing, and the processor links the existing user and invites the new one — never a duplicate identity', async () => {
      const jobs = await raw.employeeImportJob.findMany({ where: { corporateId } });
      expect(jobs).toHaveLength(1);
      const jobId = jobs[0]!.id;

      await service.confirm(actorUserId, corporateId, jobId);
      expect(queuedJobIds).toContain(jobId);

      await processor.process(fakeJob(jobId));

      const completed = await raw.employeeImportJob.findUniqueOrThrow({ where: { id: jobId } });
      expect(completed.status).toBe('completed');
      expect(completed.succeededRows).toBe(2);
      expect(completed.failedRows).toBe(0);

      const rows = await raw.employeeImportRow.findMany({
        where: { jobId },
        orderBy: { rowNumber: 'asc' },
      });
      const linkedRow = rows.find((r) => r.email === `${prefix}-existing@example.com`);
      expect(linkedRow?.status).toBe('linked_existing');
      expect(linkedRow?.resultUserId).toBe(existingUserId);

      const createdRow = rows.find(
        (r) => r.email === `${prefix}-new@example.com` && r.status !== 'invalid',
      );
      expect(createdRow?.status).toBe('created');

      const totalUsersWithExistingEmail = await raw.user.count({
        where: { email: `${prefix}-existing@example.com` },
      });
      expect(totalUsersWithExistingEmail).toBe(1);

      const employeeCount = await raw.corporateEmployee.count({ where: { corporateId } });
      expect(employeeCount).toBe(2);
    });
  },
);
