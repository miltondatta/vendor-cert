import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Certification, CertificationStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import type { AcademyCertificationQueryDto } from './dto/academy-certification-query.dto';
import type { CreateAcademyCertificationDto } from './dto/create-academy-certification.dto';
import type { UpdateAcademyCertificationDto } from './dto/update-academy-certification.dto';

type LifecycleAction = 'activate' | 'deactivate' | 'archive';

/**
 * Milestone 06 §9 — an Academy's own custom certifications
 * (`ownerType: 'academy'`). Every read/write goes through
 * `TenantContextService.withTenantContext` — real Postgres RLS
 * (`certifications_tenant_isolation`), not an application-level filter
 * alone, is what stops Academy A from reading/writing Academy B's rows
 * (§9's explicit security requirement, and §16's "do not substitute
 * mocked application checks for real RLS verification"). `ownerType` and
 * `academyId` are always set server-side, never accepted from a DTO.
 */
@Injectable()
export class AcademyCertificationsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(actorUserId: string, academyId: string, query: AcademyCertificationQueryDto) {
    const { skip, take } = paginationArgs(query);
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const where: Record<string, unknown> = { ownerType: 'academy', academyId };
      if (query.status) where.status = query.status;
      if (query.categoryId) where.categoryId = query.categoryId;
      if (query.level) where.level = { equals: query.level, mode: 'insensitive' };
      if (query.q) {
        where.OR = [
          { name: { contains: query.q, mode: 'insensitive' } },
          { code: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ];
      }
      const [data, total] = await Promise.all([
        tx.certification.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
        tx.certification.count({ where }),
      ]);
      return paginate(data, total, query);
    });
  }

  async getById(actorUserId: string, academyId: string, id: string): Promise<Certification> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, (tx) =>
      this.requireOwnCertification(tx, academyId, id),
    );
  }

  async history(actorUserId: string, academyId: string, id: string) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      await this.requireOwnCertification(tx, academyId, id);
      return tx.auditLog.findMany({
        where: { academyId, targetType: 'certification', targetId: id },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async create(
    actorUserId: string,
    academyId: string,
    dto: CreateAcademyCertificationDto,
  ): Promise<Certification> {
    const certification = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        if (dto.categoryId) await this.assertCategoryExists(tx, dto.categoryId);
        return tx.certification.create({
          data: {
            ...dto,
            ownerType: 'academy',
            academyId,
            status: 'draft',
            createdByUserId: actorUserId,
          },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy_certification.create',
      targetType: 'certification',
      targetId: certification.id,
      academyId,
      metadata: { name: certification.name },
    });
    return certification;
  }

  async update(
    actorUserId: string,
    academyId: string,
    id: string,
    dto: UpdateAcademyCertificationDto,
  ): Promise<Certification> {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        await this.requireOwnCertification(tx, academyId, id);
        if (dto.categoryId) await this.assertCategoryExists(tx, dto.categoryId);
        return tx.certification.update({ where: { id }, data: { ...dto } });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'academy_certification.update',
      targetType: 'certification',
      targetId: id,
      academyId,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async setStatus(
    actorUserId: string,
    academyId: string,
    id: string,
    action: LifecycleAction,
  ): Promise<Certification> {
    const transitions: Record<
      LifecycleAction,
      { from: CertificationStatus[]; to: CertificationStatus }
    > = {
      activate: { from: ['draft', 'inactive'], to: 'active' },
      deactivate: { from: ['active'], to: 'inactive' },
      archive: { from: ['draft', 'active', 'inactive'], to: 'archived' },
    };
    const transition = transitions[action];

    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        const certification = await this.requireOwnCertification(tx, academyId, id);
        if (!transition.from.includes(certification.status)) {
          throw new BadRequestException(
            `Cannot ${action} a certification whose current status is "${certification.status}".`,
          );
        }
        return tx.certification.update({ where: { id }, data: { status: transition.to } });
      },
    );

    await this.audit.record({
      actorUserId,
      action: `academy_certification.${action}`,
      targetType: 'certification',
      targetId: id,
      academyId,
      metadata: { newStatus: transition.to },
    });
    return updated;
  }

  private async requireOwnCertification(
    tx: Prisma.TransactionClient,
    academyId: string,
    id: string,
  ): Promise<Certification> {
    const certification = await tx.certification.findFirst({
      where: { id, ownerType: 'academy', academyId },
    });
    if (!certification) throw new NotFoundException('Certification not found.');
    return certification;
  }

  private async assertCategoryExists(
    tx: Prisma.TransactionClient,
    categoryId: string,
  ): Promise<void> {
    const category = await tx.category.findFirst({ where: { id: categoryId, deletedAt: null } });
    if (!category)
      throw new BadRequestException('categoryId does not reference an existing category.');
  }
}
