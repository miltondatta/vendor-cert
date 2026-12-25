import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderBuyerType, ProductSellerType, ProductType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';

/**
 * Brief §5. `sellerAcademyId` is required when `sellerType='academy'` and
 * forbidden when `sellerType='platform'` — validated in `ProductsService`,
 * not here, since which is required depends on another field's value.
 * `subscriptionPlanId`/`examinationId`/`attemptCredits` are validated
 * against `productType` the same way (brief §4 "do not assume every
 * product can be sold by every seller... define eligibility explicitly").
 */
export class CreateProductDto {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: ProductType })
  @IsEnum(ProductType)
  productType!: ProductType;

  @ApiProperty({ enum: ProductSellerType })
  @IsEnum(ProductSellerType)
  sellerType!: ProductSellerType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sellerAcademyId?: string;

  @ApiProperty({ enum: OrderBuyerType, isArray: true })
  @IsArray()
  @IsEnum(OrderBuyerType, { each: true })
  allowedBuyerTypes!: OrderBuyerType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subscriptionPlanId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  examinationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  attemptCredits?: number;

  @ApiPropertyOptional({
    description:
      "Omit for a subscription_plan product — its price is always the referenced plan version's own price.",
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  priceAmount?: number;

  @ApiPropertyOptional({ default: 'USD' })
  @IsOptional()
  @IsString()
  priceCurrency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  taxConfigRef?: string;
}
