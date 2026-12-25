import { Injectable } from '@nestjs/common';
import { OrderStatus, RefundStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { LedgerService } from './ledger.service';
import { PayoutsService } from './payouts.service';

/**
 * Brief §18 — read-only aggregation, no frontend dashboards. Every method
 * is already scoped by its caller (the controller fixes `academyId`/
 * `corporateId` from the route, never from a query param) so a Platform
 * Finance Administrator sees everything while an Academy/Corporate finance
 * user only ever sees queries already `WHERE`-filtered to their own id —
 * brief §18 "never expose another subscriber's financial data."
 */
@Injectable()
export class FinancialReportsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly ledger: LedgerService,
    private readonly payouts: PayoutsService,
  ) {}

  async platformSummary() {
    const [ordersByStatus, refundTotal, commissionTotal, payoutSummary] = await Promise.all([
      this.admin.order.groupBy({ by: ['status'], _count: true, _sum: { totalAmount: true } }),
      this.admin.refund.aggregate({
        where: { status: RefundStatus.completed },
        _sum: { amount: true },
      }),
      this.admin.commission.aggregate({
        where: { status: 'finalized' },
        _sum: { commissionAmount: true, sellerNetAmount: true },
      }),
      this.admin.payout.groupBy({ by: ['status'], _count: true, _sum: { requestedAmount: true } }),
    ]);
    const outstandingDiscrepancies = await this.admin.reconciliationRecord.count({
      where: { status: 'discrepancy' },
    });

    return {
      ordersByStatus,
      refundTotal: refundTotal._sum.amount ?? 0,
      commissionTotal: commissionTotal._sum.commissionAmount ?? 0,
      sellerPayableTotal: commissionTotal._sum.sellerNetAmount ?? 0,
      payoutSummary,
      outstandingDiscrepancies,
    };
  }

  async academySummary(academyId: string) {
    const [orders, commissions, payouts, balance] = await Promise.all([
      this.admin.orderLine.aggregate({
        where: { sellerAcademyId: academyId },
        _count: true,
        _sum: { lineTotalAmount: true },
      }),
      this.admin.commission.aggregate({
        where: { sellerAcademyId: academyId },
        _count: true,
        _sum: { commissionAmount: true, sellerNetAmount: true },
      }),
      this.payouts.listForAcademy(academyId),
      this.ledger.getAcademyBalance(academyId),
    ]);
    const availableBalance = await this.payouts.getAvailableBalance(academyId);

    return {
      salesCount: orders._count,
      salesTotal: orders._sum.lineTotalAmount ?? 0,
      commissionCount: commissions._count,
      commissionTotal: commissions._sum.commissionAmount ?? 0,
      sellerNetTotal: commissions._sum.sellerNetAmount ?? 0,
      ledgerBalance: balance,
      availableBalance,
      payouts,
    };
  }

  async academyHistory(academyId: string) {
    const [orderLines, commissions, refunds] = await Promise.all([
      this.admin.orderLine.findMany({
        where: { sellerAcademyId: academyId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.admin.commission.findMany({
        where: { sellerAcademyId: academyId },
        orderBy: { calculatedAt: 'desc' },
        take: 200,
      }),
      this.admin.refund.findMany({
        where: { orderLine: { sellerAcademyId: academyId } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    return { orderLines, commissions, refunds };
  }

  async corporateSummary(corporateId: string) {
    const [orders, payments] = await Promise.all([
      this.admin.order.aggregate({
        where: { buyerType: 'corporate', buyerId: corporateId, status: OrderStatus.paid },
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.admin.paymentTransaction.findMany({
        where: { order: { buyerType: 'corporate', buyerId: corporateId } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    const refunds = await this.admin.refund.findMany({
      where: { order: { buyerType: 'corporate', buyerId: corporateId } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return {
      orderCount: orders._count,
      orderTotal: orders._sum.totalAmount ?? 0,
      payments,
      refunds,
    };
  }
}
