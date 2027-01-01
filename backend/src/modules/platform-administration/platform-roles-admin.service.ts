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
import { CustomRolesService } from './custom-roles.service';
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

/** Milestone 02 — who may grant/revoke a custom platform role (role-policy.ts's registry-backed `canGrant`). */
const CUSTOM_ROLE_GRANTERS = [SUPER_ADMIN, 'Platform Admin'];

interface HistoryRow {
  id: string;
  action: string;
  actor_user_id: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

/**
 * The read side of Role & Permission Management, for system roles (meaning
 * fixed in `roles.catalogue.ts`) and custom roles alike (meaning stored in
 * `roles`/`role_permissions`, Milestone 02). Who holds a role comes from
 * `user_roles`, checked against Keycloak person by person for a system role
 * (a custom role is not provisioned in Keycloak this milestone — see
 * PLATFORM_ROLE_ADMINISTRATION.md). Definitions change only in code for a
 * system role; `CustomRolesService` is the only place a custom role's
 * definition changes.
 */
@Injectable()
export class PlatformRolesAdminService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly authority: AssignmentAuthorityService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly customRoles: CustomRolesService,
  ) {}

  async list(actorUserId: string) {
    const [rows, actorRoles, known, custom] = await Promise.all([
      this.rows(),
      this.rolesOf(actorUserId),
      this.realmRoles(actorUserId),
      this.customRoles.list(),
    ]);
    const system = await Promise.all(
      CATALOGUE.flatMap((role) => {
        const row = rows.get(role.name);
        return row ? [this.summary(role, row, actorRoles, known)] : [];
      }),
    );
    const customSummaries = await Promise.all(
      custom.map((row) => this.customSummary(row, actorRoles)),
    );
    return [...system, ...customSummaries];
  }

  async detail(actorUserId: string, roleId: string) {
    const [actorRoles, known] = await Promise.all([
      this.rolesOf(actorUserId),
      this.realmRoles(actorUserId),
    ]);
    const system = await this.tryRequireSystem(roleId);
    if (system) {
      const { role, row } = system;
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
    const { role, permissionIds } = await this.customRoles.detail(roleId);
    const held = new Set(permissionIds);
    return {
      ...(await this.customSummary(role, actorRoles)),
      permissions: PERMISSIONS.filter(({ id }) => held.has(id)).map(
        ({ id, label, category, description }) => ({ id, label, category, description }),
      ),
      grantedBy: CUSTOM_ROLE_GRANTERS,
      restrictions: [
        'Custom role: only Super Admin or Platform Admin may assign, revoke, edit or delete it.',
        'Nobody can assign or revoke their own roles.',
      ],
    };
  }

  /** Accounts that still exist, whatever their status: a suspended holder gets the role back when reactivated. */
  async holders(roleId: string, query: PaginationQueryDto) {
    const system = await this.tryRequireSystem(roleId);
    const row = system?.row ?? (await this.requireCustomRow(roleId));
    const catalogueRole = system?.role;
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
        inKeycloak: await this.heldInKeycloak(authProviderId, catalogueRole),
      })),
    );
    return paginate(data, total, query);
  }

  /** Roles down, permissions across. System roles in catalogue order, then custom roles by name. */
  async matrix() {
    const listed = PERMISSIONS.filter(
      ({ scope }) => scope === RoleScope.platform || scope === RoleScope.candidate,
    );
    const custom = await this.customRoles.list();
    const customWithPermissions = await Promise.all(
      custom.map(async (row) => ({
        name: row.name,
        protected: false,
        permissions: (await this.customRoles.detail(row.id)).permissionIds,
      })),
    );
    return {
      categories: [...new Set(listed.map(({ category }) => category))].map((name) => ({
        name,
        permissions: listed
          .filter(({ category }) => category === name)
          .map(({ id, label, description }) => ({ id, label, description })),
      })),
      roles: [
        ...CATALOGUE.map((role) => ({
          name: role.name,
          protected: PROTECTED_PLATFORM_ROLES.has(role.name),
          permissions: [...role.permissions],
        })),
        ...customWithPermissions,
      ],
    };
  }

  /** What the caller can do to one person's platform roles. Only for the UI: the change itself is checked again. */
  async assignmentOptions(actorUserId: string, userId: string) {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    const [rows, custom, held, actorRoles] = await Promise.all([
      this.rows(),
      this.customRoles.list(),
      this.admin.userRole.findMany({
        where: {
          userId,
          status: 'active',
          deletedAt: null,
          role: { scope: RoleScope.platform },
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
    const assignableSystem = PLATFORM_ROLES.filter(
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
      custom: false,
    }));
    const assignableCustom = custom
      .filter(
        (row) =>
          row.active && !heldNames.has(row.name) && canGrant(RoleScope.platform, actorRoles, row.name),
      )
      .map((row) => ({
        roleId: row.id,
        name: row.name,
        description: row.description,
        protected: false,
        custom: true,
      }));
    return {
      reason,
      assignmentReason: blocked ? 'Reactivate this account before giving it a role.' : null,
      current: await Promise.all(
        held.map(async ({ id, roleId, role, createdAt }) => ({
          id,
          roleId,
          roleName: role.name,
          protected: PROTECTED_PLATFORM_ROLES.has(role.name),
          custom: role.type === 'custom',
          assignedAt: createdAt,
          canRevoke: !reason && canGrant(RoleScope.platform, actorRoles, role.name),
          inKeycloak: await this.heldInKeycloak(
            user.authProviderId,
            CATALOGUE.find(({ name }) => name === role.name),
          ),
        })),
      ),
      assignable: reason || blocked ? [] : [...assignableSystem, ...assignableCustom],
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

  /**
   * Role definitions changed here (create, edit, delete, activate,
   * deactivate) — `role.assign`/`role.revoke` are a different concern
   * (`history()` above). Reads both system (`target_id` = role id) and
   * custom role-definition events the same way.
   */
  async definitionHistory(roleId: string) {
    const rows = await this.admin.$queryRaw<HistoryRow[]>`
      SELECT id, action, actor_user_id, target_id, metadata, created_at
      FROM audit_logs
      WHERE target_type = 'role' AND target_id = ${roleId}
        AND action IN ('role.create', 'role.update', 'role.delete', 'role.activate', 'role.deactivate')
      ORDER BY created_at DESC, id DESC`;
    const actorIds = [...new Set(rows.map((row) => row.actor_user_id).filter((id): id is string => id !== null))];
    const people = new Map(
      (await this.admin.user.findMany({ where: { id: { in: actorIds } }, ...PERSON })).map(
        (person) => [person.id, person],
      ),
    );
    return rows.map((row) => ({
      id: row.id,
      event: row.action,
      actor: people.get(row.actor_user_id ?? '') ?? null,
      metadata: row.metadata,
      createdAt: row.created_at,
    }));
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
      code: null as string | null,
      description: role.description ?? null,
      category: role.category ?? null,
      scope: role.scope,
      realmRole: role.keycloakName,
      /** Null when Keycloak could not be asked. */
      inKeycloak: known ? known.has(role.keycloakName) : null,
      permissionCount: role.permissions.length,
      assignedUsers: await this.admin.user.count({ where: holding(row.id) }),
      system: true,
      active: row.active,
      protected: PROTECTED_PLATFORM_ROLES.has(role.name),
      canAssign: row.active && canGrant(role.scope, actorRoles, role.name),
      /** Super Admin cannot be given to an account nobody has signed in to yet. */
      canCreateWith: role.name !== SUPER_ADMIN && row.active && canGrant(role.scope, actorRoles, role.name),
    };
  }

  /** Milestone 02 — the same summary shape, for a custom role (no catalogue entry, no Keycloak). */
  private async customSummary(row: Role, actorRoles: ReadonlySet<string>) {
    const permissionCount = await this.admin.rolePermission.count({ where: { roleId: row.id } });
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      scope: row.scope,
      realmRole: null,
      inKeycloak: null as boolean | null,
      permissionCount,
      assignedUsers: await this.admin.user.count({ where: holding(row.id) }),
      system: false,
      active: row.active,
      protected: false,
      code: row.code,
      canAssign: row.active && canGrant(row.scope, actorRoles, row.name),
      canCreateWith: row.active && canGrant(row.scope, actorRoles, row.name),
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

  /** Undefined, not a throw, when `roleId` is not a system role — the caller falls back to a custom-role lookup. */
  private async tryRequireSystem(
    roleId: string,
  ): Promise<{ role: SystemRoleDefinition; row: Role } | undefined> {
    for (const row of (await this.rows()).values()) {
      const role = CATALOGUE.find(({ name }) => name === row.name);
      if (row.id === roleId && role) return { role, row };
    }
    return undefined;
  }

  private async requireCustomRow(roleId: string): Promise<Role> {
    const { role } = await this.customRoles.detail(roleId);
    return role;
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
