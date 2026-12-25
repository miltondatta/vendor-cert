import { Injectable, NotFoundException } from '@nestjs/common';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateOverrideDto } from './dto/create-override.dto';
import { SubscriptionLifecycleTriggerService } from './subscription-lifecycle-trigger.service';

/**
 * Brief §11 — "Only authorized platform roles may create or modify
 * overrides," enforced entirely at the controller (`plan.manage`), not
 * here. The partial unique index
 * (`subscriber_entitlement_overrides_one_active`) is what actually
 * enforces "a new override supersedes rather than stacks" — `create`
 * here revokes any existing active override for the same
 * subscriber+feature first, inside one transaction, so the index is
 * never even tested against a real conflict in the normal path.
 */
@Injectable()
export class OverridesAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly lifecycleTrigger: SubscriptionLifecycleTriggerService,
  ) {}

  async list(query: PaginationQueryDto & { subscriberType?: string; subscriberId?: string }) {
    const { skip, take } = paginationArgs(query);
    const where = {
      ...(query.subscriberType ? { subscriberType: query.subscriberType as never } : {}),
      ...(query.subscriberId ? { subscriberId: query.subscriberId } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.subscriberEntitlementOverride.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.admin.subscriberEntitlementOverride.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async create(actorUserId: string, dto: CreateOverrideDto) {
    const override = await this.admin.$transaction(async (tx) => {
      const existing = await tx.subscriberEntitlementOverride.findFirst({
        where: {
          subscriberType: dto.subscriberType,
          subscriberId: dto.subscriberId,
          featureKey: dto.featureKey,
          revokedAt: null,
        },
      });
      if (existing) {
        await tx.subscriberEntitlementOverride.update({
          where: { id: existing.id },
          data: { revokedAt: new Date(), revokedById: actorUserId },
        });
      }
      return tx.subscriberEntitlementOverride.create({
        data: {
          subscriberType: dto.subscriberType,
          subscriberId: dto.subscriberId,
          featureKey: dto.featureKey,
          limitType: dto.limitType,
          limitValue: dto.unlimited ? null : (dto.limitValue ?? null),
          unlimited: dto.unlimited ?? false,
          enabled: dto.enabled ?? true,
          reason: dto.reason,
          createdById: actorUserId,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        },
      });
    });

    if (override.endsAt) {
      await this.lifecycleTrigger.scheduleOverrideExpiry(override.id, override.endsAt);
    }
    await this.audit.record({
      actorUserId,
      action: 'entitlement.override.create',
      targetType: 'subscriber_entitlement_override',
      targetId: override.id,
      academyId: dto.subscriberType === 'academy' ? dto.subscriberId : undefined,
      corporateId: dto.subscriberType === 'corporate' ? dto.subscriberId : undefined,
      metadata: { featureKey: dto.featureKey, reason: dto.reason },
    });
    return override;
  }

  async revoke(actorUserId: string, overrideId: string) {
    const override = await this.admin.subscriberEntitlementOverride.findUnique({
      where: { id: overrideId },
    });
    if (!override) {
      throw new NotFoundException('Entitlement override not found.');
    }
    if (override.revokedAt) {
      return override;
    }
    const updated = await this.admin.subscriberEntitlementOverride.update({
      where: { id: overrideId },
      data: { revokedAt: new Date(), revokedById: actorUserId },
    });
    await this.lifecycleTrigger.cancelOverrideExpiry(overrideId);
    await this.audit.record({
      actorUserId,
      action: 'entitlement.override.revoke',
      targetType: 'subscriber_entitlement_override',
      targetId: overrideId,
    });
    return updated;
  }
}
