import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Milestone 12 §19 — real PostgreSQL RLS proof for the commerce/finance
 * tables, including the genuinely novel shape this milestone introduces:
 * an order can span two different seller Academies' products in one
 * checkout, so `orders` itself is buyer-only visible, while `order_lines`
 * is visible to the buyer OR to that one line's own seller — never the
 * whole order to a seller who only sold one line within it. Same
 * `SET LOCAL`-per-transaction style every other tenant-isolation spec in
 * this codebase uses — nothing here is a mocked application-level check.
 */
const canRun = Boolean(process.env.APP_DATABASE_URL && process.env.APP_ADMIN_DATABASE_URL);

describe.skipIf(!canRun)(
  'Commerce tenant isolation via real PostgreSQL RLS (integration — requires a live database)',
  () => {
    const admin = new PrismaClient({
      datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
    });
    const appUser = new PrismaClient({
      datasources: { db: { url: process.env.APP_DATABASE_URL } },
    });
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

    const prefix = 'comm-rls-it';
    let academyAId: string;
    let academyBId: string;
    let candidateId: string;
    let productAId: string;
    let productBId: string;
    let orderId: string;
    let lineAId: string;
    let lineBId: string;

    async function setContext(
      tx: { $executeRaw: PrismaClient['$executeRaw'] },
      ctx: { userId?: string; academyId?: string; corporateId?: string },
    ): Promise<void> {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ctx.userId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_academy_id', ${ctx.academyId ?? ''}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_corporate_id', ${ctx.corporateId ?? ''}, true)`;
    }

    async function cleanup(): Promise<void> {
      await owner.$executeRawUnsafe(
        `DELETE FROM ledger_entries WHERE academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM commissions WHERE seller_academy_id IN (SELECT id FROM academies WHERE name LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM payment_allocations WHERE order_line_id IN (SELECT id FROM order_lines WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%'))`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM payment_transactions WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(
        `DELETE FROM order_lines WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE '${prefix}-%')`,
      );
      await owner.$executeRawUnsafe(`DELETE FROM orders WHERE order_number LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(`DELETE FROM products WHERE code LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(`DELETE FROM academies WHERE name LIKE '${prefix}-%'`);
      await owner.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${prefix}%'`);
    }

    beforeAll(async () => {
      await cleanup();

      const academyA = await admin.academy.create({ data: { name: `${prefix}-academy-a` } });
      const academyB = await admin.academy.create({ data: { name: `${prefix}-academy-b` } });
      academyAId = academyA.id;
      academyBId = academyB.id;

      const candidate = await admin.user.create({
        data: { email: `${prefix}-candidate@example.com`, status: 'active' },
      });
      candidateId = candidate.id;

      const productA = await admin.product.create({
        data: {
          code: `${prefix}-prod-a`,
          name: 'Academy A product',
          productType: 'certification_prep_package',
          sellerType: 'academy',
          sellerAcademyId: academyAId,
          allowedBuyerTypes: ['candidate'],
          priceAmount: 40,
          priceCurrency: 'USD',
          status: 'active',
          createdById: candidateId,
        },
      });
      productAId = productA.id;
      const productB = await admin.product.create({
        data: {
          code: `${prefix}-prod-b`,
          name: 'Academy B product',
          productType: 'certification_prep_package',
          sellerType: 'academy',
          sellerAcademyId: academyBId,
          allowedBuyerTypes: ['candidate'],
          priceAmount: 60,
          priceCurrency: 'USD',
          status: 'active',
          createdById: candidateId,
        },
      });
      productBId = productB.id;

      // One order, buyer = the candidate, spanning BOTH academies' products —
      // the exact "multi-seller checkout" shape brief §6/§19 describes.
      const order = await admin.order.create({
        data: {
          orderNumber: `${prefix}-order-1`,
          buyerType: 'candidate',
          buyerId: candidateId,
          currency: 'USD',
          subtotalAmount: 100,
          totalAmount: 100,
          status: 'paid',
        },
      });
      orderId = order.id;

      const lineA = await admin.orderLine.create({
        data: {
          orderId,
          productId: productAId,
          productNameSnapshot: productA.name,
          productCodeSnapshot: productA.code,
          productTypeSnapshot: 'certification_prep_package',
          sellerAcademyId: academyAId,
          unitPriceAmount: 40,
          unitPriceCurrency: 'USD',
          lineTotalAmount: 40,
        },
      });
      lineAId = lineA.id;
      const lineB = await admin.orderLine.create({
        data: {
          orderId,
          productId: productBId,
          productNameSnapshot: productB.name,
          productCodeSnapshot: productB.code,
          productTypeSnapshot: 'certification_prep_package',
          sellerAcademyId: academyBId,
          unitPriceAmount: 60,
          unitPriceCurrency: 'USD',
          lineTotalAmount: 60,
        },
      });
      lineBId = lineB.id;

      await admin.commission.create({
        data: {
          orderId,
          orderLineId: lineAId,
          sellerAcademyId: academyAId,
          basisSnapshot: { resolved: false },
          currency: 'USD',
          grossAmount: 40,
          commissionAmount: 4,
          sellerNetAmount: 36,
          status: 'finalized',
        },
      });
      await admin.ledgerEntry.create({
        data: {
          entryType: 'commission',
          referenceType: 'commission',
          referenceId: lineAId,
          academyId: academyAId,
          amount: 36,
          currency: 'USD',
        },
      });
    });

    afterAll(async () => {
      await cleanup();
      await admin.$disconnect();
      await appUser.$disconnect();
      await owner.$disconnect();
    });

    it("products: RLS itself is owner-scoped — Academy B's own tenant context cannot see Academy A's product row (the public catalog browse goes through the admin/bypass connection instead, at the service layer, never RLS)", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { academyId: academyBId });
        const crossTenant = await tx.product.findMany({ where: { id: productAId } });
        expect(crossTenant).toHaveLength(0);
        const ownProduct = await tx.product.findMany({ where: { id: productBId } });
        expect(ownProduct).toHaveLength(1);
      });
    });

    it('orders: buyer-only visibility — neither seller academy can read the order row itself', async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { academyId: academyAId });
        const asSellerA = await tx.order.findMany({ where: { id: orderId } });
        expect(asSellerA).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateId });
        const asBuyer = await tx.order.findMany({ where: { id: orderId } });
        expect(asBuyer).toHaveLength(1);
      });
    });

    it("order_lines: each seller sees only its own line within the shared order, never the sibling academy's line", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { academyId: academyAId });
        const ownLine = await tx.orderLine.findMany({ where: { id: lineAId } });
        expect(ownLine).toHaveLength(1);
        const siblingLine = await tx.orderLine.findMany({ where: { id: lineBId } });
        expect(siblingLine).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { userId: candidateId });
        const bothAsBuyer = await tx.orderLine.findMany({ where: { orderId } });
        expect(bothAsBuyer).toHaveLength(2);
      });
    });

    it("commissions and ledger_entries: direct academy_id match — Academy B cannot see Academy A's commission or ledger balance", async () => {
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { academyId: academyBId });
        const commissions = await tx.commission.findMany({
          where: { sellerAcademyId: academyAId },
        });
        expect(commissions).toHaveLength(0);
        const ledger = await tx.ledgerEntry.findMany({ where: { academyId: academyAId } });
        expect(ledger).toHaveLength(0);
      });
      await appUser.$transaction(async (tx) => {
        await setContext(tx, { academyId: academyAId });
        const commissions = await tx.commission.findMany({
          where: { sellerAcademyId: academyAId },
        });
        expect(commissions).toHaveLength(1);
        const ledger = await tx.ledgerEntry.findMany({ where: { academyId: academyAId } });
        expect(ledger).toHaveLength(1);
      });
    });

    it('coupons/commission_rules carry no app_user grant: a tenant context gets a permission error, not an empty result', async () => {
      await expect(
        appUser.$transaction(async (tx) => {
          await setContext(tx, { academyId: academyAId });
          await tx.$queryRawUnsafe('SELECT * FROM commission_rules LIMIT 1');
        }),
      ).rejects.toThrow();
    });
  },
);
