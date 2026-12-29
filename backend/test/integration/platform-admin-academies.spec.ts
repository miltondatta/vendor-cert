import { type AcademyStatus, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AcademiesAdminService } from '../../src/modules/platform-administration/academies-admin.service';
import { AuditService } from '../../src/modules/audit/audit.service';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.APP_DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/** Suspending, reactivating and terminating an Academy, against the real database. */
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
    const service = new AcademiesAdminService(admin, audit, notifications, fakeWebhooks);

    const prefix = 'academy-it';
    let reviewerUserId: string;
    let memberUserId: string;

    beforeAll(async () => {
      await admin.$connect();
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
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
      const member = await raw.user.create({ data: { email: `${prefix}-member@example.com` } });
      memberUserId = member.id;
    });

    afterAll(async () => {
      await owner.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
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

    const academy = (name: string, status: AcademyStatus) =>
      raw.academy.create({ data: { name: `${prefix}-${name}`, status } });

    it('suspends, reactivates and terminates, and tells the Owner', async () => {
      const { id } = await academy('One', 'active');
      const role = await raw.role.findFirstOrThrow({
        where: { scope: 'academy', name: 'Academy Owner', academyId: null },
      });
      await raw.userRole.create({
        data: { userId: memberUserId, academyId: id, roleId: role.id },
      });
      const to = async (action: 'activate' | 'suspend' | 'terminate') =>
        (await service.setAcademyStatus(reviewerUserId, id, action, 'policy')).status;
      expect(await to('suspend')).toBe('suspended');
      expect(await to('activate')).toBe('active');
      expect(await to('terminate')).toBe('terminated');
      await expect(to('activate')).rejects.toThrow(/cannot activate/i);

      const notified = await raw.notificationEvent.findMany({
        where: { recipientUserId: memberUserId },
        orderBy: { createdAt: 'asc' },
      });
      expect(notified.map((n) => n.eventType)).toEqual(['academy.suspended', 'academy.terminated']);
      expect(await service.history(id)).toHaveLength(3);
    });

    it.each(['pending', 'rejected', 'withdrawn'] as const)(
      'cannot open a %s academy: only an approved application does that',
      async (status) => {
        const { id } = await academy(status, status);
        for (const action of ['activate', 'suspend', 'terminate'] as const) {
          await expect(service.setAcademyStatus(reviewerUserId, id, action)).rejects.toThrow(
            /whose current status/,
          );
        }
      },
    );
  },
);
