import { Injectable, NotFoundException } from '@nestjs/common';
import { DiscountStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateCouponDto } from './dto/create-coupon.dto';

/** Brief §11 — admin CRUD for coupons. Validation/redemption itself lives in `OrdersService` (checkout time), not here. */
@Injectable()
export class CouponsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.admin.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async create(actorUserId: string, dto: CreateCouponDto) {
    const coupon = await this.admin.coupon.create({
      data: {
        code: dto.code,
        discountType: dto.discountType,
        value: dto.value,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : undefined,
        validTo: dto.validTo ? new Date(dto.validTo) : undefined,
        usageLimit: dto.usageLimit,
        minPurchaseAmount: dto.minPurchaseAmount,
        maxDiscountAmount: dto.maxDiscountAmount,
        eligibleBuyerTypes: dto.eligibleBuyerTypes ?? [],
        eligibleProductIds: dto.eligibleProductIds ?? [],
        createdById: actorUserId,
      },
    });
    await this.audit.record({
      actorUserId,
      action: 'coupon.create',
      targetType: 'coupon',
      targetId: coupon.id,
      metadata: { code: coupon.code },
    });
    return coupon;
  }

  async deactivate(actorUserId: string, couponId: string) {
    const coupon = await this.admin.coupon.findUnique({ where: { id: couponId } });
    if (!coupon) {
      throw new NotFoundException('Coupon not found.');
    }
    const updated = await this.admin.coupon.update({
      where: { id: couponId },
      data: { status: DiscountStatus.inactive },
    });
    await this.audit.record({
      actorUserId,
      action: 'coupon.deactivate',
      targetType: 'coupon',
      targetId: couponId,
    });
    return updated;
  }
}
