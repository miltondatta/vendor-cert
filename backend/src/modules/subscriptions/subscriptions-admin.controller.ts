import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { ChangePlanDto } from './dto/change-plan.dto';
import { CreateOverrideDto } from './dto/create-override.dto';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { ExtendSubscriptionDto } from './dto/extend-subscription.dto';
import { ListSubscriptionsQueryDto } from './dto/list-subscriptions-query.dto';
import { EntitlementsService } from './entitlements.service';
import { OverridesAdminService } from './overrides-admin.service';
import { SubscriptionsAdminService } from './subscriptions-admin.service';

/**
 * Brief §12 "Platform Administration" — view/create/activate/suspend/
 * resume/extend/upgrade-downgrade/cancel any subscriber's subscription,
 * plus entitlement overrides and usage/entitlement reporting. Every route
 * is cross-tenant by nature (a platform admin manages subscriptions for
 * subscribers they are never themselves a member of) — the same
 * `@AllowCrossTenant()` + single permission pattern `AcademiesAdminController`
 * already uses, here gated by the already-seeded `plan.manage`.
 */
@ApiTags('subscriptions-admin')
@Controller('platform-admin/subscriptions')
@AllowCrossTenant()
@RequirePermission('plan.manage')
export class SubscriptionsAdminController {
  constructor(
    private readonly subscriptions: SubscriptionsAdminService,
    private readonly entitlements: EntitlementsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List/search subscriptions across every subscriber.' })
  list(@Query() query: ListSubscriptionsQueryDto) {
    return this.subscriptions.list(query);
  }

  @Get(':subscriptionId')
  @ApiOperation({ summary: 'Subscription detail with its status-transition and period history.' })
  getById(@Param('subscriptionId') subscriptionId: string) {
    return this.subscriptions.getById(subscriptionId);
  }

  @Get(':subscriptionId/entitlements')
  @ApiOperation({ summary: "Usage/entitlement report for one subscriber's subscription." })
  async entitlementReport(@Param('subscriptionId') subscriptionId: string) {
    const subscription = await this.subscriptions.getById(subscriptionId);
    const entitlementsList = await this.entitlements.getAllEntitlements({
      subscriberType: subscription.subscriberType,
      subscriberId: subscription.subscriberId,
    });
    const usage = await Promise.all(
      entitlementsList.map(async (e) => ({
        ...e,
        usage: await this.entitlements.getUsage(
          { subscriberType: subscription.subscriberType, subscriberId: subscription.subscriberId },
          e.featureKey,
        ),
      })),
    );
    return { subscriptionId, entitlements: usage };
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Create an administrative subscription for an Academy or Corporate subscriber.',
  })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSubscriptionDto) {
    return this.subscriptions.create(user.id, dto);
  }

  @Post(':subscriptionId/activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Activate a pending subscription.' })
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
  ) {
    return this.subscriptions.activate(user.id, subscriptionId);
  }

  @Post(':subscriptionId/convert-trial')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Convert a trialing subscription to paid access immediately.' })
  convertTrial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
  ) {
    return this.subscriptions.convertTrial(user.id, subscriptionId);
  }

  @Post(':subscriptionId/renew')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Confirm renewal and roll the billing period forward (no payment gateway in this milestone).',
  })
  renew(@CurrentUser() user: AuthenticatedUser, @Param('subscriptionId') subscriptionId: string) {
    return this.subscriptions.renew(user.id, subscriptionId);
  }

  @Post(':subscriptionId/extend')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Manually extend the current period/grace period by N days.' })
  extend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: ExtendSubscriptionDto,
  ) {
    return this.subscriptions.extend(user.id, subscriptionId, dto);
  }

  @Post(':subscriptionId/change-plan')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Upgrade or downgrade to a different plan/version.' })
  changePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: ChangePlanDto,
  ) {
    return this.subscriptions.changePlan(user.id, subscriptionId, dto);
  }

  @Post(':subscriptionId/suspend')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Suspend a subscription directly.' })
  suspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: StatusReasonDto,
  ) {
    return this.subscriptions.suspend(user.id, subscriptionId, dto.reason);
  }

  @Post(':subscriptionId/resume')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Resume a suspended subscription.' })
  resume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: StatusReasonDto,
  ) {
    return this.subscriptions.resume(user.id, subscriptionId, dto.reason);
  }

  @Post(':subscriptionId/cancel')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Cancel a subscription (terminal).' })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: StatusReasonDto,
  ) {
    return this.subscriptions.cancel(user.id, subscriptionId, dto.reason);
  }
}

/** Separate controller/path (`platform-admin/entitlement-overrides`) so overrides are listable/manageable independent of any one subscription. */
@ApiTags('subscriptions-admin')
@Controller('platform-admin/entitlement-overrides')
@AllowCrossTenant()
@RequirePermission('plan.manage')
export class OverridesAdminController {
  constructor(private readonly overrides: OverridesAdminService) {}

  @Get()
  @ApiOperation({ summary: 'List entitlement overrides, optionally filtered by subscriber.' })
  list(@Query() query: PaginationQueryDto & { subscriberType?: string; subscriberId?: string }) {
    return this.overrides.list(query);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Grant a temporary per-subscriber entitlement override.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOverrideDto) {
    return this.overrides.create(user.id, dto);
  }

  @Post(':overrideId/revoke')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Revoke an active override immediately.' })
  revoke(@CurrentUser() user: AuthenticatedUser, @Param('overrideId') overrideId: string) {
    return this.overrides.revoke(user.id, overrideId);
  }
}
