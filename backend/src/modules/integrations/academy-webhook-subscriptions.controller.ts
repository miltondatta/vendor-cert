import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CreateWebhookSubscriptionDto } from './dto/create-webhook-subscription.dto';
import { UpdateWebhookSubscriptionDto } from './dto/update-webhook-subscription.dto';
import { WebhookSubscriptionsService } from './webhook-subscriptions.service';

@ApiTags('academy-webhook-subscriptions')
@Controller('academies/:academyId/webhook-subscriptions')
@RequirePermission('webhook.manage')
export class AcademyWebhookSubscriptionsController {
  constructor(private readonly subscriptions: WebhookSubscriptionsService) {}

  @Get()
  @ApiOperation({ summary: "List this academy's webhook subscriptions (secret redacted)." })
  list(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.subscriptions.listForAcademy(actor.id, academyId);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a webhook subscription. The signing secret is returned in full only here.',
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateWebhookSubscriptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.createForAcademy(actor.id, academyId, dto);
  }

  @Patch(':subscriptionId')
  @ApiOperation({ summary: 'Enable/disable a subscription.' })
  update(
    @Param('academyId') academyId: string,
    @Param('subscriptionId') subscriptionId: string,
    @Body() dto: UpdateWebhookSubscriptionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.updateForAcademy(actor.id, academyId, subscriptionId, dto);
  }

  @Get(':subscriptionId/deliveries')
  @ApiOperation({ summary: 'Delivery history for one subscription (most recent 100).' })
  deliveries(
    @Param('academyId') academyId: string,
    @Param('subscriptionId') subscriptionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.subscriptions.listDeliveries(actor.id, subscriptionId, { academyId });
  }
}
