import { ApiPropertyOptional } from '@nestjs/swagger';
import { OrderBuyerType, ProductSellerType, ProductType } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class ListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ProductType })
  @IsOptional()
  @IsEnum(ProductType)
  productType?: ProductType;

  @ApiPropertyOptional({ enum: ProductSellerType })
  @IsOptional()
  @IsEnum(ProductSellerType)
  sellerType?: ProductSellerType;

  @ApiPropertyOptional({ enum: OrderBuyerType })
  @IsOptional()
  @IsEnum(OrderBuyerType)
  buyerType?: OrderBuyerType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;
}
