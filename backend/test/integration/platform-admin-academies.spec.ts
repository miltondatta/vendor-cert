import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcademiesAdminService } from '../../src/modules/platform-administration/academies-admin.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { identityServices, systemRoleId } from '../support/identity';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.APP_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 04 §8/§9: the Academy registration → approval → activation →
 * suspension → termination lifecycle, against the real database (not
 * mocked) — proves the transition map, the self-review conflict check, and
 * that approved ≠ active (two distinct, deliberate admin steps).
 */
describe.skipIf(!canRun)(
  'Academy admin lifecycle (integration — requires a live, seeded database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const tenantContext = new TenantContextService(tenantPrisma);
    const raw = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    // notification_events has no DELETE grant for app_admin (append-only by
    // design, Milestone 13) — fixture cleanup needs the schema-owner
    // connection, the same precedent question_versions already established.
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const preferences = new NotificationPreferencesService(tenantContext);
    const notifications = new NotificationsService(admin, tenantContext, preferences, {
      add: async () => undefined,
    } as never);
    const fakeWebhooks = { dispatch: async () => undefined } as never;
    const { roleAssignment, sync } = identityServices(admin, tenantContext, audit);
    const service = new AcademiesAdminService(
      admin,
      audit,
      notifications,
      fakeWebhooks,
      roleAssignment,
      sync,
    );

    const prefix = 'academy-it';
    let reviewerUserId: string;
    let memberUserId: string;

    beforeAll(async () => {
      await admin.$connect();
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_application_events WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id LIKE '${prefix}-%' OR academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_application_documents WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);

      const reviewer = await raw.user.create({ data: { email: `${prefix}-reviewer@example.com` } });
      reviewerUserId = reviewer.id;
      const superAdminId = await systemRoleId(raw, 'platform', 'Super Admin');
      await raw.userRole.create({ data: { userId: reviewerUserId, roleId: superAdminId } });
      const member = await raw.user.create({ data: { email: `${prefix}-member@example.com` } });
      memberUserId = member.id;
    });

    afterAll(async () => {
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_application_events WHERE application_id IN (SELECT id FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%'))`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_applications WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM academy_members WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(
        `DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
      await admin.$disconnect();
      await raw.$disconnect();
      await owner.$disconnect();
    });

    it('registers an academy with status pending and an application pending_review', async () => {
      const { academy, application } = await service.register(reviewerUserId, {
        name: `${prefix}-Academy One`,
      });
      expect(academy.status).toBe('pending');
      expect(application.status).toBe('pending_review');
    });

    it('rejects an invalid transition (cannot activate before approval)', async () => {
      const { academy } = await service.register(reviewerUserId, { name: `${prefix}-Academy Two` });
      await expect(
        service.setAcademyStatus(reviewerUserId, academy.id, 'activate'),
      ).rejects.toThrow(/approved/i);
    });

    it('rejects self-review (reviewer is a member of the academy)', async () => {
      const { academy } = await service.register(reviewerUserId, {
        name: `${prefix}-Academy Three`,
      });
      await raw.userRole.create({
        data: {
          userId: memberUserId,
          academyId: academy.id,
          roleId: (
            await raw.role.findFirstOrThrow({ where: { scope: 'academy', name: 'Academy Owner' } })
          ).id,
          status: 'active',
        },
      });
      await expect(service.decide(memberUserId, academy.id, 'approve', {})).rejects.toThrow(
        /only a super admin/i,
      );
      const superAdminId = await systemRoleId(raw, 'platform', 'Super Admin');
      const { id } = await raw.userRole.create({
        data: { userId: memberUserId, roleId: superAdminId },
      });
      await expect(service.decide(memberUserId, academy.id, 'approve', {})).rejects.toThrow(
        /member of/i,
      );
      await raw.userRole.delete({ where: { id } });
    });

    it('full happy path: approve then activate then suspend then terminate', async () => {
      const { academy } = await service.register(reviewerUserId, {
        name: `${prefix}-Academy Four`,
        applicantUserId: memberUserId,
      });

      const approved = await service.decide(reviewerUserId, academy.id, 'approve', {});
      expect(approved.status).toBe('pending'); // approval alone does not activate
      expect(approved.applications[0]!.status).toBe('approved');

      const activated = await service.setAcademyStatus(reviewerUserId, academy.id, 'activate');
      expect(activated.status).toBe('active');

      const suspended = await service.setAcademyStatus(
        reviewerUserId,
        academy.id,
        'suspend',
        'policy violation',
      );
      expect(suspended.status).toBe('suspended');

      const reactivated = await service.setAcademyStatus(reviewerUserId, academy.id, 'activate');
      expect(reactivated.status).toBe('active');

      const terminated = await service.setAcademyStatus(
        reviewerUserId,
        academy.id,
        'terminate',
        'closed',
      );
      expect(terminated.status).toBe('terminated');

      await expect(
        service.setAcademyStatus(reviewerUserId, academy.id, 'activate'),
      ).rejects.toThrow();

      // Milestone 15 Part A — real notifications, not just the write path: the
      // applicant (bootstrapped Academy Owner) is notified of the approval,
      // and again of the suspend/terminate transitions.
      const notified = await raw.notificationEvent.findMany({
        where: { recipientUserId: memberUserId },
        orderBy: { createdAt: 'asc' },
      });
      expect(notified.map((n) => n.eventType)).toEqual([
        'academy.approved',
        'academy.suspended',
        'academy.terminated',
      ]);
    });

    it('reject requires a reason and also rejects the academy itself', async () => {
      const { academy } = await service.register(reviewerUserId, {
        name: `${prefix}-Academy Five`,
      });
      await expect(service.decide(reviewerUserId, academy.id, 'reject', {})).rejects.toThrow(
        /reason/i,
      );

      const rejected = await service.decide(reviewerUserId, academy.id, 'reject', {
        reason: 'incomplete',
      });
      expect(rejected.status).toBe('rejected');
      expect(rejected.applications[0]!.status).toBe('rejected');
    });

    it('history returns both application events and audit entries', async () => {
      const { academy } = await service.register(reviewerUserId, { name: `${prefix}-Academy Six` });
      await service.decide(reviewerUserId, academy.id, 'mark_under_review', {});
      await service.decide(reviewerUserId, academy.id, 'approve', {});

      const history = await service.history(academy.id);
      expect(history.applicationEvents.length).toBeGreaterThanOrEqual(3); // submitted, under_review, approved
      expect(history.auditEntries.some((e) => e.action === 'academy.application.approve')).toBe(
        true,
      );
    });
  },
);
