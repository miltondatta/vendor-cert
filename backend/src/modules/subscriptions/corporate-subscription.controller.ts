import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SubscriptionSelfServiceService } from './subscription-self-service.service';

/** Brief §12 "Corporate APIs" — the identical surface `AcademySubscriptionController` exposes, parameterized to the corporate tenant instead (`corp.subscription.view`, Owner/Admin only). */
@ApiTags('corporate-subscription')
@Controller('corporate/:corporateId/subscription')
@RequirePermission('corp.subscription.view')
export class CorporateSubscriptionController {
  constructor(private readonly selfService: SubscriptionSelfServiceService) {}

  @Get()
  @ApiOperation({ summary: "The corporate account's current subscription, plan and entitlements." })
  current(@CurrentUser() user: AuthenticatedUser, @Param('corporateId') corporateId: string) {
    return this.selfService.getCurrentSubscription(user.id, {
      subscriberType: 'corporate',
      subscriberId: corporateId,
    });
  }

  @Get('entitlements')
  @ApiOperation({
    summary: 'Every resolved feature entitlement (plan + active overrides) and current usage.',
  })
  entitlements(@Param('corporateId') corporateId: string) {
    return this.selfService.getEntitlements({
      subscriberType: 'corporate',
      subscriberId: corporateId,
    });
  }

  @Get('history')
  @ApiOperation({
    summary: 'Status-transition history across every subscription this corporate account has had.',
  })
  history(@CurrentUser() user: AuthenticatedUser, @Param('corporateId') corporateId: string) {
    return this.selfService.getHistory(user.id, {
      subscriberType: 'corporate',
      subscriberId: corporateId,
    });
  }

  @Get('periods')
  @ApiOperation({ summary: 'Completed billing/trial periods.' })
  periods(@CurrentUser() user: AuthenticatedUser, @Param('corporateId') corporateId: string) {
    return this.selfService.getPeriods(user.id, {
      subscriberType: 'corporate',
      subscriberId: corporateId,
    });
  }
}
