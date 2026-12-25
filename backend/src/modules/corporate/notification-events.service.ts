import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';

/**
 * Brief §15: "Corporate notifications and invitations... integrate with
 * the existing notification framework." No such framework exists —
 * `NotificationsModule` is an unimplemented Milestone 02 placeholder
 * (confirmed by inspection before writing this). This is the honest,
 * minimal real piece: a persisted outbox row per notifiable event, with
 * no actual email/SMS provider call (status resolves to `unavailable`,
 * never a false `sent`) — the same documented-gap standard M12 set for
 * its own non-live payment providers. Written via `AdminPrismaService`
 * only (service-layer call sites), never a direct `app_user` write.
 */
@Injectable()
export class NotificationEventsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async record(params: {
    recipientUserId: string;
    corporateId?: string;
    eventType: string;
    payload?: Record<string, unknown>;
    referenceType?: string;
    referenceId?: string;
  }) {
    return this.admin.notificationEvent.create({
      data: {
        recipientUserId: params.recipientUserId,
        corporateId: params.corporateId,
        eventType: params.eventType,
        payload: params.payload as Prisma.InputJsonValue | undefined,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        status: 'unavailable',
      },
    });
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
