import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../../src/modules/audit/audit.service';
import { CommissionRulesService } from '../../src/modules/finance/commission-rules.service';
import { CommissionService } from '../../src/modules/finance/commission.service';
import { LedgerService } from '../../src/modules/finance/ledger.service';
import { PayoutsService } from '../../src/modules/finance/payouts.service';
import { AdminPrismaService } from '../../src/prisma/admin-prisma.service';

const canRun = Boolean(process.env.APP_ADMIN_DATABASE_URL && process.env.DATABASE_URL);

function fakeConfig(url: string) {
  return { get: () => url } as never;
}

/**
 * Milestone 12 §13/§15/§17 — commission calculation, the append-only
 * ledger, and payout eligibility/payment against a real database.
 * Exercises `CommissionService.calculateForLine`/`reverseForLine`,
 * `LedgerService.post`/`getAcademyBalance`, and
 * `PayoutsService.getAvailableBalance`/`request`/`approve`/`markPaid`
 * directly — the same "call the service directly, no HTTP" style
 * `subscription-lifecycle.spec.ts` already established.
 */
describe.skipIf(!canRun)(
  'Commission, ledger and payout lifecycle (integration — requires a live database)',
  () => {
    const admin = new AdminPrismaService(fakeConfig(process.env.APP_ADMIN_DATABASE_URL as string));
    const raw = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const audit = new AuditService(admin);
    const rules = new CommissionRulesService(admin, audit);
    const ledger = new LedgerService(admin);
    const commission = new CommissionService(admin, audit, rules, ledger);
    const payouts = new PayoutsService(admin, audit, ledger);

    const prefix = 'comm-it';
    let academyId: string;
    let actorUserId: string;
    let productId: string;
    let orderId: string;
    let orderLineId: string;

    async function cleanup() {
      await raw.$executeRawUnsafe(
        `DELETE FROM ledger_entries WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM commissions WHERE seller_academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM payouts WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(
        `DELETE FROM order_lines WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM orders WHERE order_number LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM products WHERE code LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(
        `DELETE FROM commission_rules WHERE created_by_id IN (SELECT id FROM users WHERE email LIKE '${prefix}%')`,
      );
      await raw.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await raw.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await admin.$connect();
      await raw.$connect();
      await cleanup();

      const actor = await raw.user.create({
        data: { email: `${prefix}-actor@example.com`, status: 'active' },
      });
      actorUserId = actor.id;
      const academy = await raw.academy.create({ data: { name: `${prefix}-academy` } });
      academyId = academy.id;

      await rules.create(actorUserId, {
        scope: 'global' as never,
        basis: 'percentage' as never,
        rate: 0.2,
      });

      const product = await raw.product.create({
        data: {
          code: `${prefix}-prod`,
          name: 'Commission test product',
          productType: 'certification_prep_package',
          sellerType: 'academy',
          sellerAcademyId: academyId,
          allowedBuyerTypes: ['candidate'],
          priceAmount: 100,
          priceCurrency: 'USD',
          status: 'active',
          createdById: actorUserId,
        },
      });
      productId = product.id;

      const order = await raw.order.create({
        data: {
          orderNumber: `${prefix}-order-1`,
          buyerType: 'candidate',
          buyerId: actorUserId,
          currency: 'USD',
          subtotalAmount: 100,
          totalAmount: 100,
          status: 'paid',
        },
      });
      orderId = order.id;

      const orderLine = await raw.orderLine.create({
        data: {
          orderId,
          productId,
          productNameSnapshot: product.name,
          productCodeSnapshot: product.code,
          productTypeSnapshot: 'certification_prep_package',
          sellerAcademyId: academyId,
          unitPriceAmount: 100,
          unitPriceCurrency: 'USD',
          lineTotalAmount: 100,
        },
      });
      orderLineId = orderLine.id;
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await raw.$disconnect();
    });

    it('calculates a 20% global-rate commission and posts the seller-net ledger entry', async () => {
      const result = await commission.calculateForLine(orderLineId);
      expect(result?.commissionAmount.toString()).toBe('20');
      expect(result?.sellerNetAmount.toString()).toBe('80');
      expect(result?.status).toBe('finalized');

      const balance = await ledger.getAcademyBalance(academyId);
      expect(balance.toString()).toBe('80');
    });

    it('is idempotent: a second call for the same order line returns the existing commission, never a duplicate', async () => {
      const first = await admin.commission.findUniqueOrThrow({ where: { orderLineId } });
      const second = await commission.calculateForLine(orderLineId);
      expect(second?.id).toBe(first.id);

      const count = await admin.commission.count({ where: { orderLineId } });
      expect(count).toBe(1);
    });

    it('payout eligibility reflects the ledger balance, and a paid payout posts a debit entry', async () => {
      const available = await payouts.getAvailableBalance(academyId);
      expect(available.toString()).toBe('80');

      const payout = await payouts.request(actorUserId, academyId, {
        periodStart: new Date(0).toISOString(),
        periodEnd: new Date().toISOString(),
      });
      expect(payout.requestedAmount.toString()).toBe('80');

      // A second concurrent request for the same (now fully committed) balance must be rejected.
      await expect(
        payouts.request(actorUserId, academyId, {
          periodStart: new Date(0).toISOString(),
          periodEnd: new Date().toISOString(),
        }),
      ).rejects.toThrow();

      await payouts.approve(actorUserId, payout.id);
      await payouts.markPaid(actorUserId, payout.id);

      const balanceAfterPayout = await ledger.getAcademyBalance(academyId);
      expect(balanceAfterPayout.toString()).toBe('0');

      const availableAfterPayout = await payouts.getAvailableBalance(academyId);
      expect(availableAfterPayout.toString()).toBe('0');
    });

    it('reversing the commission (refund path) posts a negative ledger entry', async () => {
      // A fresh line/commission, independent of the one already paid out above.
      const order2 = await raw.order.create({
        data: {
          orderNumber: `${prefix}-order-2`,
          buyerType: 'candidate',
          buyerId: actorUserId,
          currency: 'USD',
          subtotalAmount: 50,
          totalAmount: 50,
          status: 'paid',
        },
      });
      const line2 = await raw.orderLine.create({
        data: {
          orderId: order2.id,
          productId,
          productNameSnapshot: 'Commission test product',
          productCodeSnapshot: `${prefix}-prod`,
          productTypeSnapshot: 'certification_prep_package',
          sellerAcademyId: academyId,
          unitPriceAmount: 50,
          unitPriceCurrency: 'USD',
          lineTotalAmount: 50,
        },
      });

      await commission.calculateForLine(line2.id);
      const balanceBeforeReversal = await ledger.getAcademyBalance(academyId);
      expect(balanceBeforeReversal.toString()).toBe('40');

      const reversed = await commission.reverseForLine(line2.id, 'Refund test-refund-1');
      expect(reversed?.status).toBe('reversed');

      const balanceAfterReversal = await ledger.getAcademyBalance(academyId);
      expect(balanceAfterReversal.toString()).toBe('0');

      // Idempotent: reversing an already-reversed commission is a no-op (no second negative entry).
      await commission.reverseForLine(line2.id, 'Refund test-refund-1 (retry)');
      const balanceAfterRetry = await ledger.getAcademyBalance(academyId);
      expect(balanceAfterRetry.toString()).toBe('0');
    });
  },
);
