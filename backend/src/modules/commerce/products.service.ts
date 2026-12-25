import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductSellerType, ProductStatus, ProductType } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateProductDto } from './dto/create-product.dto';
import type { ListProductsQueryDto } from './dto/list-products-query.dto';
import type { UpdateProductDto } from './dto/update-product.dto';

/**
 * Brief §4/§5. Writes always go through `AdminPrismaService` — even an
 * Academy's own product is written here, not through the RLS-bound tenant
 * connection, because `AdminPrismaService` is the connection every other
 * cross-cutting commerce write in this milestone uses (orders spanning
 * several academies, webhook-triggered fulfillment with no tenant
 * context) and a Product row needs to be visible to that same orchestration
 * layer without a second connection. Real RLS still protects *reads*
 * (`products_select`/`_insert`/`_update` policies, migration
 * `20261225112146`) — `app_user`'s own policy would reject a write to
 * another academy's product even if this service had a bug, so tenant
 * isolation is never resting on this service's own checks alone. The
 * controllers (`AcademyProductsController`/`PlatformProductsController`)
 * each call this with the caller's own academy id already fixed by the
 * route, never trusting a body-supplied `sellerAcademyId` for which
 * academy is being written to.
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async listPublic(query: ListProductsQueryDto) {
    const { skip, take } = paginationArgs(query);
    const where = {
      status: ProductStatus.active,
      ...(query.productType ? { productType: query.productType } : {}),
      ...(query.sellerType ? { sellerType: query.sellerType } : {}),
      ...(query.buyerType ? { allowedBuyerTypes: { has: query.buyerType } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { code: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.product.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.product.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getPublicById(productId: string) {
    const product = await this.admin.product.findFirst({
      where: { id: productId, status: ProductStatus.active },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  async list(query: ListProductsQueryDto, scope: { sellerAcademyId?: string } = {}) {
    const { skip, take } = paginationArgs(query);
    const where = {
      ...(scope.sellerAcademyId ? { sellerAcademyId: scope.sellerAcademyId } : {}),
      ...(query.productType ? { productType: query.productType } : {}),
      ...(query.sellerType ? { sellerType: query.sellerType } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { code: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.admin.product.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.product.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(productId: string, scope: { sellerAcademyId?: string } = {}) {
    const product = await this.admin.product.findUnique({ where: { id: productId } });
    if (!product || (scope.sellerAcademyId && product.sellerAcademyId !== scope.sellerAcademyId)) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  async create(actorUserId: string, dto: CreateProductDto, fixedSellerAcademyId?: string) {
    const sellerAcademyId = fixedSellerAcademyId ?? dto.sellerAcademyId;
    this.validateOwnership(dto.sellerType, sellerAcademyId);
    this.validateTypeReferences(dto);

    const product = await this.admin.product.create({
      data: {
        code: dto.code,
        name: dto.name,
        description: dto.description,
        productType: dto.productType,
        sellerType: dto.sellerType,
        sellerAcademyId: dto.sellerType === ProductSellerType.academy ? sellerAcademyId : null,
        allowedBuyerTypes: dto.allowedBuyerTypes,
        subscriptionPlanId:
          dto.productType === ProductType.subscription_plan ? dto.subscriptionPlanId : null,
        examinationId:
          dto.productType === ProductType.examination_package ||
          dto.productType === ProductType.exam_attempt_credit
            ? dto.examinationId
            : null,
        attemptCredits: dto.attemptCredits,
        priceAmount: dto.productType === ProductType.subscription_plan ? null : dto.priceAmount,
        priceCurrency: dto.priceCurrency ?? 'USD',
        taxConfigRef: dto.taxConfigRef,
        createdById: actorUserId,
      },
    });

    await this.audit.record({
      actorUserId,
      action: 'product.create',
      targetType: 'product',
      targetId: product.id,
      academyId: product.sellerAcademyId ?? undefined,
      metadata: { productType: product.productType, sellerType: product.sellerType },
    });
    return product;
  }

  async update(
    actorUserId: string,
    productId: string,
    dto: UpdateProductDto,
    scope: { sellerAcademyId?: string } = {},
  ) {
    const existing = await this.getById(productId, scope);
    const updated = await this.admin.product.update({
      where: { id: existing.id },
      data: { ...dto },
    });
    await this.audit.record({
      actorUserId,
      action: 'product.update',
      targetType: 'product',
      targetId: productId,
      academyId: existing.sellerAcademyId ?? undefined,
    });
    return updated;
  }

  async setStatus(
    actorUserId: string,
    productId: string,
    status: ProductStatus,
    scope: { sellerAcademyId?: string } = {},
  ) {
    const existing = await this.getById(productId, scope);
    const updated = await this.admin.product.update({
      where: { id: existing.id },
      data: {
        status,
        archivedAt: status === ProductStatus.archived ? new Date() : existing.archivedAt,
      },
    });
    await this.audit.record({
      actorUserId,
      action: `product.${status}`,
      targetType: 'product',
      targetId: productId,
      academyId: existing.sellerAcademyId ?? undefined,
    });
    return updated;
  }

  private validateOwnership(sellerType: ProductSellerType, sellerAcademyId?: string) {
    if (sellerType === ProductSellerType.academy && !sellerAcademyId) {
      throw new BadRequestException('sellerAcademyId is required when sellerType is "academy".');
    }
    if (sellerType === ProductSellerType.platform && sellerAcademyId) {
      throw new BadRequestException(
        'sellerAcademyId must be omitted when sellerType is "platform".',
      );
    }
  }

  private validateTypeReferences(dto: CreateProductDto) {
    if (dto.productType === ProductType.subscription_plan && !dto.subscriptionPlanId) {
      throw new BadRequestException(
        'subscriptionPlanId is required for a subscription_plan product.',
      );
    }
    if (
      (dto.productType === ProductType.examination_package ||
        dto.productType === ProductType.exam_attempt_credit) &&
      !dto.examinationId
    ) {
      throw new BadRequestException(`examinationId is required for a ${dto.productType} product.`);
    }
    if (dto.productType !== ProductType.subscription_plan && dto.priceAmount === undefined) {
      throw new BadRequestException(
        'priceAmount is required for every product type except subscription_plan.',
      );
    }
  }
}
