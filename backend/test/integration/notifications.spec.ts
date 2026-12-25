import { PrismaClient, NotificationChannel } from '@prisma/client';
import type { Job } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotificationPreferencesService } from '../../src/modules/notifications/notification-preferences.service';
import { NotificationProviderRegistry } from '../../src/modules/notifications/notification-provider-registry.service';
import { NotificationTemplatesService } from '../../src/modules/notifications/notification-templates.service';
import { NotificationsProcessor } from '../../src/modules/notifications/notifications.processor';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import type { NotificationDeliverJobData } from '../../src/modules/notifications/notifications.constants';
import { InAppNotificationProvider } from '../../src/modules/notifications/providers/in-app-notification-provider.service';
import { EmailNotificationProvider } from '../../src/modules/notifications/providers/email-notification-provider.service';
import { NotificationProviderError } from '../../src/modules/notifications/notification-provider.interface';
import { AuditService } from '../../src/modules/audit/audit.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import { TenantContextService } from '../../src/prisma/tenant-context.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';

const canRun = Boolean(
  process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL,
);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

function fakeSmtpConfig() {
  const smtp = {
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : undefined,
    user: process.env.SMTP_USER || undefined,
    password: process.env.SMTP_PASSWORD || undefined,
    from: process.env.SMTP_FROM,
  };
  return { get: () => smtp } as never;
}

function fakeJob(eventId: string, attemptsMade = 0, attempts = 5): Job<NotificationDeliverJobData> {
  return {
    data: { eventId },
    attemptsMade,
    opts: { attempts },
    timestamp: Date.now(),
  } as unknown as Job<NotificationDeliverJobData>;
}

/**
 * Milestone 15 Part A — the centralized notification infrastructure, end
 * to end against the real database and the real SMTP endpoint that has
 * been configured in `.env` since Milestone 02 but never used by any code
 * until this milestone (the same "existing, unused config" pattern
 * Milestone 14 found for S3). Proves: in-app delivery is immediate and
 * self-contained; email delivery is a real SMTP round trip, never a
 * fabricated `sent`; a disabled preference genuinely skips a channel
 * except for a mandatory event's `in_app` row; recipient-only RLS on
 * `notification_events`; an unconfigured channel (SMS) resolves to the
 * honest `unavailable` terminal status; and a transient provider failure
 * is retried by rethrowing until the job's last allowed attempt, at which
 * point — and only then — the event becomes permanently `failed`.
 */
describe.skipIf(!canRun)(
  'Notifications (integration — requires a live, seeded database and SMTP endpoint)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const tenantPrisma = new TenantPrismaService(
      fakeConfig(process.env.APP_DATABASE_URL as string),
    );
    const tenantContext = new TenantContextService(tenantPrisma);
    const raw = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const preferences = new NotificationPreferencesService(tenantContext);
    const templates = new NotificationTemplatesService(admin, audit);
    const inApp = new InAppNotificationProvider();
    const email = new EmailNotificationProvider(fakeSmtpConfig());
    const registry = new NotificationProviderRegistry(inApp, email);
    const processor = new NotificationsProcessor(admin, registry, templates);

    const queuedJobs: NotificationDeliverJobData[] = [];
    const fakeQueue = {
      add: async (_name: string, data: NotificationDeliverJobData) => queuedJobs.push(data),
    };
    const notifications = new NotificationsService(
      admin,
      tenantContext,
      preferences,
      fakeQueue as never,
    );

    const prefix = 'notif-it';
    let recipientUserId: string;
    let otherUserId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM notification_events WHERE recipient_user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM notification_preferences WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM notification_template_versions WHERE template_id IN (SELECT id FROM notification_templates WHERE event_type LIKE '${prefix}.%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM notification_templates WHERE event_type LIKE '${prefix}.%'`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}-%'`);
    }

    beforeAll(async () => {
      await cleanup();
      const recipient = await raw.user.create({
        data: { email: `${prefix}-recipient@example.com`, status: 'active' },
      });
      recipientUserId = recipient.id;
      const other = await raw.user.create({
        data: { email: `${prefix}-other@example.com`, status: 'active' },
      });
      otherUserId = other.id;
    });

    afterAll(async () => {
      await cleanup();
      await raw.$disconnect();
    });

    it('in_app channel delivers immediately — the row itself is the delivery', async () => {
      const [event] = await notifications.send({
        recipientUserId,
        eventType: `${prefix}.welcome`,
        payload: { name: 'Ada' },
      });
      expect(event!.channel).toBe(NotificationChannel.in_app);
      expect(event!.status).toBe('pending');
      expect(queuedJobs.length).toBe(1);

      await processor.process(fakeJob(queuedJobs[0]!.eventId));
      const updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event!.id } });
      expect(updated.status).toBe('delivered');
      expect(updated.provider).toBe('in-app');
    });

    it('email channel delivers through the real, configured SMTP endpoint', async () => {
      const [event] = await notifications.send({
        recipientUserId,
        eventType: `${prefix}.email_test`,
        channels: [NotificationChannel.email],
        payload: { amount: '42' },
      });
      await processor.process(fakeJob(queuedJobs[queuedJobs.length - 1]!.eventId));
      const updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event!.id } });
      expect(updated.status).toBe('sent');
      expect(updated.provider).toBe('smtp');
      expect(updated.sentAt).not.toBeNull();
    });

    it('a template is resolved and rendered before sending', async () => {
      const template = await templates.create(recipientUserId, {
        eventType: `${prefix}.templated`,
        channel: NotificationChannel.email,
      });
      await templates.addVersion(recipientUserId, template.id, {
        subjectTemplate: 'Hello {{name}}',
        bodyTemplate: 'Your code is {{code}}.',
      });
      const current = await templates.resolveCurrentVersion(
        `${prefix}.templated`,
        NotificationChannel.email,
      );
      expect(current).toBeNull(); // not yet activated

      const [withVersion] = await templates.list(`${prefix}.templated`);
      await templates.activateVersion(recipientUserId, template.id, withVersion!.versions[0]!.id);

      const [event] = await notifications.send({
        recipientUserId,
        eventType: `${prefix}.templated`,
        channels: [NotificationChannel.email],
        payload: { name: 'Ada', code: 'XYZ-9' },
      });
      await processor.process(fakeJob(queuedJobs[queuedJobs.length - 1]!.eventId));
      const updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event!.id } });
      expect(updated.status).toBe('sent');
      expect(updated.templateId).toBe(template.id);
    });

    it('a disabled preference skips that channel, except in_app for a mandatory event', async () => {
      await preferences.set(recipientUserId, {
        eventCategory: prefix,
        channel: NotificationChannel.in_app,
        enabled: false,
      });

      const ordinary = await notifications.send({
        recipientUserId,
        eventType: `${prefix}.ordinary`,
        eventCategory: prefix,
      });
      expect(ordinary.length).toBe(0);

      const mandatory = await notifications.send({
        recipientUserId,
        eventType: 'academy.suspended',
        eventCategory: prefix,
      });
      expect(mandatory.length).toBe(1);
      expect(mandatory[0]!.channel).toBe(NotificationChannel.in_app);
    });

    it('listMine is recipient-only — RLS, not just a filter', async () => {
      const mine = await notifications.listMine(recipientUserId, { page: 1, pageSize: 50 });
      expect(mine.data.length).toBeGreaterThan(0);
      expect(mine.data.every((e) => e.recipientUserId === recipientUserId)).toBe(true);

      const theirs = await notifications.listMine(otherUserId, { page: 1, pageSize: 50 });
      expect(theirs.data.length).toBe(0);
    });

    it('an unconfigured channel (sms) resolves to the honest "unavailable" status, never a fabricated send', async () => {
      const event = await admin.notificationEvent.create({
        data: {
          recipientUserId,
          eventType: `${prefix}.sms_test`,
          channel: NotificationChannel.sms,
          status: 'pending',
        },
      });
      await processor.process(fakeJob(event.id));
      const updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event.id } });
      expect(updated.status).toBe('unavailable');
    });

    it('a transient provider failure is retried by rethrowing, then becomes failed only on the last attempt', async () => {
      const event = await admin.notificationEvent.create({
        data: {
          recipientUserId,
          eventType: `${prefix}.flaky`,
          channel: NotificationChannel.email,
          status: 'pending',
        },
      });
      const flakyProvider = {
        name: 'flaky',
        channel: NotificationChannel.email,
        isAvailable: () => true,
        send: async () => {
          throw new NotificationProviderError(
            'simulated transient failure',
            'send_failed',
            'flaky',
          );
        },
      };
      const flakyRegistry = {
        resolve: () => flakyProvider,
      } as unknown as NotificationProviderRegistry;
      const flakyProcessor = new NotificationsProcessor(admin, flakyRegistry, templates);

      await expect(flakyProcessor.process(fakeJob(event.id, 0, 2))).rejects.toThrow(
        /simulated transient failure/,
      );
      let updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event.id } });
      expect(updated.status).toBe('pending');

      await flakyProcessor.process(fakeJob(event.id, 1, 2));
      updated = await raw.notificationEvent.findUniqueOrThrow({ where: { id: event.id } });
      expect(updated.status).toBe('failed');
    });
  },
);
