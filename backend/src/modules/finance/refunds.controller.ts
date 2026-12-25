import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RefundStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { RequestRefundDto } from './dto/request-refund.dto';
import { RefundsService } from './refunds.service';

/**
 * Brief §14 — platform-administered refund lifecycle. Initiating a refund
 * request directly from the buyer side (a candidate/corporate asking for
 * their own money back) is a reasonable future extension but out of this
 * milestone's scope budget — see `MILESTONE_12_REPORT.md` §7; for now
 * every refund is requested *and* approved through this platform-admin
 * surface, `financial.view`/`financial.manage` gated exactly like every
 * other cross-tenant financial route in this milestone.
 */
@ApiTags('refunds')
@Controller('platform-admin/refunds')
@AllowCrossTenant()
export class RefundsController {
  constructor(
    private readonly refunds: RefundsService,
    private readonly admin: AdminPrismaService,
  ) {}

  @Get()
  @RequirePermission('financial.view')
  @ApiOperation({ summary: 'List refunds.' })
  list(@Query('status') status?: RefundStatus) {
    return this.admin.refund.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get(':refundId')
  @RequirePermission('financial.view')
  @ApiOperation({ summary: 'Refund detail.' })
  getById(@Param('refundId') refundId: string) {
    return this.admin.refund.findUniqueOrThrow({ where: { id: refundId } });
  }

  @Post()
  @RequirePermission('financial.manage')
  @ApiOperation({
    summary:
      'Request a refund against a payment transaction (or one specific order line within it).',
  })
  request(@CurrentUser() user: AuthenticatedUser, @Body() dto: RequestRefundDto) {
    return this.refunds.request(user.id, dto);
  }

  @Post(':refundId/approve')
  @RequirePermission('financial.manage')
  @ApiOperation({
    summary: 'Approve a requested refund and initiate it with the payment provider.',
  })
  approve(@CurrentUser() user: AuthenticatedUser, @Param('refundId') refundId: string) {
    return this.refunds.approve(user.id, refundId);
  }

  @Post(':refundId/entitlement-action')
  @RequirePermission('financial.manage')
  @ApiOperation({
    summary:
      'Record the authorized decision on what (if anything) happens to the related subscription/entitlement.',
  })
  recordEntitlementAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('refundId') refundId: string,
    @Body() dto: { action: string },
  ) {
    return this.refunds.recordEntitlementAction(user.id, refundId, dto.action);
  }
}
