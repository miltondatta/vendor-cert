import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { NotificationChannel } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { NotificationProviderError } from './notification-provider.interface';
import { NotificationProviderRegistry } from './notification-provider-registry.service';
import { DEFAULT_TEMPLATES } from './default-templates';
import { NotificationTemplatesService } from './notification-templates.service';
import { renderNotificationTemplate } from './notification-template-renderer';
import {
  MAX_NOTIFICATION_ATTEMPTS,
  NOTIFICATIONS_QUEUE,
  type NotificationDeliverJobData,
} from './notifications.constants';

/**
 * Brief Part A §7 — real delivery, real status tracking, real retry
 * (never a fabricated `sent`/`delivered`). A transient provider failure
 * (`kind: 'send_failed'`) is rethrown so BullMQ's own `attempts`/backoff
 * (configured in `queue.module.ts`/`queue-worker.module.ts`) actually
 * retries the job; the event's own `status` only flips to the terminal
 * `failed` once this was the job's last allowed attempt — never earlier,
 * so a mid-retry event still reads as `pending`, not falsely `failed`.
 * `kind: 'unavailable'` (no provider configured at all) is terminal
 * immediately — retrying cannot make a missing credential appear.
 */
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly registry: NotificationProviderRegistry,
    private readonly templates: NotificationTemplatesService,
  ) {
    super();
  }

  async process(job: Job<NotificationDeliverJobData>): Promise<void> {
    const { eventId } = job.data;
    const event = await this.admin.notificationEvent.findUnique({
      where: { id: eventId },
      include: { recipient: true },
    });
    if (!event) {
      this.logger.warn(`Notification event ${eventId} no longer exists; skipping.`);
      return;
    }
    // Queued a second time by requeueStranded while the first job was waiting.
    if (event.status === 'sent' || event.status === 'delivered') return;

    await this.admin.notificationEvent.update({
      where: { id: eventId },
      data: { status: 'processing', attempts: { increment: 1 } },
    });

    const provider = this.registry.resolve(event.channel);
    if (!provider || !provider.isAvailable()) {
      await this.admin.notificationEvent.update({
        where: { id: eventId },
        data: {
          status: 'unavailable',
          lastError: `No available provider for channel ${event.channel}.`,
        },
      });
      return;
    }

    const templateVersion = event.templateId
      ? await this.admin.notificationTemplateVersion.findFirst({
          where: { templateId: event.templateId, isCurrent: true },
        })
      : await this.templates.resolveCurrentVersion(event.eventType, event.channel);
    const payload = (event.payload as Record<string, unknown> | null) ?? {};
    const standard = templateVersion ? undefined : DEFAULT_TEMPLATES[event.eventType];
    const bodyTemplate = templateVersion?.bodyTemplate ?? standard?.body;
    const subjectTemplate = templateVersion?.subjectTemplate ?? standard?.subject;
    const body = bodyTemplate
      ? renderNotificationTemplate(bodyTemplate, payload)
      : `Event: ${event.eventType}\n${JSON.stringify(payload)}`;
    const subject = subjectTemplate
      ? // Values can be free text; a line break would forge a mail header.
        renderNotificationTemplate(subjectTemplate, payload).replace(/[\r\n]+/g, ' ')
      : event.channel === NotificationChannel.email
        ? `Notification: ${event.eventType}`
        : undefined;

    try {
      const result = await provider.send({
        recipientUserId: event.recipientUserId,
        recipientEmail: event.recipient.email,
        subject,
        body,
        correlationId: event.correlationId ?? eventId,
      });
      await this.admin.notificationEvent.update({
        where: { id: eventId },
        data: {
          status: event.channel === NotificationChannel.in_app ? 'delivered' : 'sent',
          provider: provider.name,
          sentAt: new Date(),
          deliveredAt: event.channel === NotificationChannel.in_app ? new Date() : null,
          lastError: null,
          templateId: templateVersion?.templateId ?? event.templateId,
        },
      });
      void result;
    } catch (error) {
      const providerError =
        error instanceof NotificationProviderError
          ? error
          : new NotificationProviderError(
              error instanceof Error ? error.message : 'Unknown error',
              'send_failed',
              provider.name,
            );

      if (providerError.kind === 'unavailable') {
        await this.admin.notificationEvent.update({
          where: { id: eventId },
          data: { status: 'unavailable', lastError: providerError.message },
        });
        return;
      }

      const isLastAttempt =
        (job.attemptsMade ?? 0) + 1 >= (job.opts.attempts ?? MAX_NOTIFICATION_ATTEMPTS);
      await this.admin.notificationEvent.update({
        where: { id: eventId },
        data: { status: isLastAttempt ? 'failed' : 'pending', lastError: providerError.message },
      });
      if (!isLastAttempt) throw providerError;
      this.logger.error(`Notification ${eventId} permanently failed: ${providerError.message}`);
    }
  }
}
