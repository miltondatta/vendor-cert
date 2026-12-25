import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class OrderLineInputDto {
  @ApiProperty()
  @IsString()
  productId!: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;
}

/**
 * Brief §6 — checkout. `buyerType`/`buyerId` are never read from this body:
 * the controller fixes them from the authenticated user (candidate
 * self-checkout) or the `:corporateId` path param (corporate checkout) —
 * brief §6 "prevent client-submitted totals from being trusted" extends to
 * the buyer identity itself, not only the money fields.
 */
export class CreateOrderDto {
  @ApiProperty({ type: [OrderLineInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderLineInputDto)
  lines!: OrderLineInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({
    description:
      'Which provider to use for the accompanying payment attempt; defaults to the only configured provider.',
  })
  @IsOptional()
  @IsString()
  paymentProvider?: string;
}
