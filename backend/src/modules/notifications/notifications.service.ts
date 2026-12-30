import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { NotificationChannel, type NotificationEvent, type Prisma } from '@prisma/client';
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
  /**
   * One logical key per (recipient, event); a channel suffix is added
   * automatically. A second `record`/`send` with the same key is a no-op —
   * the unique index on `notification_events.dedupe_key` rejects the
   * insert before it is ever queued. Only an idempotent sweep (Phase 5A
   * §6) sets this; every other caller leaves it unset.
   */
  dedupeKey?: string;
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
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly preferences: NotificationPreferencesService,
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationDeliverJobData>,
  ) {}

  async send(params: SendNotificationParams) {
    const events = await this.record(this.admin, params);
    for (const { id } of events) await this.queue.add(NotificationJobName.Deliver, { eventId: id });
    return events;
  }

  /**
   * Only writes the notifications. Pass the transaction of the change they
   * report, so that neither exists without the other, and call `deliver`
   * after it commits. What does not reach the queue then is picked up by
   * `requeueStranded`.
   */
  async record(
    tx: Prisma.TransactionClient,
    params: SendNotificationParams,
  ): Promise<NotificationEvent[]> {
    const channels = params.channels ?? [NotificationChannel.in_app];
    const eventCategory = params.eventCategory ?? params.eventType.split('.')[0]!;
    const mandatory = isMandatory(params.eventType);
    const correlationId = randomUUID();

    const created: NotificationEvent[] = [];
    for (const channel of channels) {
      if (!mandatory || channel !== NotificationChannel.in_app) {
        const enabled = await this.preferences.resolve(
          params.recipientUserId,
          eventCategory,
          channel,
        );
        if (enabled === false) continue;
      }

      try {
        const event = await tx.notificationEvent.create({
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
            dedupeKey: params.dedupeKey ? `${params.dedupeKey}:${channel}` : undefined,
          },
        });
        created.push(event);
      } catch (error) {
        // Unique violation on dedupe_key: this exact reminder already exists. Safe no-op.
        if (!params.dedupeKey || (error as { code?: string }).code !== 'P2002') throw error;
      }
    }
    return created;
  }

  /** Never throws: a decision stands whether or not its notifications can be queued now. */
  async deliver(events: readonly { id: string }[]): Promise<void> {
    for (const { id } of events) {
      try {
        await this.queue.add(NotificationJobName.Deliver, { eventId: id });
      } catch {
        this.logger.error({ event: 'notification.not_queued', eventId: id });
      }
    }
  }

  /** Worker process, every minute: recorded, but never handed to the queue. */
  async requeueStranded(now = new Date()): Promise<number> {
    const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);
    const stranded = await this.admin.notificationEvent.findMany({
      where: {
        status: 'pending',
        attempts: 0,
        createdAt: { lte: minutesAgo(5), gte: minutesAgo(3 * 24 * 60) },
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: { id: true },
    });
    for (const { id } of stranded) {
      // The same job id each minute, so a slow queue does not collect copies.
      await this.queue.add(
        NotificationJobName.Deliver,
        { eventId: id },
        { jobId: `stranded-${id}` },
      );
    }
    return stranded.length;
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
