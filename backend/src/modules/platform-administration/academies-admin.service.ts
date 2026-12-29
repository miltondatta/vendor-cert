import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AcademyStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WebhooksDispatchService } from '../integrations/webhooks-dispatch.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { ListAcademiesQueryDto } from './dto/list-academies-query.dto';

const ACADEMY_OWNER_ROLE_NAME = 'Academy Owner';
type AcademyLifecycleAction = 'activate' | 'suspend' | 'terminate';

/**
 * Looking up Academies, and suspending, reactivating and terminating them.
 * An Academy is created and first opened only through an application: see
 * modules/organization-applications.
 */
@Injectable()
export class AcademiesAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly webhooks: WebhooksDispatchService,
  ) {}

  async list(query: ListAcademiesQueryDto) {
    const where: Record<string, unknown> = {};
    if (query.status) where.status = query.status;
    if (query.q) where.name = { contains: query.q, mode: 'insensitive' };

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.academy.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.academy.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(academyId: string) {
    const academy = await this.admin.academy.findUnique({
      where: { id: academyId },
      include: {
        applications: {
          orderBy: { createdAt: 'desc' },
          // Its contents are for reviewers: platform-admin/organization-applications.
          select: { id: true, reference: true, status: true, submittedAt: true, decidedAt: true },
        },
      },
    });
    if (!academy) throw new NotFoundException('Academy not found.');
    return academy;
  }

  async history(academyId: string) {
    await this.getById(academyId);
    return this.admin.auditLog.findMany({
      where: {
        academyId,
        OR: [{ action: { startsWith: 'academy.' } }, { action: { startsWith: 'application.' } }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async setAcademyStatus(
    actorUserId: string,
    academyId: string,
    action: AcademyLifecycleAction,
    reason?: string,
  ) {
    const academy = await this.admin.academy.findUnique({ where: { id: academyId } });
    if (!academy) throw new NotFoundException('Academy not found.');

    const transitions: Record<
      AcademyLifecycleAction,
      { from: AcademyStatus[]; to: AcademyStatus }
    > = {
      // Not from `pending`: only an approved application opens an Academy.
      activate: { from: ['suspended'], to: 'active' },
      suspend: { from: ['active'], to: 'suspended' },
      terminate: { from: ['active', 'suspended'], to: 'terminated' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(academy.status)) {
      throw new BadRequestException(
        `Cannot ${action} an academy whose current status is "${academy.status}".`,
      );
    }

    await this.admin.academy.update({ where: { id: academyId }, data: { status: transition.to } });

    await this.audit.record({
      actorUserId,
      action: `academy.${action}`,
      targetType: 'academy',
      targetId: academyId,
      academyId,
      metadata: { previousStatus: academy.status, newStatus: transition.to, reason },
    });

    if (action === 'suspend' || action === 'terminate') {
      const owners = await this.admin.userRole.findMany({
        where: { academyId, status: 'active', role: { name: ACADEMY_OWNER_ROLE_NAME } },
        select: { userId: true },
      });
      for (const owner of owners) {
        await this.notifications.send({
          recipientUserId: owner.userId,
          academyId,
          eventType: `academy.${transition.to}`,
          eventCategory: 'academy',
          payload: { academyId, reason },
        });
      }
      await this.webhooks.dispatch({
        academyId,
        eventType: `academy.${transition.to}`,
        payload: { academyId, reason: reason ?? null },
      });
    }

    return this.getById(academyId);
  }
}
