import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubscriberType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';

/** Brief §7/§12 — "platform-authorized administrative activation is permitted" for this milestone; never triggered by a simulated payment. */
export class CreateSubscriptionDto {
  @ApiProperty({ enum: SubscriberType })
  @IsEnum(SubscriberType)
  subscriberType!: SubscriberType;

  @ApiProperty()
  @IsString()
  subscriberId!: string;

  @ApiProperty()
  @IsString()
  planId!: string;

  @ApiPropertyOptional({ description: "Defaults to the plan's current version." })
  @IsOptional()
  @IsString()
  planVersionId?: string;

  @ApiPropertyOptional({
    description: 'Start in trial for this many days instead of activating immediately.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  trialDays?: number;
}
