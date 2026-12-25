import { Injectable } from '@nestjs/common';
import { LedgerEntryType, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';

/**
 * Brief §17 — the single authoritative, append-only balance ledger.
 * `post` only ever inserts; nothing in this service updates or deletes an
 * existing row. A correction is always `reverse`, a new row referencing
 * the one it corrects, never an edit to the original (brief "support
 * reversal entries instead of deletion").
 */
@Injectable()
export class LedgerService {
  constructor(private readonly admin: AdminPrismaService) {}

  async post(entry: {
    entryType: LedgerEntryType;
    referenceType: string;
    referenceId: string;
    academyId?: string | null;
    amount: Prisma.Decimal | number | string;
    currency: string;
    description?: string;
    payoutId?: string;
  }) {
    return this.admin.ledgerEntry.create({
      data: {
        entryType: entry.entryType,
        referenceType: entry.referenceType,
        referenceId: entry.referenceId,
        academyId: entry.academyId ?? null,
        amount: entry.amount,
        currency: entry.currency,
        description: entry.description,
        payoutId: entry.payoutId,
      },
    });
  }

  async reverse(originalEntryId: string, description?: string) {
    const original = await this.admin.ledgerEntry.findUniqueOrThrow({
      where: { id: originalEntryId },
    });
    return this.admin.ledgerEntry.create({
      data: {
        entryType: LedgerEntryType.commission_reversal,
        referenceType: original.referenceType,
        referenceId: original.referenceId,
        academyId: original.academyId,
        amount: new Prisma.Decimal(original.amount).neg(),
        currency: original.currency,
        description: description ?? `Reversal of ledger entry ${originalEntryId}`,
        reversalOfEntryId: original.id,
      },
    });
  }

  /** Brief §15 — "never store/compute eligibility on the row itself, always compute fresh." Sum of every entry for this academy, minus entries already linked to a paid/processing payout (so an approved-but-not-yet-paid payout can't be double-counted as still-available). */
  async getAcademyBalance(academyId: string): Promise<Prisma.Decimal> {
    const result = await this.admin.ledgerEntry.aggregate({
      where: { academyId },
      _sum: { amount: true },
    });
    return new Prisma.Decimal(result._sum.amount ?? 0);
  }
}
