import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { ProductsService } from './products.service';

/**
 * Brief §5 catalog browsing — authenticated, no specific permission, the
 * same "catalog browse" convention `PlansCatalogController` (Milestone 11)
 * and `certifications.controller.ts`/`taxonomy.controller.ts` already
 * established. Active products only, across every seller/type — a
 * candidate, an Academy and a Corporate account all browse the exact same
 * catalog and see only what `allowedBuyerTypes` actually lets them buy.
 */
@ApiTags('commerce-catalog')
@Controller('commerce/products')
export class ProductsCatalogController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Browse the active product catalog.' })
  list(@Query() query: ListProductsQueryDto) {
    return this.products.listPublic(query);
  }

  @Get(':productId')
  @ApiOperation({ summary: 'Active product detail.' })
  getById(@Param('productId') productId: string) {
    return this.products.getPublicById(productId);
  }
}
