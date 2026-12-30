import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { CertificationAuthority } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { AuditService } from '../audit/audit.service';
import {
  NOTICE_TRANSACTION,
  TemplateNotifier,
} from '../certification-templates/template-notifier.service';
import type { AuthorityQueryDto } from './dto/authority-query.dto';
import type { CreateAuthorityDto } from './dto/create-authority.dto';
import type { UpdateAuthorityDto } from './dto/update-authority.dto';

type AuthorityAction = 'activate' | 'deactivate';

/**
 * Milestone 06 §5. `certification_authorities` is global, platform-only
 * reference data — no RLS, no `academyId` column at all (the same "no
 * tenant-scoping column" shape as `academies` itself). Writes go through
 * `AdminPrismaService`, gated upstream by `PermissionGuard`'s
 * `authority.manage` (platform scope) check; the read methods below are
 * reused for both the admin-gated detail view and the public catalog
 * browse controller, via the plain `TenantPrismaService` connection
 * (read-only `app_user` grant — no tenant context needed since there is no
 * tenant column to scope by).
 */
@Injectable()
export class CertificationAuthoritiesService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    /** Not in the worker process, which changes no status. */
    @Optional() private readonly notifier?: TemplateNotifier,
  ) {}

  async list(query: AuthorityQueryDto) {
    const where: Record<string, unknown> = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { shortName: { contains: query.q, mode: 'insensitive' } },
        { code: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.tenantPrisma.certificationAuthority.findMany({
        where,
        skip,
        take,
        orderBy: { name: 'asc' },
      }),
      this.tenantPrisma.certificationAuthority.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getById(id: string): Promise<CertificationAuthority> {
    const authority = await this.tenantPrisma.certificationAuthority.findFirst({
      where: { id, deletedAt: null },
    });
    if (!authority) throw new NotFoundException('Certification authority not found.');
    return authority;
  }

  /** Brief §5: "Retrieve certifications associated with an authority" — platform-owned rows only (an academy-owned certification never has an authorityId — see the `certifications_ownership_chk` constraint). */
  async certificationsFor(id: string) {
    await this.getById(id);
    return this.tenantPrisma.certification.findMany({
      where: { authorityId: id, ownerType: 'platform' },
      orderBy: { name: 'asc' },
    });
  }

  async create(actorUserId: string, dto: CreateAuthorityDto): Promise<CertificationAuthority> {
    await this.assertCodeAvailable(dto.code);
    const authority = await this.admin.certificationAuthority.create({ data: { ...dto } });
    await this.audit.record({
      actorUserId,
      action: 'certification_authority.create',
      targetType: 'certification_authority',
      targetId: authority.id,
      metadata: { code: authority.code },
    });
    return authority;
  }

  async update(
    actorUserId: string,
    id: string,
    dto: UpdateAuthorityDto,
  ): Promise<CertificationAuthority> {
    await this.getById(id);
    if (dto.code) await this.assertCodeAvailable(dto.code, id);
    const authority = await this.admin.certificationAuthority.update({
      where: { id },
      data: { ...dto },
    });
    await this.audit.record({
      actorUserId,
      action: 'certification_authority.update',
      targetType: 'certification_authority',
      targetId: id,
      metadata: { fields: Object.keys(dto) },
    });
    return authority;
  }

  async setStatus(
    actorUserId: string,
    id: string,
    action: AuthorityAction,
  ): Promise<CertificationAuthority> {
    const authority = await this.getById(id);
    const target = action === 'activate' ? 'active' : 'inactive';
    if (authority.status === target) {
      throw new BadRequestException(`This authority is already ${target}.`);
    }
    const [updated, notices] = await this.admin.$transaction(async (tx) => {
      // Only from the state read above: two requests at once are one change, reported once.
      const { count } = await tx.certificationAuthority.updateMany({
        where: { id, status: authority.status },
        data: { status: target },
      });
      if (count !== 1) throw new ConflictException('The status has changed. Reload and try again.');
      const updated = await tx.certificationAuthority.findUniqueOrThrow({ where: { id } });
      const notices =
        target === 'inactive' && (await this.notifier?.catalogueClosed(tx, { authorityId: id }));
      return [updated, notices || []] as const;
    }, NOTICE_TRANSACTION);
    await this.notifier?.deliver(notices);
    await this.audit.record({
      actorUserId,
      action: `certification_authority.${action}`,
      targetType: 'certification_authority',
      targetId: id,
      metadata: { previousStatus: authority.status, newStatus: target },
    });
    return updated;
  }

  private async assertCodeAvailable(code: string, excludeId?: string): Promise<void> {
    const existing = await this.admin.certificationAuthority.findUnique({ where: { code } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException(`Certification authority code "${code}" is already in use.`);
    }
  }
}
