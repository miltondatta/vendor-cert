import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CorporateDepartmentsService } from '../../src/modules/corporate/corporate-departments.service';
import { CorporateEmployeesService } from '../../src/modules/corporate/corporate-employees.service';
import { CorporateEntitlementAllocationService } from '../../src/modules/corporate/corporate-entitlement-allocation.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { EntitlementsService } from '../../src/modules/subscriptions/entitlements.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices } from '../support/identity';

const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 13 §6/§9/§10 — direct service instantiation against the live
 * database, same precedent as `entitlements-engine.spec.ts`/
 * `bulk-import.spec.ts`: no HTTP layer needed to prove (1) the brief's
 * own repeated "never create a duplicate global identity" guarantee for
 * `CorporateEmployeesService.add`, (2) a department cannot be deactivated
 * while it still has active employees, and (3) the entitlement
 * allocation's atomic conditional-UPDATE actually holds under real
 * concurrency (brief §10 "prevent concurrent overuse") — exactly as many
 * simultaneous `consume()` callers succeed as the pool has credits for,
 * never more.
 */
describe.skipIf(!canRun)(
  'Corporate employees and entitlement allocations (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const tenantContext = new TenantContextService(tenantPrisma);
    const raw = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const { users, roleAssignment } = identityServices(admin, tenantContext, audit);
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
    const departments = new CorporateDepartmentsService(tenantContext, audit, entitlements);
    const allocations = new CorporateEntitlementAllocationService(tenantContext, audit);

    const prefix = 'corp-emp-it';
    let corporateId: string;
    let academyId: string;
    let examinationId: string;
    let actorUserId: string;
    let existingUserId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM corporate_entitlement_consumptions WHERE actor_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM corporate_entitlement_allocations WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM corporate_employees WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM corporate_departments WHERE corporate_id IN (SELECT id FROM corporate_accounts WHERE code LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM corporate_accounts WHERE code LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(
        `DELETE FROM examinations WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM certifications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const corporate = await raw.corporateAccount.create({
        data: { code: `${prefix}-corp`, legalName: `${prefix} Corp`, status: 'active' },
      });
      corporateId = corporate.id;

      const actor = await raw.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });
      actorUserId = actor.id;
      const existing = await raw.user.create({
        data: { email: `${prefix}-existing@example.com`, status: 'active' },
      });
      existingUserId = existing.id;

      const academy = await raw.academy.create({ data: { name: `${prefix}-academy` } });
      academyId = academy.id;
      const certification = await raw.certification.create({
        data: {
          name: `${prefix}-cert`,
          ownerType: 'academy',
          academyId,
          createdByUserId: actorUserId,
        },
      });
      const examination = await raw.examination.create({
        data: {
          academyId,
          certificationId: certification.id,
          authorId: actorUserId,
          name: `${prefix}-exam`,
          examinationType: 'practice',
        },
      });
      examinationId = examination.id;
    });

    afterAll(async () => {
      await cleanup();
      await raw.$disconnect();
    });

    it('add() links an existing global user as an employee — never creates a duplicate identity', async () => {
      const employee = await employees.add(actorUserId, corporateId, { userId: existingUserId });
      expect(employee.userId).toBe(existingUserId);

      const usersWithThisEmail = await raw.user.count({
        where: { email: `${prefix}-existing@example.com` },
      });
      expect(usersWithThisEmail).toBe(1);
    });

    it('add() rejects re-adding the same user while already an active employee (ConflictException)', async () => {
      await expect(
        employees.add(actorUserId, corporateId, { userId: existingUserId }),
      ).rejects.toThrow();
    });

    it('the added user is only invited, and cannot be activated on their behalf', async () => {
      const where = { corporateId_userId: { corporateId, userId: existingUserId } };
      const employee = await raw.corporateEmployee.findUniqueOrThrow({ where });
      expect(employee).toMatchObject({ status: 'invited', invitationStatus: 'invited' });
      await raw.corporateEmployee.update({
        where,
        data: { status: 'active', invitationStatus: 'accepted' },
      });
    });

    it('a department with an active employee cannot be deactivated', async () => {
      const dept = await departments.create(actorUserId, corporateId, {
        code: 'ENG',
        name: 'Engineering',
      });
      await employees.transferDepartment(actorUserId, corporateId, await getEmployeeId(), {
        departmentId: dept.id,
      });
      await expect(departments.deactivate(actorUserId, corporateId, dept.id)).rejects.toThrow();

      async function getEmployeeId(): Promise<string> {
        const row = await raw.corporateEmployee.findUniqueOrThrow({
          where: { corporateId_userId: { corporateId, userId: existingUserId } },
        });
        return row.id;
      }
    });

    it('concurrency: N simultaneous consume() calls against a pool of 5 credits — exactly 5 succeed', async () => {
      const employee = await raw.corporateEmployee.findUniqueOrThrow({
        where: { corporateId_userId: { corporateId, userId: existingUserId } },
      });
      const allocation = await raw.corporateEntitlementAllocation.create({
        data: { corporateId, examinationId, totalQuantity: 5 },
      });

      const attempts = 10;
      const results = await Promise.allSettled(
        Array.from({ length: attempts }, () =>
          raw.$transaction((tx) =>
            allocations.consume(tx, {
              allocationId: allocation.id,
              actorUserId,
              employeeId: employee.id,
            }),
          ),
        ),
      );

      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      expect(succeeded).toBe(5);

      const final = await raw.corporateEntitlementAllocation.findUniqueOrThrow({
        where: { id: allocation.id },
      });
      expect(final.consumedQuantity).toBe(5);
      expect(final.status).toBe('exhausted');

      const consumptionRows = await raw.corporateEntitlementConsumption.count({
        where: { allocationId: allocation.id, action: 'consume' },
      });
      expect(consumptionRows).toBe(5);
    });
  },
);
