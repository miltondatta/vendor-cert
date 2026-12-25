import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CommissionBasis, CommissionScope, DiscountStatus, ProductType } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateCommissionRuleDto } from './dto/create-commission-rule.dto';

/**
 * Brief §13. "Never assume a universal rate" — a `global`-scope rule is
 * still an explicit, administrator-created row, never a hardcoded
 * fallback constant in code. Reuses the shared `DiscountStatus` enum
 * (`active`/`inactive`) for `status` rather than inventing a third
 * near-duplicate active/inactive enum.
 */
@Injectable()
export class CommissionRulesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.admin.commissionRule.findMany({
      orderBy: [{ scope: 'asc' }, { priority: 'desc' }],
    });
  }

  async create(actorUserId: string, dto: CreateCommissionRuleDto) {
    this.validate(dto);
    const rule = await this.admin.commissionRule.create({
      data: {
        scope: dto.scope,
        academyId: dto.scope === CommissionScope.academy ? dto.academyId : null,
        industryId: dto.scope === CommissionScope.industry ? dto.industryId : null,
        basis: dto.basis,
        rate: dto.basis === CommissionBasis.percentage ? dto.rate : null,
        fixedAmount: dto.basis === CommissionBasis.fixed ? dto.fixedAmount : null,
        tiers: dto.basis === CommissionBasis.tiered ? (dto.tiers as object) : undefined,
        productTypes: dto.productTypes ?? [],
        priority: dto.priority ?? 0,
        effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : undefined,
        effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : undefined,
        createdById: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'commission_rule.create',
      targetType: 'commission_rule',
      targetId: rule.id,
      academyId: rule.academyId ?? undefined,
      metadata: { scope: rule.scope, basis: rule.basis },
    });
    return rule;
  }

  async deactivate(actorUserId: string, ruleId: string) {
    const rule = await this.admin.commissionRule.findUnique({ where: { id: ruleId } });
    if (!rule) {
      throw new NotFoundException('Commission rule not found.');
    }
    const updated = await this.admin.commissionRule.update({
      where: { id: ruleId },
      data: { status: DiscountStatus.inactive },
    });
    await this.audit.record({
      actorUserId,
      action: 'commission_rule.deactivate',
      targetType: 'commission_rule',
      targetId: ruleId,
    });
    return updated;
  }

  /**
   * Brief §13/§10 (BUSINESS_LOGIC.md) — academy-scope beats industry-scope
   * beats global-scope; within one scope the highest `priority` wins;
   * `status != active` or outside `[effectiveFrom, effectiveTo)` is never
   * matched. Returns `null` when no rule applies — the caller
   * (`CommissionService`) treats that as "no commission for this sale,"
   * never a silent zero-rate guess.
   */
  async resolve(params: {
    sellerAcademyId: string;
    industryId?: string | null;
    productType: ProductType;
    at: Date;
  }) {
    const candidates = await this.admin.commissionRule.findMany({
      where: {
        status: DiscountStatus.active,
        effectiveFrom: { lte: params.at },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: params.at } }],
        AND: [
          {
            OR: [
              { scope: CommissionScope.academy, academyId: params.sellerAcademyId },
              params.industryId
                ? { scope: CommissionScope.industry, industryId: params.industryId }
                : { scope: CommissionScope.industry, industryId: '__never__' },
              { scope: CommissionScope.global },
            ],
          },
          {
            OR: [
              { productTypes: { isEmpty: true } },
              { productTypes: { has: params.productType } },
            ],
          },
        ],
      },
    });
    if (candidates.length === 0) {
      return null;
    }
    const scopeRank: Record<CommissionScope, number> = { academy: 2, industry: 1, global: 0 };
    candidates.sort((a, b) => scopeRank[b.scope] - scopeRank[a.scope] || b.priority - a.priority);
    return candidates[0] ?? null;
  }

  private validate(dto: CreateCommissionRuleDto) {
    if (dto.scope === CommissionScope.academy && !dto.academyId) {
      throw new BadRequestException('academyId is required when scope is "academy".');
    }
    if (dto.scope === CommissionScope.industry && !dto.industryId) {
      throw new BadRequestException('industryId is required when scope is "industry".');
    }
    if (dto.basis === CommissionBasis.percentage && dto.rate === undefined) {
      throw new BadRequestException('rate is required when basis is "percentage".');
    }
    if (dto.basis === CommissionBasis.fixed && dto.fixedAmount === undefined) {
      throw new BadRequestException('fixedAmount is required when basis is "fixed".');
    }
    if (dto.basis === CommissionBasis.tiered && dto.tiers === undefined) {
      throw new BadRequestException('tiers is required when basis is "tiered".');
    }
  }
}
