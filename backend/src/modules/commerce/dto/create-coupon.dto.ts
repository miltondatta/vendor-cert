import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DiscountType, OrderBuyerType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateCouponDto {
  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  discountType!: DiscountType;

  @ApiProperty({
    description: 'A fixed-currency amount or a percentage (0-100), per discountType.',
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  value!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  validFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  validTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPurchaseAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxDiscountAmount?: number;

  @ApiPropertyOptional({
    enum: OrderBuyerType,
    isArray: true,
    description: 'Empty/omitted means every buyer type.',
  })
  @IsOptional()
  @IsArray()
  @IsEnum(OrderBuyerType, { each: true })
  eligibleBuyerTypes?: OrderBuyerType[];

  @ApiPropertyOptional({ type: [String], description: 'Empty/omitted means every product.' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  eligibleProductIds?: string[];
}
