import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProductSellerType, ProductStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

/**
 * Brief §5, platform side. `financial.manage` (already seeded in
 * Milestone 03, anticipating this milestone — see
 * `permissions.catalogue.ts`) gates every write; the Platform surface
 * manages products of *either* `sellerType`, including platform-owned
 * ones no Academy route could ever create.
 */
@ApiTags('products-admin')
@Controller('platform-admin/products')
@AllowCrossTenant()
@RequirePermission('financial.manage')
export class PlatformProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'List every product across every seller (any status).' })
  list(@Query() query: ListProductsQueryDto) {
    return this.products.list(query);
  }

  @Get(':productId')
  @ApiOperation({ summary: 'Product detail (any status).' })
  getById(@Param('productId') productId: string) {
    return this.products.getById(productId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a product, platform- or academy-owned.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.products.create(user.id, dto);
  }

  @Patch(':productId')
  @ApiOperation({ summary: "Update a product's metadata." })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user.id, productId, dto);
  }

  @Post(':productId/activate')
  @ApiOperation({ summary: 'Make a product purchasable from the public catalog.' })
  activate(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.products.setStatus(user.id, productId, ProductStatus.active);
  }

  @Post(':productId/deactivate')
  @ApiOperation({ summary: 'Remove a product from the public catalog without archiving it.' })
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.products.setStatus(user.id, productId, ProductStatus.inactive);
  }

  @Post(':productId/archive')
  @ApiOperation({ summary: 'Retire a product permanently.' })
  archive(@CurrentUser() user: AuthenticatedUser, @Param('productId') productId: string) {
    return this.products.setStatus(user.id, productId, ProductStatus.archived);
  }
}

/**
 * Brief §5, Academy side. `mkt.manage`/`mkt.view` (already seeded in
 * Milestone 03) gate this exactly like every other Academy-tenant write
 * surface — `sellerType`/`sellerAcademyId` are always fixed from the
 * route's own `:academyId`, never from the request body, so an Academy
 * can never create a product on another academy's behalf or a
 * platform-owned one.
 */
@ApiTags('products-admin')
@Controller('academies/:academyId/products')
export class AcademyProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermission('mkt.view')
  @ApiOperation({ summary: "List this academy's own products (any status)." })
  list(@Param('academyId') academyId: string, @Query() query: ListProductsQueryDto) {
    return this.products.list(query, { sellerAcademyId: academyId });
  }

  @Get(':productId')
  @RequirePermission('mkt.view')
  @ApiOperation({ summary: 'Product detail, scoped to this academy.' })
  getById(@Param('academyId') academyId: string, @Param('productId') productId: string) {
    return this.products.getById(productId, { sellerAcademyId: academyId });
  }

  @Post()
  @RequirePermission('mkt.manage')
  @ApiOperation({ summary: "Create one of this academy's own products." })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Body() dto: CreateProductDto,
  ) {
    return this.products.create(
      user.id,
      { ...dto, sellerType: ProductSellerType.academy },
      academyId,
    );
  }

  @Patch(':productId')
  @RequirePermission('mkt.manage')
  @ApiOperation({ summary: "Update one of this academy's own products." })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Param('productId') productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user.id, productId, dto, { sellerAcademyId: academyId });
  }

  @Post(':productId/activate')
  @RequirePermission('mkt.manage')
  @ApiOperation({ summary: 'Make this product purchasable from the public catalog.' })
  activate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Param('productId') productId: string,
  ) {
    return this.products.setStatus(user.id, productId, ProductStatus.active, {
      sellerAcademyId: academyId,
    });
  }

  @Post(':productId/deactivate')
  @RequirePermission('mkt.manage')
  @ApiOperation({ summary: 'Remove this product from the public catalog without archiving it.' })
  deactivate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Param('productId') productId: string,
  ) {
    return this.products.setStatus(user.id, productId, ProductStatus.inactive, {
      sellerAcademyId: academyId,
    });
  }

  @Post(':productId/archive')
  @RequirePermission('mkt.manage')
  @ApiOperation({ summary: 'Retire this product permanently.' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('academyId') academyId: string,
    @Param('productId') productId: string,
  ) {
    return this.products.setStatus(user.id, productId, ProductStatus.archived, {
      sellerAcademyId: academyId,
    });
  }
}
