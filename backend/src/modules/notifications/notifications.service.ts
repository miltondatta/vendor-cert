import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { NotificationChannel, type Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { NotificationPreferencesService } from './notification-preferences.service';
import {
  MANDATORY_NOTIFICATION_EVENT_PREFIXES,
  NOTIFICATIONS_QUEUE,
  NotificationJobName,
  type NotificationDeliverJobData,
} from './notifications.constants';

export interface SendNotificationParams {
  recipientUserId: string;
  eventType: string;
  /** Defaults to the text before the first `.` in `eventType` (e.g. `corporate.employee.invited` -> `corporate`). */
  eventCategory?: string;
  /** Defaults to `[in_app]` — callers that also want email ask for it explicitly. */
  channels?: NotificationChannel[];
  payload?: Record<string, unknown>;
  referenceType?: string;
  referenceId?: string;
  academyId?: string;
  corporateId?: string;
}

function isMandatory(eventType: string): boolean {
  return MANDATORY_NOTIFICATION_EVENT_PREFIXES.some(
    (prefix) => eventType === prefix || eventType.startsWith(prefix),
  );
}

/**
 * Brief Part A §4 — the one notification entry point every business
 * module calls, replacing the per-feature ad hoc pattern Milestone 13's
 * `corporate/notification-events.service.ts` started with (that service
 * now delegates here — see `MILESTONE_15_REPORT.md` §1). Writes only via
 * `AdminPrismaService` (the `notification_events` table itself grants no
 * `app_user` INSERT, per Milestone 13's own design) and enqueues one
 * BullMQ job per created event for `NotificationsProcessor` (worker-only)
 * to actually render and deliver.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly preferences: NotificationPreferencesService,
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationDeliverJobData>,
  ) {}

  async send(params: SendNotificationParams) {
    const channels = params.channels ?? [NotificationChannel.in_app];
    const eventCategory = params.eventCategory ?? params.eventType.split('.')[0]!;
    const mandatory = isMandatory(params.eventType);
    const correlationId = randomUUID();

    const created = [];
    for (const channel of channels) {
      if (!mandatory || channel !== NotificationChannel.in_app) {
        const enabled = await this.preferences.resolve(
          params.recipientUserId,
          eventCategory,
          channel,
        );
        if (enabled === false) continue;
      }

      const event = await this.admin.notificationEvent.create({
        data: {
          recipientUserId: params.recipientUserId,
          corporateId: params.corporateId,
          academyId: params.academyId,
          eventType: params.eventType,
          channel,
          payload: params.payload as Prisma.InputJsonValue | undefined,
          referenceType: params.referenceType,
          referenceId: params.referenceId,
          correlationId,
          status: 'pending',
        },
      });
      await this.queue.add(NotificationJobName.Deliver, { eventId: event.id });
      created.push(event);
    }
    return created;
  }

  /** The recipient's own notification feed — routed through `TenantContextService` so `notification_events_select` RLS enforces (not just filters) that it only ever returns events addressed to the caller. */
  async listMine(recipientUserId: string, query: PaginationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: recipientUserId }, async (tx) => {
      const where = { recipientUserId };
      const [data, total] = await Promise.all([
        tx.notificationEvent.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
        tx.notificationEvent.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }
}
