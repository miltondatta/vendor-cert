import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CorporateAccount, CorporateAccountStatus, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { IdentitySyncService } from '../identity/identity-sync.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import type { RegisterCorporateDto } from './dto/register-corporate.dto';
import type { SelfRegisterCorporateDto } from './dto/self-register-corporate.dto';
import type { UpdateCorporateProfileDto } from './dto/update-corporate-profile.dto';
import type { UpdateCorporateSettingsDto } from './dto/update-corporate-settings.dto';

const CORPORATE_OWNER_ROLE_NAME = 'Owner';
type CorporateLifecycleAction = 'approve' | 'activate' | 'suspend' | 'reactivate' | 'terminate';

/**
 * Brief §4. `corporate_accounts` carries no tenant-scoping column of its
 * own (same shape as `academies`) — reads/writes go through
 * `AdminPrismaService` for platform-admin actions (register/approve/
 * lifecycle) and `TenantPrismaService` for the tenant's own already-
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
    private readonly roleAssignment: RoleAssignmentService,
    private readonly sync: IdentitySyncService,
  ) {}

  /**
   * Brief §4 "Corporate registration or administrative creation." Mirrors
   * `AcademiesAdminService.register`'s own "bootstrap the first Owner
   * immediately on approval, not registration" shape — see `setStatus`'s
   * `approve` branch below for why, the exact lockout gap M05 found and
   * fixed for Academy, applied here proactively rather than discovered
   * again.
   */
  async register(actorUserId: string, dto: RegisterCorporateDto): Promise<CorporateAccount> {
    const corporate = await this.admin.corporateAccount.create({
      data: {
        code: dto.code,
        legalName: dto.legalName,
        displayName: dto.displayName,
        contactEmail: dto.contactEmail,
        contactPhone: dto.contactPhone,
        addressLine: dto.addressLine,
        city: dto.city,
        region: dto.region,
        country: dto.country,
        postalCode: dto.postalCode,
        industryId: dto.industryId,
        organizationSize: dto.organizationSize,
        primaryAdminUserId: dto.primaryAdminUserId,
        status: 'pending_approval',
      },
    });

    await this.audit.record({
      actorUserId,
      action: 'corporate.register',
      targetType: 'corporate_account',
      targetId: corporate.id,
      corporateId: corporate.id,
      metadata: { code: dto.code },
    });

    return corporate;
  }

  /**
   * Brief §1.2/§6 self-service counterpart to `register()` — reached by
   * any authenticated user (no `corporate.manage` permission required).
   * Delegates to the exact same `register()` logic and the exact same
   * approval lifecycle (`setStatus('approve', ...)` already bootstraps the
   * named `primaryAdminUserId` as Corporate Owner) — a candidate who
   * applies this way becomes Corporate Owner only once a real Platform
   * Admin approves it, identically to the admin-initiated path.
   * `primaryAdminUserId` is always the caller's own id, never taken from
   * the request body, so this can never name a different administrator.
   */
  async applySelfService(
    applicantUserId: string,
    dto: SelfRegisterCorporateDto,
  ): Promise<CorporateAccount> {
    return this.register(applicantUserId, { ...dto, primaryAdminUserId: applicantUserId });
  }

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

  async getByIdAdmin(corporateId: string): Promise<CorporateAccount> {
    return this.getOrThrowAdmin(corporateId);
  }

  async history(corporateId: string) {
    await this.getOrThrowAdmin(corporateId);
    return this.admin.auditLog.findMany({
      where: { corporateId, action: { startsWith: 'corporate.' } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Brief §4's suggested lifecycle — approve/activate/suspend/reactivate/terminate, each a validated transition. */
  async setStatus(
    actorUserId: string,
    corporateId: string,
    action: CorporateLifecycleAction,
    reason?: string,
  ): Promise<CorporateAccount> {
    const corporate = await this.getOrThrowAdmin(corporateId);

    if (action === 'approve') {
      await this.roleAssignment.assertSuperAdmin(actorUserId);
      if (corporate.primaryAdminUserId === actorUserId) {
        throw new ForbiddenException('You cannot approve an organization you would own.');
      }
    }

    const transitions: Record<
      CorporateLifecycleAction,
      { from: CorporateAccountStatus[]; to: CorporateAccountStatus }
    > = {
      approve: { from: ['pending_approval'], to: 'active' },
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

    const updated = await this.admin.$transaction(async (tx) => {
      const result = await tx.corporateAccount.update({
        where: { id: corporateId },
        data: { status: transition.to },
      });
      if (action === 'approve' && corporate.primaryAdminUserId) {
        await this.bootstrapOwner(tx, corporateId, corporate.primaryAdminUserId);
      }
      return result;
    });

    if (action === 'approve' && corporate.primaryAdminUserId) {
      await this.sync.push({
        userId: corporate.primaryAdminUserId,
        roles: [{ corporateId, roleName: CORPORATE_OWNER_ROLE_NAME }],
      });
    }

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

  /**
   * Same lockout-prevention rationale as `AcademiesAdminService.bootstrapOwner`
   * — without this, an approved Corporate workspace with no existing member
   * would be permanently unreachable (every write needs `corp.admins`/
   * `team.manage`-equivalent, which itself needs an existing membership).
   * Silently no-ops if the seed hasn't run yet.
   */
  private async bootstrapOwner(
    tx: Prisma.TransactionClient,
    corporateId: string,
    primaryAdminUserId: string,
  ): Promise<void> {
    const ownerRole = await tx.role.findFirst({
      where: { scope: 'corporate', name: CORPORATE_OWNER_ROLE_NAME, corporateId: null },
    });
    if (!ownerRole) return;

    await tx.corporateEmployee.upsert({
      where: { corporateId_userId: { userId: primaryAdminUserId, corporateId } },
      create: {
        userId: primaryAdminUserId,
        corporateId,
        status: 'active',
        invitationStatus: 'not_applicable',
        joinedAt: new Date(),
      },
      update: { status: 'active', invitationStatus: 'not_applicable', deletedAt: null },
    });

    const alreadyOwner = await tx.userRole.count({
      where: { userId: primaryAdminUserId, corporateId, roleId: ownerRole.id, status: 'active' },
    });
    if (alreadyOwner === 0) {
      await tx.userRole.create({
        data: { userId: primaryAdminUserId, roleId: ownerRole.id, corporateId, status: 'active' },
      });
    }
  }

  private async getOrThrowAdmin(corporateId: string): Promise<CorporateAccount> {
    const corporate = await this.admin.corporateAccount.findUnique({ where: { id: corporateId } });
    if (!corporate) throw new NotFoundException('Corporate workspace not found.');
    return corporate;
  }
}
