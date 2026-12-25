import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LedgerEntryType, OrderStatus, Prisma, RefundStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { PaymentProviderRegistry } from '../commerce/payment-provider.registry';
import type { RequestRefundDto } from './dto/request-refund.dto';
import { CommissionService } from './commission.service';
import { InvoicesService } from './invoices.service';
import { LedgerService } from './ledger.service';

/**
 * Brief §14. Validates against the original payment and the already-
 * refunded balance before anything else happens (never exceed what was
 * actually paid; never double-process the same refund). The entitlement
 * side of a refund is deliberately **not** automated here — brief §14
 * "Refund and Entitlement Policy": "do not assume every refund
 * auto-cancels a subscription... if policy is undefined, preserve the
 * financial refund record and flag the entitlement action for authorized
 * review rather than inventing a rule." `entitlementActionTaken` is left
 * `null` (meaning: not yet reviewed) unless an administrator explicitly
 * records a decision via `recordEntitlementAction`.
 */
@Injectable()
export class RefundsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly providers: PaymentProviderRegistry,
    private readonly commission: CommissionService,
    private readonly ledger: LedgerService,
    private readonly invoices: InvoicesService,
  ) {}

  async request(
    actorUserId: string,
    dto: RequestRefundDto,
    scope: { sellerAcademyId?: string } = {},
  ) {
    const transaction = await this.admin.paymentTransaction.findUnique({
      where: { id: dto.paymentTransactionId },
      include: { order: { include: { lines: true } }, refunds: true },
    });
    if (!transaction) {
      throw new NotFoundException('Payment transaction not found.');
    }
    if (transaction.status !== 'successful' && transaction.status !== 'partially_refunded') {
      throw new BadRequestException(
        `Cannot refund a payment transaction in status "${transaction.status}".`,
      );
    }

    let orderLine = null;
    if (dto.orderLineId) {
      orderLine = transaction.order.lines.find((l) => l.id === dto.orderLineId) ?? null;
      if (!orderLine) {
        throw new NotFoundException('Order line not found on this payment transaction.');
      }
      if (scope.sellerAcademyId && orderLine.sellerAcademyId !== scope.sellerAcademyId) {
        throw new ForbiddenException('This order line does not belong to your academy.');
      }
    }

    const refundableBase = orderLine ? orderLine.lineTotalAmount : transaction.amount;
    const alreadyRefunded = transaction.refunds
      .filter((r) => r.status !== RefundStatus.failed && r.status !== RefundStatus.rejected)
      .filter((r) => (dto.orderLineId ? r.orderLineId === dto.orderLineId : true))
      .reduce((sum, r) => sum.add(r.amount), new Prisma.Decimal(0));
    const requested =
      dto.amount !== undefined
        ? new Prisma.Decimal(dto.amount)
        : new Prisma.Decimal(refundableBase).sub(alreadyRefunded);
    if (requested.lte(0) || requested.add(alreadyRefunded).gt(refundableBase)) {
      throw new BadRequestException(
        'Refund amount exceeds the refundable balance for this payment/line.',
      );
    }

    const refund = await this.admin.refund.create({
      data: {
        paymentTransactionId: transaction.id,
        orderId: transaction.orderId,
        orderLineId: dto.orderLineId,
        amount: requested,
        currency: transaction.currency,
        reason: dto.reason,
        status: RefundStatus.requested,
        requestedById: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'refund.request',
      targetType: 'refund',
      targetId: refund.id,
      metadata: { paymentTransactionId: transaction.id, amount: requested.toString() },
    });
    return refund;
  }

  /** Brief §14 — authorized approval, then immediate provider-side initiation (the manual/mock providers both resolve synchronously in this milestone's sandbox; a real gateway's async confirmation would arrive back through the refund-status job, brief §20). */
  async approve(actorUserId: string, refundId: string) {
    const refund = await this.requireRefund(refundId);
    if (refund.status !== RefundStatus.requested) {
      throw new BadRequestException(`Cannot approve a refund in status "${refund.status}".`);
    }
    const transaction = await this.admin.paymentTransaction.findUniqueOrThrow({
      where: { id: refund.paymentTransactionId },
    });
    const provider = this.providers.get(transaction.provider);

    await this.admin.refund.update({
      where: { id: refundId },
      data: { status: RefundStatus.approved, approvedById: actorUserId },
    });

    const result = await provider.initiateRefund({
      providerTransactionId: transaction.providerTransactionId ?? transaction.id,
      amount: refund.amount.toString(),
      currency: refund.currency,
    });

    const processing = await this.admin.refund.update({
      where: { id: refundId },
      data: { status: RefundStatus.processing, providerRefundId: result.providerRefundId },
    });

    if (result.status === 'completed') {
      return this.complete(processing.id);
    }
    await this.audit.record({
      actorUserId,
      action: 'refund.approve',
      targetType: 'refund',
      targetId: refundId,
    });
    return processing;
  }

  /** Idempotent: a refund already `completed` is returned as-is. Reverses the line's commission (if any) and updates the parent order's financial status. */
  async complete(refundId: string) {
    const refund = await this.requireRefund(refundId);
    if (refund.status === RefundStatus.completed) {
      return refund;
    }

    const completed = await this.admin.refund.update({
      where: { id: refundId },
      data: { status: RefundStatus.completed, completedAt: new Date() },
    });

    await this.ledger.post({
      entryType: LedgerEntryType.refund,
      referenceType: 'refund',
      referenceId: refund.id,
      academyId: null,
      amount: new Prisma.Decimal(refund.amount).neg(),
      currency: refund.currency,
      description: `Refund ${refund.id} for order ${refund.orderId}`,
    });

    if (refund.orderLineId) {
      await this.commission.reverseForLine(refund.orderLineId, `Refund ${refund.id}`);
    }

    await this.recomputeOrderStatus(refund.orderId);

    await this.audit.record({
      actorUserId: undefined,
      action: 'refund.complete',
      targetType: 'refund',
      targetId: refundId,
      metadata: { amount: refund.amount.toString() },
    });

    return completed;
  }

  async fail(refundId: string, reason: string) {
    return this.admin.refund.update({
      where: { id: refundId },
      data: { status: RefundStatus.failed, failureReason: reason },
    });
  }

  /** Brief §14 "Refund and Entitlement Policy" — the explicit, authorized-review step. Never automatic. */
  async recordEntitlementAction(actorUserId: string, refundId: string, action: string) {
    const refund = await this.requireRefund(refundId);
    const updated = await this.admin.refund.update({
      where: { id: refundId },
      data: { entitlementActionTaken: action },
    });
    await this.audit.record({
      actorUserId,
      action: 'refund.entitlement_action_recorded',
      targetType: 'refund',
      targetId: refundId,
      metadata: { action, orderId: refund.orderId },
    });
    return updated;
  }

  private async recomputeOrderStatus(orderId: string) {
    const order = await this.admin.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: { include: { refunds: true } } },
    });
    const totalPaid = order.payments
      .filter(
        (p) =>
          p.status === 'successful' || p.status === 'partially_refunded' || p.status === 'refunded',
      )
      .reduce((sum, p) => sum.add(p.amount), new Prisma.Decimal(0));
    const totalRefunded = order.payments
      .flatMap((p) => p.refunds)
      .filter((r) => r.status === RefundStatus.completed)
      .reduce((sum, r) => sum.add(r.amount), new Prisma.Decimal(0));

    const status = totalRefunded.gte(totalPaid)
      ? OrderStatus.refunded
      : OrderStatus.partially_refunded;
    await this.admin.order.update({ where: { id: orderId }, data: { status } });
    if (status === OrderStatus.refunded) {
      await this.invoices.markRefunded(orderId);
    }
  }

  private async requireRefund(refundId: string) {
    const refund = await this.admin.refund.findUnique({ where: { id: refundId } });
    if (!refund) {
      throw new NotFoundException('Refund not found.');
    }
    return refund;
  }
}
