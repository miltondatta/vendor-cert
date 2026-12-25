import { ApiProperty } from '@nestjs/swagger';
import { WebhookSubscriptionStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateWebhookSubscriptionDto {
  @ApiProperty({ enum: WebhookSubscriptionStatus })
  @IsEnum(WebhookSubscriptionStatus)
  status!: WebhookSubscriptionStatus;
}
