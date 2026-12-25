import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SubscriptionSelfServiceService } from './subscription-self-service.service';

/**
 * Brief §12 "Academy APIs" — "Academy users must only see their own
 * Academy subscription." `TenantGuard` (the route's `:academyId`) and
 * `@RequirePermission('subscription.view')` (Owner/Administrator only —
 * see `roles.catalogue.ts`) do all of the real enforcement; this
 * controller trusts nothing from the request body, only the already-
 * proven path parameter.
 */
@ApiTags('academy-subscription')
@Controller('academies/:academyId/subscription')
@RequirePermission('subscription.view')
export class AcademySubscriptionController {
  constructor(private readonly selfService: SubscriptionSelfServiceService) {}

  @Get()
  @ApiOperation({ summary: "The academy's current subscription, plan and entitlements." })
  current(@CurrentUser() user: AuthenticatedUser, @Param('academyId') academyId: string) {
    return this.selfService.getCurrentSubscription(user.id, {
      subscriberType: 'academy',
      subscriberId: academyId,
    });
  }

  @Get('entitlements')
  @ApiOperation({
    summary: 'Every resolved feature entitlement (plan + active overrides) and current usage.',
  })
  entitlements(@Param('academyId') academyId: string) {
    return this.selfService.getEntitlements({ subscriberType: 'academy', subscriberId: academyId });
  }

  @Get('history')
  @ApiOperation({
    summary: 'Status-transition history across every subscription this academy has had.',
  })
  history(@CurrentUser() user: AuthenticatedUser, @Param('academyId') academyId: string) {
    return this.selfService.getHistory(user.id, {
      subscriberType: 'academy',
      subscriberId: academyId,
    });
  }

  @Get('periods')
  @ApiOperation({ summary: 'Completed billing/trial periods.' })
  periods(@CurrentUser() user: AuthenticatedUser, @Param('academyId') academyId: string) {
    return this.selfService.getPeriods(user.id, {
      subscriberType: 'academy',
      subscriberId: academyId,
    });
  }
}
