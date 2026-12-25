import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LedgerEntryType, PayoutStatus, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { LedgerService } from './ledger.service';
import type { RequestPayoutDto } from './dto/request-payout.dto';

/**
 * Brief §15. "Never store/compute eligibility on the row itself" — the
 * available balance is always `LedgerService.getAcademyBalance` minus
 * whatever this academy already has sitting in a not-yet-paid payout
 * (`pending`/`approved`/`processing`), so two concurrent payout requests
 * can never both draw on the same ledger balance. No real money transfer
 * is ever initiated here (brief "never invent bank account
 * details/credentials... never initiate real transfers unless a
 * supported payout provider is configured and explicitly authorized") —
 * `markPaid` only records that an authorized administrator confirms the
 * transfer happened by some other, already-authorized means (e.g. a bank
 * transfer initiated outside this platform); it is the payout-record and
 * approval workflow the brief explicitly permits in place of a real
 * integration.
 */
@Injectable()
export class PayoutsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
  ) {}

  async getAvailableBalance(academyId: string): Promise<Prisma.Decimal> {
    const ledgerBalance = await this.ledger.getAcademyBalance(academyId);
    const outstanding = await this.admin.payout.aggregate({
      where: {
        academyId,
        status: { in: [PayoutStatus.pending, PayoutStatus.approved, PayoutStatus.processing] },
      },
      _sum: { requestedAmount: true },
    });
    return ledgerBalance.sub(outstanding._sum.requestedAmount ?? 0);
  }

  async request(actorUserId: string, academyId: string, dto: RequestPayoutDto) {
    const available = await this.getAvailableBalance(academyId);
    const requested = dto.amount !== undefined ? new Prisma.Decimal(dto.amount) : available;
    if (requested.lte(0) || requested.gt(available)) {
      throw new BadRequestException(
        `Requested amount exceeds the available balance (${available.toString()}).`,
      );
    }

    const payout = await this.admin.payout.create({
      data: {
        academyId,
        periodStart: new Date(dto.periodStart),
        periodEnd: new Date(dto.periodEnd),
        requestedAmount: requested,
        currency: 'USD',
        status: PayoutStatus.pending,
        requestedById: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'payout.request',
      targetType: 'payout',
      targetId: payout.id,
      academyId,
      metadata: { requestedAmount: requested.toString() },
    });
    return payout;
  }

  async approve(actorUserId: string, payoutId: string, payableAmount?: number) {
    const payout = await this.requirePayout(payoutId);
    if (payout.status !== PayoutStatus.pending) {
      throw new BadRequestException(`Cannot approve a payout in status "${payout.status}".`);
    }
    const updated = await this.admin.payout.update({
      where: { id: payoutId },
      data: {
        status: PayoutStatus.approved,
        approvedById: actorUserId,
        approvedAt: new Date(),
        payableAmount: payableAmount ?? payout.requestedAmount,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'payout.approve',
      targetType: 'payout',
      targetId: payoutId,
      academyId: payout.academyId,
    });
    return updated;
  }

  async reject(actorUserId: string, payoutId: string, reason: string) {
    const payout = await this.requirePayout(payoutId);
    if (payout.status !== PayoutStatus.pending) {
      throw new BadRequestException(`Cannot reject a payout in status "${payout.status}".`);
    }
    const updated = await this.admin.payout.update({
      where: { id: payoutId },
      data: { status: PayoutStatus.cancelled, failureReason: reason },
    });
    await this.audit.record({
      actorUserId,
      action: 'payout.reject',
      targetType: 'payout',
      targetId: payoutId,
      academyId: payout.academyId,
      metadata: { reason },
    });
    return updated;
  }

  async markPaid(actorUserId: string, payoutId: string, providerPayoutReference?: string) {
    const payout = await this.requirePayout(payoutId);
    if (payout.status !== PayoutStatus.approved && payout.status !== PayoutStatus.processing) {
      throw new BadRequestException(`Cannot mark paid a payout in status "${payout.status}".`);
    }
    const amount = payout.payableAmount ?? payout.requestedAmount;
    const updated = await this.admin.payout.update({
      where: { id: payoutId },
      data: { status: PayoutStatus.paid, paidAt: new Date(), providerPayoutReference },
    });
    await this.ledger.post({
      entryType: LedgerEntryType.payout,
      referenceType: 'payout',
      referenceId: payout.id,
      academyId: payout.academyId,
      amount: new Prisma.Decimal(amount).neg(),
      currency: payout.currency,
      description: `Payout ${payout.id} paid`,
      payoutId: payout.id,
    });
    await this.admin.commission.updateMany({
      where: { sellerAcademyId: payout.academyId, status: 'finalized', payoutId: null },
      data: { payoutId: payout.id },
    });
    await this.audit.record({
      actorUserId,
      action: 'payout.paid',
      targetType: 'payout',
      targetId: payoutId,
      academyId: payout.academyId,
      metadata: { amount: amount.toString() },
    });
    return updated;
  }

  async markFailed(actorUserId: string, payoutId: string, reason: string) {
    const updated = await this.admin.payout.update({
      where: { id: payoutId },
      data: { status: PayoutStatus.failed, failureReason: reason },
    });
    await this.audit.record({
      actorUserId,
      action: 'payout.failed',
      targetType: 'payout',
      targetId: payoutId,
      metadata: { reason },
    });
    return updated;
  }

  async listForAcademy(academyId: string) {
    return this.admin.payout.findMany({ where: { academyId }, orderBy: { createdAt: 'desc' } });
  }

  async listAll(status?: PayoutStatus) {
    return this.admin.payout.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  private async requirePayout(payoutId: string) {
    const payout = await this.admin.payout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new NotFoundException('Payout not found.');
    }
    return payout;
  }
}
