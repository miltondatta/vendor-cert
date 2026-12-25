import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CreateWebhookSubscriptionDto } from './dto/create-webhook-subscription.dto';
import { UpdateWebhookSubscriptionDto } from './dto/update-webhook-subscription.dto';
import { WebhookSubscriptionsService } from './webhook-subscriptions.service';

@ApiTags('corporate-webhook-subscriptions')
@Controller('corporate/:corporateId/webhook-subscriptions')
@RequirePermission('corp.webhook.manage')
export class CorporateWebhookSubscriptionsController {
  constructor(private readonly subscriptions: WebhookSubscriptionsService) {}

  @Get()
  @ApiOperation({ summary: "List this corporate's webhook subscriptions (secret redacted)." })
  list(@Param('corporateId') corporateId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.subscriptions.listForCorporate(actor.id, corporateId);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a webhook subscription. The signing secret is returned in full only here.',
  })
  create(
    @Param('corporateId') corporateId: string,
    @Body() dto: CreateWebhookSubscriptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.createForCorporate(actor.id, corporateId, dto);
  }

  @Patch(':subscriptionId')
  @ApiOperation({ summary: 'Enable/disable a subscription.' })
  update(
    @Param('corporateId') corporateId: string,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: UpdateWebhookSubscriptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.updateForCorporate(actor.id, corporateId, subscriptionId, dto);
  }

  @Get(':subscriptionId/deliveries')
  @ApiOperation({ summary: 'Delivery history for one subscription (most recent 100).' })
  deliveries(
    @Param('corporateId') corporateId: string,
    @Param('subscriptionId') subscriptionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.listDeliveries(actor.id, subscriptionId, { corporateId });
  }
}
