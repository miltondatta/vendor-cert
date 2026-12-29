import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CorporateAccount, CorporateAccountStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateCorporateProfileDto } from './dto/update-corporate-profile.dto';
import type { UpdateCorporateSettingsDto } from './dto/update-corporate-settings.dto';

type CorporateLifecycleAction = 'activate' | 'suspend' | 'reactivate' | 'terminate';

/**
 * Brief §4. `corporate_accounts` carries no tenant-scoping column of its
 * own (same shape as `academies`) — reads/writes go through
 * `AdminPrismaService` for platform-admin lifecycle actions and `TenantPrismaService` for the tenant's own already-
 * membership-verified profile read/write (the same split
 * `ProfileService`/`AcademiesAdminService` already establish). Settings
 * (`corporate_settings`) IS RLS-protected, so it goes through
 * `TenantContextService` instead, mirroring `SettingsService`.
 */
@Injectable()
export class CorporateWorkspaceService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(query: PaginationQueryDto & { status?: CorporateAccountStatus; q?: string }) {
    const where: Prisma.CorporateAccountWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.q) where.legalName = { contains: query.q, mode: 'insensitive' };

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.corporateAccount.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.admin.corporateAccount.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  async getByIdAdmin(corporateId: string) {
    const corporate = await this.admin.corporateAccount.findUnique({
      where: { id: corporateId },
      include: {
        applications: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, reference: true, status: true, submittedAt: true, decidedAt: true },
        },
      },
    });
    if (!corporate) throw new NotFoundException('Corporate workspace not found.');
    return corporate;
  }

  async history(corporateId: string) {
    await this.getOrThrowAdmin(corporateId);
    return this.admin.auditLog.findMany({
      where: {
        corporateId,
        OR: [{ action: { startsWith: 'corporate.' } }, { action: { startsWith: 'application.' } }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** activate, suspend, reactivate and terminate, each a validated transition. A Corporate is first opened by its approved application: modules/organization-applications. */
  async setStatus(
    actorUserId: string,
    corporateId: string,
    action: CorporateLifecycleAction,
    reason?: string,
  ): Promise<CorporateAccount> {
    const corporate = await this.getOrThrowAdmin(corporateId);

    const transitions: Record<
      CorporateLifecycleAction,
      { from: CorporateAccountStatus[]; to: CorporateAccountStatus }
    > = {
      activate: { from: ['inactive', 'suspended'], to: 'active' },
      suspend: { from: ['active'], to: 'suspended' },
      reactivate: { from: ['suspended'], to: 'active' },
      terminate: { from: ['active', 'suspended', 'inactive'], to: 'terminated' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(corporate.status)) {
      throw new BadRequestException(
        `Cannot ${action} a corporate workspace whose current status is "${corporate.status}".`,
      );
    }

    const updated = await this.admin.corporateAccount.update({
      where: { id: corporateId },
      data: { status: transition.to },
    });

    await this.audit.record({
      actorUserId,
      action: `corporate.${action}`,
      targetType: 'corporate_account',
      targetId: corporateId,
      corporateId,
      metadata: { previousStatus: corporate.status, newStatus: transition.to, reason },
    });

    return updated;
  }

  /** Tenant's own read/write — `TenantGuard` already verified membership and `PermissionGuard` already checked `corp.org.settings`. */
  async getProfile(corporateId: string): Promise<CorporateAccount> {
    const corporate = await this.tenantPrisma.corporateAccount.findUnique({
      where: { id: corporateId },
    });
    if (!corporate) throw new NotFoundException('Corporate workspace not found.');
    return corporate;
  }

  async updateProfile(
    actorUserId: string,
    corporateId: string,
    dto: UpdateCorporateProfileDto,
  ): Promise<CorporateAccount> {
    await this.getProfile(corporateId);
    const updated = await this.tenantPrisma.corporateAccount.update({
      where: { id: corporateId },
      data: { ...dto },
    });

    await this.audit.record({
      actorUserId,
      action: 'corporate.profile.update',
      targetType: 'corporate_account',
      targetId: corporateId,
      corporateId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  async getSettings(actorUserId: string, corporateId: string) {
    return this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        const existing = await tx.corporateSettings.findUnique({ where: { corporateId } });
        if (existing) return existing;
        return tx.corporateSettings.create({ data: { corporateId } });
      },
    );
  }

  async updateSettings(actorUserId: string, corporateId: string, dto: UpdateCorporateSettingsDto) {
    const updated = await this.tenantContext.withTenantContext(
      { userId: actorUserId, corporateId },
      async (tx) => {
        await tx.corporateSettings.upsert({
          where: { corporateId },
          create: { corporateId },
          update: {},
        });
        return tx.corporateSettings.update({
          where: { corporateId },
          data: { ...dto, preferences: dto.preferences as Prisma.InputJsonValue | undefined },
        });
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'corporate.settings.update',
      targetType: 'corporate_account',
      targetId: corporateId,
      corporateId,
      metadata: { fields: Object.keys(dto) },
    });

    return updated;
  }

  private async getOrThrowAdmin(corporateId: string): Promise<CorporateAccount> {
    const corporate = await this.admin.corporateAccount.findUnique({ where: { id: corporateId } });
    if (!corporate) throw new NotFoundException('Corporate workspace not found.');
    return corporate;
  }
}
