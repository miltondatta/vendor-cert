import { Injectable, Logger } from '@nestjs/common';
import { CommissionBasis, CommissionStatus, LedgerEntryType, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { CommissionRulesService } from './commission-rules.service';
import { LedgerService } from './ledger.service';

/**
 * Brief §13 — computed exactly once per order line, right after that
 * line's own fulfillment succeeds (`OrderFulfillmentService`), never at
 * checkout time (the sale might still fail/expire) and never
 * recalculated afterward even if the matching rule later changes (brief
 * "never recalculate historical commissions after policy changes" — the
 * resolved rule and its rate/basis are frozen into `basisSnapshot`).
 * Idempotent via `Commission.orderLineId`'s own unique constraint: a
 * retried fulfillment job that reaches this twice for the same line gets
 * `P2002` on the second attempt, caught and treated as already-done.
 */
@Injectable()
export class CommissionService {
  private readonly logger = new Logger(CommissionService.name);

  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly rules: CommissionRulesService,
    private readonly ledger: LedgerService,
  ) {}

  async calculateForLine(orderLineId: string) {
    const line = await this.admin.orderLine.findUniqueOrThrow({
      where: { id: orderLineId },
      include: {
        order: true,
        product: {
          include: { examination: { include: { certification: { include: { category: true } } } } },
        },
      },
    });
    if (!line.sellerAcademyId) {
      return null;
    }

    const existing = await this.admin.commission.findUnique({ where: { orderLineId } });
    if (existing) {
      return existing;
    }

    // Brief §13's "industry" scope resolves through the product's own
    // examination → certification → category chain (an Academy itself
    // has no single unambiguous industry — it can run examinations across
    // several), never guessed from the academy.
    const industryId = line.product.examination?.certification?.category?.industryId ?? null;

    const rule = await this.rules.resolve({
      sellerAcademyId: line.sellerAcademyId,
      industryId,
      productType: line.productTypeSnapshot,
      at: new Date(),
    });

    const gross = line.lineTotalAmount;
    const { commissionAmount, basisSnapshot } = this.computeAmount(rule, gross);
    const sellerNet = gross.sub(commissionAmount);

    let commission;
    try {
      commission = await this.admin.commission.create({
        data: {
          orderId: line.orderId,
          orderLineId: line.id,
          sellerAcademyId: line.sellerAcademyId,
          commissionRuleId: rule?.id,
          basisSnapshot,
          currency: line.unitPriceCurrency,
          grossAmount: gross,
          commissionAmount,
          sellerNetAmount: sellerNet,
          status: CommissionStatus.finalized,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        return this.admin.commission.findUniqueOrThrow({ where: { orderLineId } });
      }
      throw error;
    }

    await this.ledger.post({
      entryType: LedgerEntryType.commission,
      referenceType: 'commission',
      referenceId: commission.id,
      academyId: line.sellerAcademyId,
      amount: sellerNet,
      currency: line.unitPriceCurrency,
      description: `Seller net for order line ${line.id}`,
    });

    await this.audit.record({
      actorUserId: undefined,
      action: 'commission.calculate',
      targetType: 'commission',
      targetId: commission.id,
      academyId: line.sellerAcademyId,
      metadata: {
        orderLineId,
        commissionAmount: commissionAmount.toString(),
        sellerNet: sellerNet.toString(),
      },
    });

    return commission;
  }

  /** Brief §14 "reverse applicable commissions" on refund. Idempotent: a commission already `reversed` is left alone. */
  async reverseForLine(orderLineId: string, reason: string) {
    const commission = await this.admin.commission.findUnique({ where: { orderLineId } });
    if (!commission || commission.status === CommissionStatus.reversed) {
      return commission;
    }
    const updated = await this.admin.commission.update({
      where: { id: commission.id },
      data: { status: CommissionStatus.reversed, reversedAt: new Date(), reversalReason: reason },
    });
    await this.ledger.post({
      entryType: LedgerEntryType.commission_reversal,
      referenceType: 'commission',
      referenceId: commission.id,
      academyId: commission.sellerAcademyId,
      amount: new Prisma.Decimal(commission.sellerNetAmount).neg(),
      currency: commission.currency,
      description: `Reversal: ${reason}`,
    });
    await this.audit.record({
      actorUserId: undefined,
      action: 'commission.reverse',
      targetType: 'commission',
      targetId: commission.id,
      academyId: commission.sellerAcademyId,
      metadata: { reason },
    });
    return updated;
  }

  private computeAmount(
    rule: {
      basis: CommissionBasis;
      rate: Prisma.Decimal | null;
      fixedAmount: Prisma.Decimal | null;
      id: string;
    } | null,
    gross: Prisma.Decimal,
  ): { commissionAmount: Prisma.Decimal; basisSnapshot: Prisma.InputJsonValue } {
    if (!rule) {
      return {
        commissionAmount: new Prisma.Decimal(0),
        basisSnapshot: { resolved: false, reason: 'no_matching_commission_rule' },
      };
    }
    if (rule.basis === CommissionBasis.percentage && rule.rate !== null) {
      const amount = Prisma.Decimal.min(gross.mul(rule.rate), gross);
      return {
        commissionAmount: amount,
        basisSnapshot: {
          resolved: true,
          ruleId: rule.id,
          basis: rule.basis,
          rate: rule.rate.toString(),
        },
      };
    }
    if (rule.basis === CommissionBasis.fixed && rule.fixedAmount !== null) {
      const amount = Prisma.Decimal.min(rule.fixedAmount, gross);
      return {
        commissionAmount: amount,
        basisSnapshot: {
          resolved: true,
          ruleId: rule.id,
          basis: rule.basis,
          fixedAmount: rule.fixedAmount.toString(),
        },
      };
    }
    // Brief §13 — a `tiered` basis has no approved concrete schema yet
    // (documented pending decision); never guess a number for it. The
    // sale and fulfillment still succeed; this commission is recorded as
    // unresolved for administrative follow-up rather than blocking the
    // purchase.
    this.logger.warn(
      `Commission rule ${rule.id} uses an unsupported basis for automatic calculation — recording as unresolved.`,
    );
    return {
      commissionAmount: new Prisma.Decimal(0),
      basisSnapshot: {
        resolved: false,
        ruleId: rule.id,
        reason: 'tiered_basis_not_yet_implemented',
      },
    };
  }
}
