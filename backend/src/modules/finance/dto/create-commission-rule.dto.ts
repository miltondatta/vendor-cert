import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { CommissionBasis, CommissionScope, ProductType } from '@prisma/client';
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

/** Brief §13. `tiers` is a free-form JSON array for a `tiered` basis (e.g. `[{upTo: 1000, rate: 0.1}, ...]`) — this milestone does not define a concrete tiered schema (no approved policy exists), so it is preserved verbatim rather than parsed. */
export class CreateCommissionRuleDto {
  @ApiProperty({ enum: CommissionScope })
  @IsEnum(CommissionScope)
  scope!: CommissionScope;

  @ApiPropertyOptional({ description: 'Required when scope="academy".' })
  @IsOptional()
  @IsString()
  academyId?: string;

  @ApiPropertyOptional({ description: 'Required when scope="industry".' })
  @IsOptional()
  @IsString()
  industryId?: string;

  @ApiProperty({ enum: CommissionBasis })
  @IsEnum(CommissionBasis)
  basis!: CommissionBasis;

  @ApiPropertyOptional({ description: 'A 0-1 fraction, required when basis="percentage".' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  rate?: number;

  @ApiPropertyOptional({ description: 'Required when basis="fixed".' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixedAmount?: number;

  @ApiPropertyOptional({
    description:
      'Required when basis="tiered"; this milestone does not validate a specific tier schema.',
  })
  @IsOptional()
  tiers?: unknown;

  @ApiPropertyOptional({
    enum: ProductType,
    isArray: true,
    description: 'Empty/omitted means every product type.',
  })
  @IsOptional()
  @IsArray()
  @IsEnum(ProductType, { each: true })
  productTypes?: ProductType[];

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveTo?: string;
}
