import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, type Role, RoleScope } from '@prisma/client';
import {
  paginate,
  paginationArgs,
  type PaginationQueryDto,
} from '../../common/pagination/pagination-query.dto';
import { PERMISSIONS } from '../../common/security/permissions.catalogue';
import {
  canGrant,
  canManage,
  PROTECTED_PLATFORM_ROLES,
  ROLE_GRANTS,
  SUPER_ADMIN,
} from '../../common/security/role-policy';
import {
  CANDIDATE_ROLE,
  PLATFORM_ROLES,
  type SystemRoleDefinition,
} from '../../common/security/roles.catalogue';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AssignmentAuthorityService } from '../identity/assignment-authority.service';
import { KeycloakProvisioningService } from '../identity/keycloak-provisioning.service';
import type { RoleHistoryQueryDto } from './dto/role-history-query.dto';

const PERSON = {
  select: { id: true, email: true, firstName: true, lastName: true, displayName: true },
} satisfies Prisma.UserDefaultArgs;

const CATALOGUE: readonly SystemRoleDefinition[] = [...PLATFORM_ROLES, CANDIDATE_ROLE];
const EVENT_ACTIONS = {
  assigned: ['role.assign'],
  revoked: ['role.revoke'],
  refused: ['role.assign.refused', 'role.revoke.refused'],
} as const;

interface HistoryRow {
  id: string;
  action: string;
  actor_user_id: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

/**
 * The read side of Role & Permission Management. What a role is and allows
 * comes from the catalogue in code, the same one that decides access; who
 * holds it comes from `user_roles`, checked against Keycloak person by
 * person. Nothing here changes a role: assignments go through
 * RoleAssignmentService, and definitions change only in code.
 */
@Injectable()
export class PlatformRolesAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly authority: AssignmentAuthorityService,
    private readonly keycloak: KeycloakProvisioningService,
  ) {}

  async list(actorUserId: string) {
    const [rows, actorRoles, known] = await Promise.all([
      this.rows(),
      this.rolesOf(actorUserId),
      this.realmRoles(actorUserId),
    ]);
    return Promise.all(
      CATALOGUE.flatMap((role) => {
        const row = rows.get(role.name);
        return row ? [this.summary(role, row, actorRoles, known)] : [];
      }),
    );
  }

  async detail(actorUserId: string, roleId: string) {
    const { role, row } = await this.require(roleId);
    const [actorRoles, known] = await Promise.all([
      this.rolesOf(actorUserId),
      this.realmRoles(actorUserId),
    ]);
    const held = new Set(role.permissions);
    return {
      ...(await this.summary(role, row, actorRoles, known)),
      permissions: PERMISSIONS.filter(({ id }) => held.has(id)).map(
        ({ id, label, category, description }) => ({ id, label, category, description }),
      ),
      grantedBy: Object.entries(ROLE_GRANTS.platform)
        .filter(([, grants]) => grants.includes(role.name))
        .map(([name]) => name),
      restrictions: restrictionsOf(role.name),
    };
  }

  /** Accounts that still exist, whatever their status: a suspended holder gets the role back when reactivated. */
  async holders(roleId: string, query: PaginationQueryDto) {
    const { role, row } = await this.require(roleId);
    const where = holding(row.id);
    const { skip, take } = paginationArgs(query);
    const [users, total] = await Promise.all([
      this.admin.user.findMany({
        where,
        skip,
        take,
        orderBy: [{ firstName: { sort: 'asc', nulls: 'last' } }, { email: 'asc' }],
        select: {
          ...PERSON.select,
          status: true,
          authProviderId: true,
          userRoles: { where: { roleId: row.id }, select: { id: true, createdAt: true } },
        },
      }),
      this.admin.user.count({ where }),
    ]);
    const data = await Promise.all(
      users.map(async ({ authProviderId, userRoles, ...user }) => ({
        ...user,
        assignedAt: userRoles[0]?.createdAt ?? null,
        inKeycloak: await this.heldInKeycloak(authProviderId, role),
      })),
    );
    return paginate(data, total, query);
  }

  /** Roles down, permissions across, in catalogue order. Read-only by design. */
  matrix() {
    const listed = PERMISSIONS.filter(
      ({ scope }) => scope === RoleScope.platform || scope === RoleScope.candidate,
    );
    return {
      categories: [...new Set(listed.map(({ category }) => category))].map((name) => ({
        name,
        permissions: listed
          .filter(({ category }) => category === name)
          .map(({ id, label, description }) => ({ id, label, description })),
      })),
      roles: CATALOGUE.map((role) => ({
        name: role.name,
        protected: PROTECTED_PLATFORM_ROLES.has(role.name),
        permissions: [...role.permissions],
      })),
    };
  }

  /** What the caller can do to one person's platform roles. Only for the UI: the change itself is checked again. */
  async assignmentOptions(actorUserId: string, userId: string) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    const [rows, held, actorRoles] = await Promise.all([
      this.rows(),
      this.admin.userRole.findMany({
        where: {
          userId,
          status: 'active',
          deletedAt: null,
          role: { scope: RoleScope.platform, type: 'system' },
        },
        include: { role: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.rolesOf(actorUserId),
    ]);
    const heldNames = new Set(held.map(({ role }) => role.name));
    const manages = canManage(RoleScope.platform, actorRoles, heldNames);
    const reason =
      actorUserId === userId
        ? 'You cannot change your own roles.'
        : user.deletedAt
          ? 'This account is deleted.'
          : !manages
            ? 'Your role does not allow you to manage this person.'
            : null;
    const blocked = ['suspended', 'inactive'].includes(user.status);
    return {
      reason,
      assignmentReason: blocked ? 'Reactivate this account before giving it a role.' : null,
      current: await Promise.all(
        held.map(async ({ id, roleId, role, createdAt }) => ({
          id,
          roleId,
          roleName: role.name,
          protected: PROTECTED_PLATFORM_ROLES.has(role.name),
          assignedAt: createdAt,
          canRevoke: !reason && canGrant(RoleScope.platform, actorRoles, role.name),
          inKeycloak: await this.heldInKeycloak(
            user.authProviderId,
            CATALOGUE.find(({ name }) => name === role.name),
          ),
        })),
      ),
      assignable:
        reason || blocked
          ? []
          : PLATFORM_ROLES.filter(
              ({ name }) =>
                !heldNames.has(name) &&
                rows.has(name) &&
                canGrant(RoleScope.platform, actorRoles, name) &&
                (name !== SUPER_ADMIN || (user.status === 'active' && user.authProviderId)),
            ).map(({ name, description }) => ({
              roleId: rows.get(name)!.id,
              name,
              description,
              protected: PROTECTED_PLATFORM_ROLES.has(name),
            })),
    };
  }

  /**
   * Read from `audit_logs`, where every change is written in the same
   * transaction as the change. A record of what happened, never a source
   * of who holds a role.
   */
  async history(query: RoleHistoryQueryDto) {
    const actions = query.event ? EVENT_ACTIONS[query.event] : Object.values(EVENT_ACTIONS).flat();
    const matching = Prisma.sql`
      FROM audit_logs a
      WHERE a.action IN (${Prisma.join([...actions])})
        AND a.target_type = 'user'
        AND a.metadata->>'scope' = 'platform'
        ${query.role ? Prisma.sql`AND a.metadata->>'roleName' = ${query.role}` : Prisma.empty}
        ${query.userId ? Prisma.sql`AND a.target_id = ${query.userId}` : Prisma.empty}`;
    const known = Prisma.sql`AND EXISTS (SELECT 1 FROM users u WHERE u.id = a.target_id)`;
    const filter = query.includeMissing ? Prisma.empty : known;
    const { skip, take } = paginationArgs(query);
    const [rows, [count]] = await Promise.all([
      this.admin.$queryRaw<HistoryRow[]>`
        SELECT a.id, a.action, a.actor_user_id, a.target_id, a.metadata, a.created_at
        ${matching} ${filter}
        ORDER BY a.created_at DESC, a.id DESC LIMIT ${take} OFFSET ${skip}`,
      this.admin.$queryRaw<{ total: number; known: number }[]>`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = a.target_id))::int AS known
        ${matching}`,
    ]);
    const ids = rows.flatMap((row) => [row.actor_user_id, row.target_id]);
    const people = new Map(
      (
        await this.admin.user.findMany({
          where: { id: { in: [...new Set(ids.filter((id): id is string => id !== null))] } },
          ...PERSON,
        })
      ).map((person) => [person.id, person]),
    );
    const { total, known: existing } = count ?? { total: 0, known: 0 };
    const data = rows.map((row) => ({
      id: row.id,
      event: row.action.endsWith('.refused')
        ? 'refused'
        : row.action === 'role.assign'
          ? 'assigned'
          : 'revoked',
      attempted: row.action.startsWith('role.assign') ? 'assign' : 'revoke',
      roleName: row.metadata?.roleName ?? null,
      reason: row.metadata?.reason ?? null,
      userId: row.target_id,
      user: people.get(row.target_id ?? '') ?? null,
      actor: people.get(row.actor_user_id ?? '') ?? null,
      createdAt: row.created_at,
    }));
    return {
      ...paginate(data, query.includeMissing ? total : existing, query),
      missingAccounts: total - existing,
    };
  }

  private async summary(
    role: SystemRoleDefinition,
    row: Role,
    actorRoles: ReadonlySet<string>,
    known: ReadonlySet<string> | null,
  ) {
    return {
      id: row.id,
      name: role.name,
      description: role.description ?? null,
      category: role.category ?? null,
      scope: role.scope,
      realmRole: role.keycloakName,
      /** Null when Keycloak could not be asked. */
      inKeycloak: known ? known.has(role.keycloakName) : null,
      permissionCount: role.permissions.length,
      assignedUsers: await this.admin.user.count({ where: holding(row.id) }),
      system: true,
      protected: PROTECTED_PLATFORM_ROLES.has(role.name),
      canAssign: canGrant(role.scope, actorRoles, role.name),
      /** Super Admin cannot be given to an account nobody has signed in to yet. */
      canCreateWith: role.name !== SUPER_ADMIN && canGrant(role.scope, actorRoles, role.name),
    };
  }

  private async rows(): Promise<Map<string, Role>> {
    const rows = await this.admin.role.findMany({
      where: {
        scope: { in: [RoleScope.platform, RoleScope.candidate] },
        type: 'system',
        academyId: null,
        corporateId: null,
      },
    });
    return new Map(rows.map((row) => [row.name, row]));
  }

  private async require(roleId: string): Promise<{ role: SystemRoleDefinition; row: Role }> {
    for (const row of (await this.rows()).values()) {
      const role = CATALOGUE.find(({ name }) => name === row.name);
      if (row.id === roleId && role) return { role, row };
    }
    throw new NotFoundException('Role not found.');
  }

  /** With Keycloak as the source, authority itself is read there; the page still opens when it is down. */
  private async rolesOf(userId: string): Promise<ReadonlySet<string>> {
    try {
      return await this.admin.$transaction((tx) => this.authority.activeRoles(tx, userId));
    } catch (error) {
      if (error instanceof ServiceUnavailableException) return new Set();
      throw error;
    }
  }

  private async realmRoles(actorUserId: string): Promise<Set<string> | null> {
    if (!this.keycloak.enabled) return null;
    const actor = await this.admin.user.findUnique({ where: { id: actorUserId } });
    if (!actor?.authProviderId) return null;
    try {
      return await this.keycloak.realmRoleNames(actor.authProviderId);
    } catch {
      return null;
    }
  }

  /** Null when unknown. Candidate is a default role of the realm, held through a composite, so it is not checked. */
  private async heldInKeycloak(
    subject: string | null,
    role: SystemRoleDefinition | undefined,
  ): Promise<boolean | null> {
    if (!role || role.scope !== RoleScope.platform) return null;
    if (!this.keycloak.enabled || !subject) return null;
    try {
      return await this.keycloak.holds(subject, { realmRole: role.keycloakName });
    } catch {
      return null;
    }
  }
}

const holding = (roleId: string) =>
  ({
    deletedAt: null,
    userRoles: { some: { roleId, status: 'active', deletedAt: null } },
  }) satisfies Prisma.UserWhereInput;

function restrictionsOf(roleName: string): string[] {
  if (roleName === CANDIDATE_ROLE.name) {
    return ['Given automatically at sign-up. It cannot be assigned or revoked here.'];
  }
  const restrictions = ['Nobody can assign or revoke their own roles.'];
  if (roleName === SUPER_ADMIN) {
    restrictions.push(
      'At least one active Super Admin must always remain.',
      'Only an account that has already signed in can receive it.',
    );
  }
  if (PROTECTED_PLATFORM_ROLES.has(roleName)) {
    restrictions.push(
      'Protected: only a Super Admin can assign it, or change an account holding it.',
    );
  }
  return restrictions;
}
