import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CreateWebhookSubscriptionDto } from './dto/create-webhook-subscription.dto';
import { UpdateWebhookSubscriptionDto } from './dto/update-webhook-subscription.dto';
import { WebhookSubscriptionsService } from './webhook-subscriptions.service';

@ApiTags('platform-webhook-subscriptions')
@Controller('platform-admin/webhook-subscriptions')
@AllowCrossTenant()
@RequirePermission('integration.manage')
export class PlatformWebhookSubscriptionsController {
  constructor(private readonly subscriptions: WebhookSubscriptionsService) {}

  @Get()
  @ApiOperation({ summary: 'List platform-wide webhook subscriptions (secret redacted).' })
  list() {
    return this.subscriptions.listForPlatform();
  }

  @Post()
  @ApiOperation({
    summary:
      'Create a platform-wide webhook subscription (matched to every event). The signing secret is returned in full only here.',
  })
  create(@Body() dto: CreateWebhookSubscriptionDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.subscriptions.createForPlatform(actor.id, dto);
  }

  @Patch(':subscriptionId')
  @ApiOperation({ summary: 'Enable/disable a subscription.' })
  update(
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: UpdateWebhookSubscriptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.updateForPlatform(actor.id, subscriptionId, dto);
  }

  @Get(':subscriptionId/deliveries')
  @ApiOperation({ summary: 'Delivery history for one subscription (most recent 100).' })
  deliveries(
    @Param('subscriptionId') subscriptionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.listDeliveries(actor.id, subscriptionId, {});
  }
}
