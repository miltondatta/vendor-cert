import { Injectable, NotFoundException } from '@nestjs/common';
import { RoleScope } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import type { ListUsersQueryDto } from './dto/list-users-query.dto';
import type { UpdateUserDto } from './dto/update-user.dto';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';

/**
 * Brief §6 (Global User Management). All reads/writes go through
 * `AdminPrismaService` — listing/searching/updating any user, regardless
 * of their tenant memberships, is an inherently cross-tenant platform
 * operation, gated by `@RequirePermission` on the controller, not by RLS
 * (the `users` table has none — Milestone 03 §1.10). Status transitions
 * (activate/suspend/...) go through `UsersService.setStatus` directly from
 * `UsersAdminController` instead, since that is the one method this
 * service doesn't need to wrap.
 */
@Injectable()
export class UsersAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQueryDto) {
    const where: Record<string, unknown> = {};
    if (query.q) {
      where.OR = [
        { email: { contains: query.q, mode: 'insensitive' } },
        { firstName: { contains: query.q, mode: 'insensitive' } },
        { lastName: { contains: query.q, mode: 'insensitive' } },
        { displayName: { contains: query.q, mode: 'insensitive' } },
        { id: query.q },
      ];
    }
    if (query.status) where.status = query.status;
    if (query.registeredFrom || query.registeredTo) {
      where.createdAt = {
        ...(query.registeredFrom ? { gte: new Date(query.registeredFrom) } : {}),
        ...(query.registeredTo ? { lte: new Date(query.registeredTo) } : {}),
      };
    }
    // Each is its own `userRoles.some(...)` clause under `AND` (not one
    // shared object) so combining filters — unusual, but not invalid —
    // never has one silently overwrite another.
    const roleFilters: Record<string, unknown>[] = [];
    if (query.academyId) {
      roleFilters.push({ userRoles: { some: { academyId: query.academyId, status: 'active' } } });
    }
    if (query.corporateId) {
      roleFilters.push({
        userRoles: { some: { corporateId: query.corporateId, status: 'active' } },
      });
    }
    if (query.platformRole) {
      roleFilters.push({
        userRoles: {
          some: {
            academyId: null,
            corporateId: null,
            status: 'active',
            role: { scope: RoleScope.platform, name: query.platformRole },
          },
        },
      });
    }
    if (roleFilters.length > 0) {
      where.AND = roleFilters;
    }

    const { skip, take } = paginationArgs(query);
    const [data, total] = await Promise.all([
      this.admin.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          displayName: true,
          status: true,
          lastLoginAt: true,
          createdAt: true,
        },
      }),
      this.admin.user.count({ where }),
    ]);

    return paginate(data, total, query);
  }

  async getById(userId: string) {
    const user = await this.admin.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        displayName: true,
        profileImageUrl: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async update(actorUserId: string, userId: string, dto: UpdateUserDto) {
    const existing = await this.admin.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found.');

    const updated = await this.admin.user.update({ where: { id: userId }, data: dto });
    await this.audit.record({
      actorUserId,
      action: 'user.update',
      targetType: 'user',
      targetId: userId,
      metadata: { fields: Object.keys(dto) },
    });
    return updated;
  }

  async memberships(userId: string) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

    const [academyMembers, corporateEmployees] = await Promise.all([
      this.admin.academyMember.findMany({
        where: { userId },
        include: { academy: { select: { id: true, name: true, status: true } } },
      }),
      this.admin.corporateEmployee.findMany({
        where: { userId },
        include: { corporate: { select: { id: true, legalName: true, status: true } } },
      }),
    ]);
    return { academyMembers, corporateEmployees };
  }

  async roles(userId: string) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

    const rows = await this.admin.userRole.findMany({
      where: { userId, status: 'active' },
      include: { role: true },
    });
    return rows.map((r) => ({
      id: r.id,
      roleId: r.roleId,
      roleName: r.role.name,
      scope: r.role.scope,
      academyId: r.academyId,
      corporateId: r.corporateId,
    }));
  }

  async activity(userId: string, take = 20) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

    return this.admin.auditLog.findMany({
      where: { OR: [{ actorUserId: userId }, { targetType: 'user', targetId: userId }] },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 100),
    });
  }

  /**
   * Brief §6: "Revoke access or sessions using the configured identity
   * provider's supported mechanism." Revokes every tracked local
   * `UserSession` row. It does not additionally call Keycloak's Admin REST
   * API to force-expire the person's real IdP session/refresh token —
   * that requires Keycloak admin service-account credentials this
   * environment does not have (the same documented gap as
   * MILESTONE_03_REPORT.md §1.2/§5: the `vendor-cert` realm itself is not
   * provisioned here). Suspending the account (setStatus) is the real,
   * fully-enforced access cutoff: `AuthGuard` rejects every subsequent
   * request from a suspended user regardless of whether their existing
   * Keycloak token is still technically valid.
   */
  async revokeSessions(actorUserId: string, userId: string) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');

    const result = await this.admin.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.audit.record({
      actorUserId,
      action: 'user.sessions.revoke',
      targetType: 'user',
      targetId: userId,
      metadata: { revokedCount: result.count },
    });

    return { revokedCount: result.count };
  }
}
