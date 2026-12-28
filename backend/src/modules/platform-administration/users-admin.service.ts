import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { type Prisma, RoleScope, type User } from '@prisma/client';
import { PermissionResolutionService } from '../../auth/permission-resolution.service';
import {
  paginate,
  paginationArgs,
  type PaginationQueryDto,
} from '../../common/pagination/pagination-query.dto';
import { keycloakTarget } from '../../common/security/keycloak-target';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { type AccountAction, AccountLifecycleService } from '../identity/account-lifecycle.service';
import { ACCEPTED } from '../identity/active-members';
import { KeycloakProvisioningService } from '../identity/keycloak-provisioning.service';
import type { ListUsersQueryDto } from './dto/list-users-query.dto';

const PERSON = {
  select: { id: true, email: true, firstName: true, lastName: true, displayName: true },
} satisfies Prisma.UserDefaultArgs;

/** Memberships that still mean something: neither ended nor deleted. */
const ACADEMY_MEMBER = {
  deletedAt: null,
  memberKind: 'staff',
  status: { not: 'removed' },
} satisfies Prisma.AcademyMemberWhereInput;
const CORPORATE_MEMBER = {
  deletedAt: null,
  status: { not: 'terminated' },
} satisfies Prisma.CorporateEmployeeWhereInput;

/**
 * Brief §6 (Global User Management): the read side of the central user
 * directory. Reads go through `AdminPrismaService` — looking at any user,
 * regardless of tenant membership, is an inherently cross-tenant platform
 * operation, gated by `@RequirePermission` on the controller, not by RLS
 * (the `users` table has none — Milestone 03 §1.10). Every change goes
 * through the identity module's services instead.
 */
@Injectable()
export class UsersAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly lifecycle: AccountLifecycleService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly resolution: PermissionResolutionService,
  ) {}

  async list(query: ListUsersQueryDto) {
    const where = directoryFilter(query);
    const { skip, take } = paginationArgs(query);
    const [rows, total] = await Promise.all([
      this.admin.user.findMany({
        where,
        skip,
        take,
        orderBy: directoryOrder(query),
        select: {
          ...PERSON.select,
          status: true,
          registrationType: true,
          lastLoginAt: true,
          lastActivityAt: true,
          createdAt: true,
          deletedAt: true,
          userRoles: {
            where: { status: 'active', deletedAt: null, role: { scope: RoleScope.platform } },
            select: { role: { select: { name: true } } },
          },
          academyMembers: {
            where: ACADEMY_MEMBER,
            select: { status: true, academy: { select: { id: true, name: true } } },
          },
          corporateEmployees: {
            where: CORPORATE_MEMBER,
            select: { status: true, corporate: { select: { id: true, legalName: true } } },
          },
        },
      }),
      this.admin.user.count({ where }),
    ]);
    const data = rows.map(({ userRoles, academyMembers, corporateEmployees, ...user }) => ({
      ...user,
      platformRoles: userRoles.map(({ role }) => role.name),
      organizations: [
        ...academyMembers.map(({ status, academy }) => ({
          type: 'academy' as const,
          id: academy.id,
          name: academy.name,
          status,
        })),
        ...corporateEmployees.map(({ status, corporate }) => ({
          type: 'corporate' as const,
          id: corporate.id,
          name: corporate.legalName,
          status,
        })),
      ],
    }));
    return paginate(data, total, query);
  }

  /** `actions` is what the caller may do to this account right now, for the UI. */
  async getById(actorUserId: string, userId: string) {
    const user = await this.admin.user.findUnique({
      where: { id: userId },
      include: {
        candidateProfile: { select: { phone: true } },
        provisioningJob: { select: { id: true } },
        statusChanger: PERSON,
        deleter: PERSON,
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return {
      id: user.id,
      authProviderId: user.authProviderId,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      firstName: user.firstName,
      lastName: user.lastName,
      displayName: user.displayName,
      profileImageUrl: user.profileImageUrl,
      phone: user.phone ?? user.candidateProfile?.phone ?? null,
      registrationType: user.registrationType,
      status: user.status,
      statusReason: user.statusReason,
      statusChangedAt: user.statusChangedAt,
      statusChangedBy: user.statusChanger,
      deletedAt: user.deletedAt,
      deletedBy: user.deleter,
      lastLoginAt: user.lastLoginAt,
      lastActivityAt: user.lastActivityAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      actions: await this.actionsFor(actorUserId, user),
      identityProviderConnected: this.keycloak.enabled,
      /** Created by an administrator: its setup is at `users/:userId/provisioning`. */
      provisioned: user.provisioningJob !== null,
    };
  }

  async memberships(userId: string) {
    await this.require(userId);
    const [academyMembers, corporateEmployees] = await Promise.all([
      this.admin.academyMember.findMany({
        where: { userId },
        include: { academy: { select: { id: true, name: true, status: true } }, invitedBy: PERSON },
        orderBy: { createdAt: 'desc' },
      }),
      this.admin.corporateEmployee.findMany({
        where: { userId },
        include: {
          corporate: { select: { id: true, legalName: true, status: true } },
          invitedBy: PERSON,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { academyMembers, corporateEmployees };
  }

  /**
   * Recorded roles, whether each one gives access today, and whether
   * Keycloak holds it too. `null` means Keycloak could not be asked.
   */
  async roles(userId: string) {
    const user = await this.require(userId);
    const rows = await this.admin.userRole.findMany({
      where: { userId, status: 'active', deletedAt: null },
      include: {
        role: true,
        academy: { select: { name: true } },
        corporate: { select: { legalName: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const active = { status: 'active' as const, deletedAt: null, invitationStatus: ACCEPTED };
    const [academies, corporates] = await Promise.all([
      this.admin.academyMember.findMany({ where: { userId, memberKind: 'staff', ...active } }),
      this.admin.corporateEmployee.findMany({ where: { userId, ...active } }),
    ]);
    const memberOf = new Set([
      ...academies.map((row) => row.academyId),
      ...corporates.map((row) => row.corporateId),
    ]);
    const usable = user.status === 'active' && !user.deletedAt;

    return Promise.all(
      rows.map(async ({ id, roleId, role, academyId, corporateId, academy, corporate }) => {
        const organizationId = academyId ?? corporateId;
        return {
          id,
          roleId,
          roleName: role.name,
          scope: role.scope,
          academyId,
          corporateId,
          organizationName: academy?.name ?? corporate?.legalName ?? null,
          givesAccess: usable && (!organizationId || memberOf.has(organizationId)),
          inKeycloak: await this.heldInKeycloak(user, role.name, role.scope, {
            academyId: academyId ?? undefined,
            corporateId: corporateId ?? undefined,
          }),
          permissions: [...this.resolution.permissionsOf(role.scope, [role.name])].sort(),
        };
      }),
    );
  }

  async activity(userId: string, query: PaginationQueryDto) {
    await this.require(userId);
    const where: Prisma.AuditLogWhereInput = {
      OR: [{ actorUserId: userId }, { targetType: 'user', targetId: userId }],
    };
    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { actor: PERSON },
      }),
      this.admin.auditLog.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  /** With Keycloak as the source, authority itself is read there; the page still opens when it is down. */
  private async actionsFor(actorUserId: string, user: User): Promise<AccountAction[]> {
    try {
      return await this.lifecycle.allowedActions(actorUserId, user);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) return [];
      throw error;
    }
  }

  private async heldInKeycloak(
    user: User,
    roleName: string,
    scope: RoleScope,
    tenant: { academyId?: string; corporateId?: string },
  ): Promise<boolean | null> {
    if (scope === RoleScope.candidate || !this.keycloak.enabled || !user.authProviderId) {
      return null;
    }
    const target = keycloakTarget(tenant, roleName);
    if (!target) return false;
    try {
      return await this.keycloak.holds(user.authProviderId, target);
    } catch {
      return null;
    }
  }

  private async require(userId: string): Promise<User> {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }
}

function directoryFilter(query: ListUsersQueryDto): Prisma.UserWhereInput {
  const and: Prisma.UserWhereInput[] = [];
  // Every word must match somewhere, so "Ada Lovelace" finds first + last name.
  for (const word of (query.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6)) {
    const contains = { contains: word, mode: 'insensitive' as const };
    and.push({
      OR: [
        { email: contains },
        { firstName: contains },
        { lastName: contains },
        { displayName: contains },
        { id: word },
      ],
    });
  }
  and.push({ deletedAt: query.status === 'deleted' ? { not: null } : null });
  if (query.status && query.status !== 'deleted') and.push({ status: query.status });
  if (query.registrationType) and.push({ registrationType: query.registrationType });
  if (query.registeredFrom) and.push({ createdAt: { gte: new Date(query.registeredFrom) } });
  if (query.registeredTo) and.push({ createdAt: { lte: new Date(query.registeredTo) } });
  if (query.academyId) {
    and.push({ academyMembers: { some: { ...ACADEMY_MEMBER, academyId: query.academyId } } });
  }
  if (query.corporateId) {
    and.push({
      corporateEmployees: { some: { ...CORPORATE_MEMBER, corporateId: query.corporateId } },
    });
  }
  if (query.membership === 'academy') and.push({ academyMembers: { some: ACADEMY_MEMBER } });
  if (query.membership === 'corporate') {
    and.push({ corporateEmployees: { some: CORPORATE_MEMBER } });
  }
  if (query.membership === 'none') {
    and.push({
      academyMembers: { none: ACADEMY_MEMBER },
      corporateEmployees: { none: CORPORATE_MEMBER },
    });
  }
  if (query.platformRole) {
    and.push({
      userRoles: {
        some: {
          status: 'active',
          deletedAt: null,
          role: { scope: RoleScope.platform, name: query.platformRole },
        },
      },
    });
  }
  return { AND: and };
}

/** Ends with the id, so equal values never swap places between pages. */
function directoryOrder(query: ListUsersQueryDto): Prisma.UserOrderByWithRelationInput[] {
  const sort = query.order ?? (query.sort === 'name' ? 'asc' : 'desc');
  const nullable = { sort, nulls: 'last' as const };
  switch (query.sort) {
    case 'name':
      return [{ firstName: nullable }, { lastName: nullable }, { email: sort }, { id: 'asc' }];
    case 'lastActivityAt':
      return [{ lastActivityAt: nullable }, { id: 'asc' }];
    case 'lastLoginAt':
      return [{ lastLoginAt: nullable }, { id: 'asc' }];
    default:
      return [{ createdAt: sort }, { id: 'asc' }];
  }
}
