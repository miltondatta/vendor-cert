import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CouponsService } from './coupons.service';
import { CreateCouponDto } from './dto/create-coupon.dto';

/** Brief §11 — platform-managed coupons, gated by `financial.manage`. No academy-scoped coupon surface this milestone (brief "do not introduce an elaborate marketing automation system" — a minimal, platform-only framework). */
@ApiTags('coupons-admin')
@Controller('platform-admin/coupons')
@AllowCrossTenant()
@RequirePermission('financial.manage')
export class CouponsAdminController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @ApiOperation({ summary: 'List every coupon.' })
  list() {
    return this.coupons.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a coupon.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCouponDto) {
    return this.coupons.create(user.id, dto);
  }

  @Post(':couponId/deactivate')
  @ApiOperation({ summary: 'Deactivate a coupon.' })
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('couponId') couponId: string) {
    return this.coupons.deactivate(user.id, couponId);
  }
}
