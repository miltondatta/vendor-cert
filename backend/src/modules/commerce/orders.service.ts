import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  DiscountType,
  OrderBuyerType,
  OrderStatus,
  Prisma,
  ProductStatus,
  ProductType,
} from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrderExpirationTriggerService } from './order-expiration-trigger.service';
import type { CreateOrderDto } from './dto/create-order.dto';
import type { ListOrdersQueryDto } from './dto/list-orders-query.dto';

export interface BuyerRef {
  buyerType: OrderBuyerType;
  buyerId: string;
}

const ORDER_EXPIRY_HOURS = 24;

/**
 * Brief §6 — order creation is one atomic write (Prisma's nested `create`
 * on `Order.lines` runs inside the same implicit transaction as the parent
 * row); every total is computed here, server-side, from the product's own
 * authoritative price at this exact moment — never from a client-supplied
 * amount (brief §6.7 "prevent client-submitted totals from being
 * trusted"). `buyerType`/`buyerId` are always passed in by the caller
 * (fixed from the authenticated user or a path param), never read back out
 * of the request body.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly expirationTrigger: OrderExpirationTriggerService,
  ) {}

  async createOrder(actorUserId: string, buyer: BuyerRef, dto: CreateOrderDto) {
    const productIds = [...new Set(dto.lines.map((l) => l.productId))];
    const products = await this.admin.product.findMany({
      where: { id: { in: productIds }, status: ProductStatus.active },
    });
    if (products.length !== productIds.length) {
      throw new NotFoundException(
        'One or more products were not found or are not currently active.',
      );
    }
    const productById = new Map(products.map((p) => [p.id, p]));

    const resolvedLines = await Promise.all(
      dto.lines.map(async (line) => {
        const product = productById.get(line.productId)!;
        if (!product.allowedBuyerTypes.includes(buyer.buyerType)) {
          throw new BadRequestException(
            `Product "${product.code}" is not available to buyer type "${buyer.buyerType}".`,
          );
        }
        const quantity = line.quantity ?? 1;
        const { unitPriceAmount, unitPriceCurrency, configSnapshot } =
          await this.resolveEffectivePrice(product);
        const lineTotal = unitPriceAmount.mul(quantity);
        return {
          product,
          quantity,
          unitPriceAmount,
          unitPriceCurrency,
          lineTotal,
          configSnapshot,
        };
      }),
    );

    const currency = resolvedLines[0]?.unitPriceCurrency ?? 'USD';
    if (resolvedLines.some((l) => l.unitPriceCurrency !== currency)) {
      throw new BadRequestException('Every line in one order must use the same currency.');
    }

    const subtotal = resolvedLines.reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));

    const coupon = dto.couponCode
      ? await this.validateCoupon(dto.couponCode, buyer, subtotal, productIds)
      : null;
    const discount = coupon ? this.computeDiscount(coupon, subtotal) : new Prisma.Decimal(0);

    // Brief §12 — no approved tax policy exists; tax is always 0 until one
    // is configured (never an invented rate), with every field preserved
    // so a later policy can be plugged in without a schema change.
    const tax = new Prisma.Decimal(0);
    const total = subtotal.sub(discount).add(tax);

    const order = await this.admin.order.create({
      data: {
        orderNumber: this.generateOrderNumber(),
        buyerType: buyer.buyerType,
        buyerId: buyer.buyerId,
        placedById: actorUserId,
        currency,
        subtotalAmount: subtotal,
        discountAmount: discount,
        taxAmount: tax,
        totalAmount: total,
        status: OrderStatus.pending_payment,
        couponId: coupon?.id,
        expiresAt: new Date(Date.now() + ORDER_EXPIRY_HOURS * 60 * 60 * 1000),
        lines: {
          create: resolvedLines.map((l) => ({
            productId: l.product.id,
            productNameSnapshot: l.product.name,
            productCodeSnapshot: l.product.code,
            productTypeSnapshot: l.product.productType,
            sellerAcademyId: l.product.sellerAcademyId,
            unitPriceAmount: l.unitPriceAmount,
            unitPriceCurrency: l.unitPriceCurrency,
            quantity: l.quantity,
            lineTotalAmount: l.lineTotal,
            configSnapshot: l.configSnapshot,
          })),
        },
      },
      include: { lines: true },
    });

    if (coupon) {
      await this.redeemCoupon(coupon.id, order.id, buyer, discount);
    }

    await this.expirationTrigger.scheduleExpiration(order.id, order.expiresAt!);

    await this.audit.record({
      actorUserId,
      action: 'order.create',
      targetType: 'order',
      targetId: order.id,
      academyId: buyer.buyerType === 'academy' ? buyer.buyerId : undefined,
      corporateId: buyer.buyerType === 'corporate' ? buyer.buyerId : undefined,
      metadata: { orderNumber: order.orderNumber, total: total.toString(), currency },
    });

    return order;
  }

  async getForBuyer(orderId: string, buyer: BuyerRef) {
    const order = await this.admin.order.findFirst({
      where: { id: orderId, buyerType: buyer.buyerType, buyerId: buyer.buyerId },
      include: { lines: true, payments: true, invoice: true },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    return order;
  }

  async listForBuyer(buyer: BuyerRef, query: ListOrdersQueryDto) {
    const { skip, take } = paginationArgs(query);
    const where = {
      buyerType: buyer.buyerType,
      buyerId: buyer.buyerId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.order.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { lines: true },
      }),
      this.admin.order.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async listAll(query: ListOrdersQueryDto & { buyerType?: OrderBuyerType }) {
    const { skip, take } = paginationArgs(query);
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.buyerType ? { buyerType: query.buyerType } : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.order.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.order.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getByIdAdmin(orderId: string) {
    const order = await this.admin.order.findUnique({
      where: { id: orderId },
      include: { lines: true, payments: true, invoice: true },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    return order;
  }

  /** Brief §6 — order expiration (a still-`pending_payment` order past `expiresAt`). Idempotent: re-checks current status, no-ops if it has already moved on (paid, cancelled, already expired). */
  async expireIfDue(orderId: string) {
    const order = await this.admin.order.findUnique({ where: { id: orderId } });
    if (!order || order.status !== OrderStatus.pending_payment) {
      return;
    }
    await this.admin.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.expired },
    });
    await this.audit.record({
      actorUserId: undefined,
      action: 'order.expire',
      targetType: 'order',
      targetId: orderId,
    });
  }

  async cancel(actorUserId: string, orderId: string, buyer: BuyerRef, reason?: string) {
    const order = await this.getForBuyer(orderId, buyer);
    if (order.status !== OrderStatus.draft && order.status !== OrderStatus.pending_payment) {
      throw new BadRequestException(`Cannot cancel an order in status "${order.status}".`);
    }
    const updated = await this.admin.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.cancelled, cancelledAt: new Date(), cancellationReason: reason },
    });
    await this.expirationTrigger.cancelExpiration(orderId);
    await this.audit.record({
      actorUserId,
      action: 'order.cancel',
      targetType: 'order',
      targetId: orderId,
      metadata: { reason },
    });
    return updated;
  }

  /**
   * Brief §5 "Product Versioning and Price Integrity" — a
   * `subscription_plan` product's price is never duplicated onto `Product`
   * itself; it is read fresh from the plan's current version here, at the
   * exact moment of order creation, and then frozen onto the `OrderLine`
   * snapshot forever after. Every other product type's price lives on
   * `Product` directly.
   */
  private async resolveEffectivePrice(product: {
    id: string;
    productType: ProductType;
    subscriptionPlanId: string | null;
    priceAmount: Prisma.Decimal | null;
    priceCurrency: string | null;
    examinationId: string | null;
    attemptCredits: number | null;
  }) {
    if (product.productType === ProductType.subscription_plan) {
      const planVersion = await this.admin.subscriptionPlanVersion.findFirst({
        where: { planId: product.subscriptionPlanId!, isCurrent: true },
      });
      if (!planVersion || planVersion.priceAmount === null) {
        throw new BadRequestException(
          'This subscription plan has no priced current version and cannot be purchased.',
        );
      }
      return {
        unitPriceAmount: planVersion.priceAmount,
        unitPriceCurrency: planVersion.priceCurrency ?? 'USD',
        configSnapshot: {
          subscriptionPlanId: product.subscriptionPlanId,
          subscriptionPlanVersionId: planVersion.id,
          billingInterval: planVersion.billingInterval,
          trialDurationDays: planVersion.trialDurationDays,
        } as Prisma.InputJsonValue,
      };
    }
    if (product.priceAmount === null) {
      throw new BadRequestException(
        'This product has no price configured and cannot be purchased.',
      );
    }
    return {
      unitPriceAmount: product.priceAmount,
      unitPriceCurrency: product.priceCurrency ?? 'USD',
      configSnapshot: {
        examinationId: product.examinationId,
        attemptCredits: product.attemptCredits,
      } as Prisma.InputJsonValue,
    };
  }

  private async validateCoupon(
    code: string,
    buyer: BuyerRef,
    subtotal: Prisma.Decimal,
    productIds: string[],
  ) {
    const coupon = await this.admin.coupon.findUnique({ where: { code } });
    if (!coupon || coupon.status !== 'active') {
      throw new BadRequestException('Coupon is not valid.');
    }
    const now = new Date();
    if ((coupon.validFrom && coupon.validFrom > now) || (coupon.validTo && coupon.validTo < now)) {
      throw new BadRequestException('Coupon is not within its valid period.');
    }
    if (
      coupon.eligibleBuyerTypes.length > 0 &&
      !coupon.eligibleBuyerTypes.includes(buyer.buyerType)
    ) {
      throw new BadRequestException('Coupon is not eligible for this buyer type.');
    }
    if (
      coupon.eligibleProductIds.length > 0 &&
      !productIds.some((id) => coupon.eligibleProductIds.includes(id))
    ) {
      throw new BadRequestException('Coupon is not eligible for any product in this order.');
    }
    if (coupon.minPurchaseAmount && subtotal.lt(coupon.minPurchaseAmount)) {
      throw new BadRequestException(
        `Coupon requires a minimum purchase of ${coupon.minPurchaseAmount}.`,
      );
    }
    return coupon;
  }

  private computeDiscount(
    coupon: {
      discountType: DiscountType;
      value: Prisma.Decimal;
      maxDiscountAmount: Prisma.Decimal | null;
    },
    subtotal: Prisma.Decimal,
  ) {
    const raw =
      coupon.discountType === DiscountType.percentage
        ? subtotal.mul(coupon.value).div(100)
        : coupon.value;
    const capped = coupon.maxDiscountAmount
      ? Prisma.Decimal.min(raw, coupon.maxDiscountAmount)
      : raw;
    return Prisma.Decimal.min(capped, subtotal);
  }

  /**
   * Brief §11 "prevent concurrent overuse" — the same atomic
   * conditional-`UPDATE` pattern Milestone 11's `UsageCounter` uses for
   * quota consumption, never a read-then-write check.
   */
  private async redeemCoupon(
    couponId: string,
    orderId: string,
    buyer: BuyerRef,
    discountAmount: Prisma.Decimal,
  ) {
    const rows = await this.admin.$queryRaw<{ id: string }[]>(Prisma.sql`
      UPDATE coupons SET usage_count = usage_count + 1, updated_at = now()
      WHERE id = ${couponId} AND (usage_limit IS NULL OR usage_count < usage_limit)
      RETURNING id
    `);
    if (rows.length === 0) {
      throw new ConflictException(
        'Coupon usage limit has just been reached; please remove it and try again.',
      );
    }
    await this.admin.couponRedemption.create({
      data: {
        couponId,
        orderId,
        buyerType: buyer.buyerType,
        buyerId: buyer.buyerId,
        discountAmount,
      },
    });
  }

  private generateOrderNumber(): string {
    return `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
  }
}
