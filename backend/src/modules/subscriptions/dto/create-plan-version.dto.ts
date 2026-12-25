import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { BillingInterval, EntitlementLimitType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class PlanFeatureEntitlementInputDto {
  @ApiProperty()
  @IsString()
  featureKey!: string;

  @ApiProperty()
  @IsString()
  featureName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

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
}

/**
 * Brief §5 "Plan Versioning" — a new version's entitlement list is given
 * in full each time (never a partial PATCH-merge against the previous
 * version), so "what this exact version grants" is always reconstructible
 * by reading one row set, never by replaying a diff history.
 */
export class CreatePlanVersionDto {
  @ApiProperty({ enum: BillingInterval })
  @IsEnum(BillingInterval)
  billingInterval!: BillingInterval;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  trialDurationDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceAmount?: number;

  @ApiPropertyOptional({ default: 'USD' })
  @IsOptional()
  @IsString()
  priceCurrency?: string;

  @ApiProperty({ type: [PlanFeatureEntitlementInputDto] })
  @ValidateNested({ each: true })
  @Type(() => PlanFeatureEntitlementInputDto)
  entitlements!: PlanFeatureEntitlementInputDto[];
}
