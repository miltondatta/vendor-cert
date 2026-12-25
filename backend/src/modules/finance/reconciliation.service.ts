import { Injectable } from '@nestjs/common';
import { ReconciliationStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Brief §17 — deliberately minimal: "can every financial record be
 * traced and a discrepancy flagged," not a full accounting-close
 * workflow. `sweep` is a periodic job (brief §20) that reconciles every
 * `successful` `PaymentTransaction` against its order total (flagging a
 * mismatch as `discrepancy` for administrative review) and creates one
 * `pending` record for anything not yet reconciled — never auto-resolves
 * a discrepancy itself.
 */
@Injectable()
export class ReconciliationService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async sweep(): Promise<{ checked: number; discrepancies: number }> {
    const transactions = await this.admin.paymentTransaction.findMany({
      where: { status: 'successful' },
      include: { order: true },
    });

    let discrepancies = 0;
    for (const tx of transactions) {
      const isMatch = tx.amount.equals(tx.order.totalAmount) && tx.currency === tx.order.currency;
      const record = await this.admin.reconciliationRecord.upsert({
        where: {
          referenceType_referenceId: { referenceType: 'payment_transaction', referenceId: tx.id },
        },
        create: {
          referenceType: 'payment_transaction',
          referenceId: tx.id,
          status: isMatch ? ReconciliationStatus.reconciled : ReconciliationStatus.discrepancy,
          discrepancyNotes: isMatch
            ? null
            : `Transaction amount ${tx.amount} ${tx.currency} vs order total ${tx.order.totalAmount} ${tx.order.currency}`,
          reconciledAt: isMatch ? new Date() : null,
        },
        update: isMatch
          ? {
              status: ReconciliationStatus.reconciled,
              reconciledAt: new Date(),
              discrepancyNotes: null,
            }
          : {},
      });
      if (record.status === ReconciliationStatus.discrepancy) {
        discrepancies += 1;
      }
    }

    return { checked: transactions.length, discrepancies };
  }

  async listDiscrepancies() {
    return this.admin.reconciliationRecord.findMany({
      where: { status: ReconciliationStatus.discrepancy },
    });
  }

  async resolve(actorUserId: string, recordId: string, notes?: string) {
    const updated = await this.admin.reconciliationRecord.update({
      where: { id: recordId },
      data: {
        status: ReconciliationStatus.reconciled,
        reconciledAt: new Date(),
        reconciledById: actorUserId,
        discrepancyNotes: notes,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'reconciliation.resolve',
      targetType: 'reconciliation_record',
      targetId: recordId,
    });
    return updated;
  }
}
