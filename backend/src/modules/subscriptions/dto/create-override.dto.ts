import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EntitlementLimitType, SubscriberType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreateOverrideDto {
  @ApiProperty({ enum: SubscriberType })
  @IsEnum(SubscriberType)
  subscriberType!: SubscriberType;

  @ApiProperty()
  @IsString()
  subscriberId!: string;

  @ApiProperty()
  @IsString()
  featureKey!: string;

  @ApiProperty({ enum: EntitlementLimitType })
  @IsEnum(EntitlementLimitType)
  limitType!: EntitlementLimitType;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  limitValue?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  unlimited?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ description: 'Required — why this override is being granted.' })
  @IsString()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string;
}
