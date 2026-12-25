import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PlanStatus } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreatePlanVersionDto } from './dto/create-plan-version.dto';
import type { CreatePlanDto } from './dto/create-plan.dto';

/**
 * Brief §5/§12 "Platform Administration" plan-management surface, gated
 * entirely by `plan.manage` at the controller. Every write goes through
 * `AdminPrismaService` — `subscription_plans`/`subscription_plan_versions`/
 * `plan_feature_entitlements` carry no RLS (global catalog), so this is
 * simply the one place their INSERT/UPDATE grant is actually used.
 */
@Injectable()
export class PlansAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: PaginationQueryDto & { status?: PlanStatus }) {
    const { skip, take } = paginationArgs(query);
    const where = query.status ? { status: query.status } : {};
    const [data, total] = await Promise.all([
      this.admin.subscriptionPlan.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { versions: { where: { isCurrent: true } } },
      }),
      this.admin.subscriptionPlan.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  /** Public catalog browse — active plans only, current version only; no draft/retired internals. */
  async listPublic(query: PaginationQueryDto & { audience?: string }) {
    const { skip, take } = paginationArgs(query);
    const where = {
      status: PlanStatus.active,
      ...(query.audience ? { audience: query.audience as never } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.subscriptionPlan.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { versions: { where: { isCurrent: true }, include: { entitlements: true } } },
      }),
      this.admin.subscriptionPlan.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getPublicById(planId: string) {
    const plan = await this.admin.subscriptionPlan.findFirst({
      where: { id: planId, status: PlanStatus.active },
      include: { versions: { where: { isCurrent: true }, include: { entitlements: true } } },
    });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    return plan;
  }

  async getById(planId: string) {
    const plan = await this.admin.subscriptionPlan.findUnique({
      where: { id: planId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, include: { entitlements: true } },
      },
    });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    return plan;
  }

  async create(actorUserId: string, dto: CreatePlanDto) {
    const plan = await this.admin.subscriptionPlan.create({
      data: {
        code: dto.code,
        name: dto.name,
        description: dto.description,
        audience: dto.audience,
        createdById: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'subscription.plan.create',
      targetType: 'subscription_plan',
      targetId: plan.id,
      metadata: { code: plan.code, audience: plan.audience },
    });
    return plan;
  }

  async setStatus(actorUserId: string, planId: string, status: PlanStatus) {
    const plan = await this.admin.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    const updated = await this.admin.subscriptionPlan.update({
      where: { id: planId },
      data: { status, archivedAt: status === PlanStatus.inactive ? new Date() : null },
    });
    await this.audit.record({
      actorUserId,
      action:
        status === PlanStatus.active
          ? 'subscription.plan.activate'
          : 'subscription.plan.deactivate',
      targetType: 'subscription_plan',
      targetId: planId,
    });
    return updated;
  }

  /**
   * Brief §5 "Plan Versioning" — always creates a brand-new version row,
   * never edits a previous one in place (so "a plan update must not
   * silently change the terms of existing subscriptions" holds
   * structurally: an existing `Subscription.planVersionId` keeps pointing
   * at the old row, which this never touches). The new version becomes
   * `isCurrent`; the previous current version (if any) is flipped to
   * non-current in the same transaction — the partial unique index
   * (`subscription_plan_versions_one_current`) would reject two
   * `isCurrent=true` rows for the same plan otherwise.
   */
  async createVersion(actorUserId: string, planId: string, dto: CreatePlanVersionDto) {
    const plan = await this.admin.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }
    if (dto.entitlements.length === 0) {
      throw new BadRequestException(
        'A plan version must declare at least one feature entitlement.',
      );
    }
    const keys = new Set(dto.entitlements.map((e) => e.featureKey));
    if (keys.size !== dto.entitlements.length) {
      throw new BadRequestException('Duplicate featureKey in entitlements list.');
    }

    const version = await this.admin.$transaction(async (tx) => {
      const previousCurrent = await tx.subscriptionPlanVersion.findFirst({
        where: { planId, isCurrent: true },
      });
      if (previousCurrent) {
        await tx.subscriptionPlanVersion.update({
          where: { id: previousCurrent.id },
          data: { isCurrent: false },
        });
      }
      const lastVersion = await tx.subscriptionPlanVersion.findFirst({
        where: { planId },
        orderBy: { versionNumber: 'desc' },
      });
      const versionNumber = (lastVersion?.versionNumber ?? 0) + 1;

      return tx.subscriptionPlanVersion.create({
        data: {
          planId,
          versionNumber,
          billingInterval: dto.billingInterval,
          trialDurationDays: dto.trialDurationDays,
          priceAmount: dto.priceAmount,
          priceCurrency: dto.priceCurrency ?? 'USD',
          status: 'active',
          isCurrent: true,
          createdById: actorUserId,
          entitlements: {
            create: dto.entitlements.map((e) => ({
              featureKey: e.featureKey,
              featureName: e.featureName,
              description: e.description,
              category: e.category,
              limitType: e.limitType,
              limitValue: e.unlimited ? null : (e.limitValue ?? null),
              unlimited: e.unlimited ?? false,
              enabled: e.enabled ?? true,
            })),
          },
        },
        include: { entitlements: true },
      });
    });

    await this.audit.record({
      actorUserId,
      action: 'subscription.plan.version.create',
      targetType: 'subscription_plan',
      targetId: planId,
      metadata: { versionId: version.id, versionNumber: version.versionNumber },
    });
    return version;
  }

  /** Reference-only status flip — never blocks a `Subscription` already pinned to this version, since nothing reads `status` for access control, only `isCurrent` for new subscriptions. */
  async retireVersion(versionId: string) {
    const version = await this.admin.subscriptionPlanVersion.findUnique({
      where: { id: versionId },
    });
    if (!version) {
      throw new NotFoundException('Plan version not found.');
    }
    if (version.isCurrent) {
      throw new BadRequestException(
        'Cannot retire the current version of a plan; publish a new version first.',
      );
    }
    return this.admin.subscriptionPlanVersion.update({
      where: { id: versionId },
      data: { status: 'retired' },
    });
  }
}
