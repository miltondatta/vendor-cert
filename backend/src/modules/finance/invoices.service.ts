import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { InvoiceStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Brief §16. No PDF is generated — no document-generation infrastructure
 * (a PDF library, an S3-backed rendering pipeline) exists anywhere in
 * this codebase yet (checked: `package.json` has no PDF dependency; the
 * configured S3 bucket is used by no service), and the brief's own
 * instruction is conditional ("only if the existing infrastructure
 * already supports it"). The invoice itself is a complete, immutable,
 * auditable JSON snapshot, retrievable through a secure API — PDF
 * rendering is a documented, deferred decision (`MILESTONE_12_REPORT.md`
 * §7), not a silent omission. "Do not invent legal invoice fields/tax
 * identifiers" — `sellerSnapshot`/`buyerSnapshot` carry only names/ids
 * already in this system, never an invented tax ID or registered address.
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async generateForOrder(orderId: string) {
    const existing = await this.admin.invoice.findUnique({ where: { orderId } });
    if (existing) {
      return existing;
    }
    const order = await this.admin.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { lines: true },
    });

    const sellerAcademyIds = [
      ...new Set(order.lines.map((l) => l.sellerAcademyId).filter(Boolean)),
    ] as string[];
    const sellers = sellerAcademyIds.length
      ? await this.admin.academy.findMany({
          where: { id: { in: sellerAcademyIds } },
          select: { id: true, name: true },
        })
      : [];
    const buyerSnapshot = await this.resolveBuyerSnapshot(order.buyerType, order.buyerId);

    const invoice = await this.admin.invoice.create({
      data: {
        invoiceNumber: this.generateInvoiceNumber(),
        orderId: order.id,
        sellerSnapshot: sellers.length ? sellers : [{ id: 'platform', name: 'Platform' }],
        buyerSnapshot,
        currency: order.currency,
        subtotalAmount: order.subtotalAmount,
        discountAmount: order.discountAmount,
        taxAmount: order.taxAmount,
        totalAmount: order.totalAmount,
        paymentStatus: order.status,
        status: InvoiceStatus.issued,
      },
    });
    await this.audit.record({
      actorUserId: undefined,
      action: 'invoice.generate',
      targetType: 'invoice',
      targetId: invoice.id,
      metadata: { orderId },
    });
    return invoice;
  }

  async markRefunded(orderId: string) {
    const invoice = await this.admin.invoice.findUnique({ where: { orderId } });
    if (!invoice) {
      return null;
    }
    return this.admin.invoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.refunded },
    });
  }

  async getForBuyer(invoiceId: string, buyer: { buyerType: string; buyerId: string }) {
    const invoice = await this.admin.invoice.findUnique({
      where: { id: invoiceId },
      include: { order: true },
    });
    if (
      !invoice ||
      !invoice.order ||
      invoice.order.buyerType !== buyer.buyerType ||
      invoice.order.buyerId !== buyer.buyerId
    ) {
      throw new ForbiddenException('This invoice does not belong to you.');
    }
    return invoice;
  }

  async getByIdAdmin(invoiceId: string) {
    const invoice = await this.admin.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }
    return invoice;
  }

  private async resolveBuyerSnapshot(buyerType: string, buyerId: string) {
    if (buyerType === 'academy') {
      const academy = await this.admin.academy.findUnique({
        where: { id: buyerId },
        select: { id: true, name: true },
      });
      return academy ?? { id: buyerId };
    }
    if (buyerType === 'corporate') {
      const corporate = await this.admin.corporateAccount.findUnique({
        where: { id: buyerId },
        select: { id: true, legalName: true },
      });
      return corporate ?? { id: buyerId };
    }
    const user = await this.admin.user.findUnique({
      where: { id: buyerId },
      select: { id: true, email: true, firstName: true, lastName: true, displayName: true },
    });
    return user ?? { id: buyerId };
  }

  private generateInvoiceNumber(): string {
    const year = new Date().getFullYear();
    return `INV-${year}-${randomBytes(5).toString('hex').toUpperCase()}`;
  }
}
