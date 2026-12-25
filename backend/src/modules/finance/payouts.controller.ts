import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PayoutStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { RequestPayoutDto } from './dto/request-payout.dto';
import { PayoutsService } from './payouts.service';

/** Brief §15, Academy side — `fin.view`/`fin.manage` (seeded in Milestone 03). */
@ApiTags('academy-payouts')
@Controller('academies/:academyId/payouts')
export class AcademyPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get()
  @RequirePermission('fin.view')
  @ApiOperation({ summary: "This academy's own payout history." })
  list(@Param('academyId') academyId: string) {
    return this.payouts.listForAcademy(academyId);
  }

  @Get('balance')
  @RequirePermission('fin.view')
  @ApiOperation({ summary: "This academy's currently available (un-requested) balance." })
  async balance(@Param('academyId') academyId: string) {
    const availableBalance = await this.payouts.getAvailableBalance(academyId);
    return { availableBalance };
  }

  @Post()
  @RequirePermission('fin.manage')
  @ApiOperation({ summary: 'Request a payout of (up to) the available balance.' })
  request(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Body() dto: RequestPayoutDto,
  ) {
    return this.payouts.request(user.id, academyId, dto);
  }
}

/** Brief §15, platform side — approval/payment, `financial.manage` gated. */
@ApiTags('payouts-admin')
@Controller('platform-admin/payouts')
@AllowCrossTenant()
export class PlatformPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get()
  @RequirePermission('financial.view')
  @ApiOperation({ summary: 'List every payout, optionally filtered by status.' })
  list(@Query('status') status?: PayoutStatus) {
    return this.payouts.listAll(status);
  }

  @Post(':payoutId/decision')
  @RequirePermission('financial.manage')
  @ApiOperation({ summary: 'Approve or reject a pending payout request.' })
  decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payoutId') payoutId: string,
    @Body() dto: { decision: 'approve' | 'reject'; payableAmount?: number; reason?: string },
  ) {
    return dto.decision === 'approve'
      ? this.payouts.approve(user.id, payoutId, dto.payableAmount)
      : this.payouts.reject(user.id, payoutId, dto.reason ?? 'Rejected by platform administrator.');
  }

  @Post(':payoutId/mark-paid')
  @RequirePermission('financial.manage')
  @ApiOperation({
    summary: 'Record that an approved payout was actually paid out by an already-authorized means.',
  })
  markPaid(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payoutId') payoutId: string,
    @Body() dto: { providerPayoutReference?: string },
  ) {
    return this.payouts.markPaid(user.id, payoutId, dto.providerPayoutReference);
  }

  @Post(':payoutId/mark-failed')
  @RequirePermission('financial.manage')
  @ApiOperation({ summary: 'Record that a payout attempt failed.' })
  markFailed(
    @CurrentUser() user: AuthenticatedUser,
    @Param('payoutId') payoutId: string,
    @Body() dto: StatusReasonDto,
  ) {
    return this.payouts.markFailed(user.id, payoutId, dto.reason ?? 'Payout failed.');
  }
}
