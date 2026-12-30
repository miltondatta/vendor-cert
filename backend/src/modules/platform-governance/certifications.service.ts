import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Certification, CertificationStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import {
  NOTICE_TRANSACTION,
  TemplateNotifier,
} from '../certification-templates/template-notifier.service';
import type { CertificationQueryDto } from './dto/certification-query.dto';
import type { CreateCertificationDto } from './dto/create-certification.dto';
import type { UpdateCertificationDto } from './dto/update-certification.dto';

type LifecycleAction = 'activate' | 'deactivate' | 'archive';

/**
 * Milestone 06 §6/§8 — platform-owned half of the unified `certifications`
 * table (`ownerType: 'platform'`). Reads use the plain `TenantPrismaService`
 * connection with no tenant context set at all: the `certifications_tenant_
 * isolation` RLS policy's first branch (`owner_type = 'platform'`) is
 * unconditional, so this correctly returns platform rows regardless of
 * whether the caller happens to belong to an academy — see the migration's
 * policy and MILESTONE_06_REPORT.md §1 for why no `withTenantContext` call
 * is needed for a context-less read. Writes go through `AdminPrismaService`
 * (BYPASSRLS), gated upstream by `PermissionGuard`'s `certification.manage`
 * (platform scope) check — never through the RLS-bound `app_user`
 * connection, and `ownerType`/`academyId` are never accepted from request
 * DTOs, so there is no code path by which this service could construct an
 * academy-owned row.
 *
 * Status lifecycle (§8): draft → active ⇄ inactive → archived. `archived`
 * is terminal — no physical delete exists anywhere in this service, per
 * the brief's "no physical deletion of certifications referenced by
 * historical examinations/offerings."
 */
@Injectable()
export class CertificationsService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    /** Not in the worker process, which changes no status. */
    @Optional() private readonly notifier?: TemplateNotifier,
  ) {}

  async list(query: CertificationQueryDto, options: { forPublic: boolean }) {
    const where: Record<string, unknown> = { ownerType: 'platform' };
    if (options.forPublic) {
      where.status = 'active';
    } else if (query.status) {
      where.status = query.status;
    }
    if (query.authorityId) where.authorityId = query.authorityId;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.level) where.level = { equals: query.level, mode: 'insensitive' };
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { code: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
      ];
    }

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.tenantPrisma.certification.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
        include: {
          authority: { select: { id: true, name: true, code: true } },
          category: { select: { id: true, name: true } },
        },
      }),
      this.tenantPrisma.certification.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(id: string, options: { forPublic: boolean }): Promise<Certification> {
    const where: Record<string, unknown> = { id, ownerType: 'platform' };
    if (options.forPublic) where.status = 'active';
    const certification = await this.tenantPrisma.certification.findFirst({
      where,
      include: {
        authority: { select: { id: true, name: true, code: true } },
        category: { select: { id: true, name: true } },
      },
    });
    if (!certification) throw new NotFoundException('Certification not found.');
    return certification;
  }

  async history(id: string) {
    await this.getPlatformRowOrThrow(id);
    return this.admin.auditLog.findMany({
      where: { targetType: 'certification', targetId: id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(actorUserId: string, dto: CreateCertificationDto): Promise<Certification> {
    const authority = await this.admin.certificationAuthority.findFirst({
      where: { id: dto.authorityId, deletedAt: null },
    });
    if (!authority)
      throw new BadRequestException(
        'authorityId does not reference an existing certification authority.',
      );
    if (dto.categoryId) await this.assertCategoryExists(dto.categoryId);
    if (dto.code) await this.assertCodeAvailable(dto.code);

    const certification = await this.admin.certification.create({
      data: { ...dto, ownerType: 'platform', status: 'draft', createdByUserId: actorUserId },
    });

    await this.audit.record({
      actorUserId,
      action: 'certification.create',
      targetType: 'certification',
      targetId: certification.id,
      metadata: { name: certification.name, authorityId: certification.authorityId },
    });
    return certification;
  }

  async update(
    actorUserId: string,
    id: string,
    dto: UpdateCertificationDto,
  ): Promise<Certification> {
    await this.getPlatformRowOrThrow(id);
    if (dto.authorityId) {
      const authority = await this.admin.certificationAuthority.findFirst({
        where: { id: dto.authorityId, deletedAt: null },
      });
      if (!authority)
        throw new BadRequestException(
          'authorityId does not reference an existing certification authority.',
        );
    }
    if (dto.categoryId) await this.assertCategoryExists(dto.categoryId);
    if (dto.code) await this.assertCodeAvailable(dto.code, id);

    const updated = await this.admin.certification.update({ where: { id }, data: { ...dto } });
    await this.audit.record({
      actorUserId,
      action: 'certification.update',
      targetType: 'certification',
      targetId: id,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async setStatus(
    actorUserId: string,
    id: string,
    action: LifecycleAction,
  ): Promise<Certification> {
    const certification = await this.getPlatformRowOrThrow(id);
    const transitions: Record<
      LifecycleAction,
      { from: CertificationStatus[]; to: CertificationStatus }
    > = {
      activate: { from: ['draft', 'inactive'], to: 'active' },
      deactivate: { from: ['active'], to: 'inactive' },
      archive: { from: ['draft', 'active', 'inactive'], to: 'archived' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(certification.status)) {
      throw new BadRequestException(
        `Cannot ${action} a certification whose current status is "${certification.status}".`,
      );
    }

    const [updated, notices] = await this.admin.$transaction(async (tx) => {
      // Only from the state read above: two requests at once are one change, reported once.
      const { count } = await tx.certification.updateMany({
        where: { id, status: certification.status },
        data: { status: transition.to },
      });
      if (count !== 1) throw new ConflictException('The status has changed. Reload and try again.');
      const updated = await tx.certification.findUniqueOrThrow({ where: { id } });
      const notices =
        certification.status === 'active' &&
        transition.to !== 'active' &&
        (await this.notifier?.catalogueClosed(tx, { certificationId: id }));
      return [updated, notices || []] as const;
    }, NOTICE_TRANSACTION);
    await this.notifier?.deliver(notices);
    await this.audit.record({
      actorUserId,
      action: `certification.${action}`,
      targetType: 'certification',
      targetId: id,
      metadata: { previousStatus: certification.status, newStatus: transition.to },
    });
    return updated;
  }

  private async getPlatformRowOrThrow(id: string): Promise<Certification> {
    const certification = await this.admin.certification.findFirst({
      where: { id, ownerType: 'platform' },
    });
    if (!certification) throw new NotFoundException('Certification not found.');
    return certification;
  }

  private async assertCategoryExists(categoryId: string): Promise<void> {
    const category = await this.admin.category.findFirst({
      where: { id: categoryId, deletedAt: null },
    });
    if (!category)
      throw new BadRequestException('categoryId does not reference an existing category.');
  }

  private async assertCodeAvailable(code: string, excludeId?: string): Promise<void> {
    const existing = await this.admin.certification.findFirst({
      where: { code, ownerType: 'platform' },
    });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Certification code "${code}" is already in use.`);
    }
  }
}
