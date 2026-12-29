import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma, Role } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import type { Paginated, PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { tenantScope, type Tenant } from '../../common/security/keycloak-target';
import { canGrant, canManage } from '../../common/security/role-policy';
import { PERMISSIONS } from '../../common/security/permissions.catalogue';
import { ACADEMY_ROLES, CORPORATE_ROLES } from '../../common/security/roles.catalogue';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { AssignmentAuthorityService, ownerRole } from '../identity/assignment-authority.service';
import type { IdentityProviderOutcome } from '../identity/identity-sync.constants';
import { newInvitationExpiry } from '../identity/invitation.constants';
import { hashInvitationToken, personName } from '../identity/invitations.service';
import { RoleAssignmentService } from '../identity/role-assignment.service';
import { UsersService } from '../identity/users.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { FEATURE_KEYS } from '../subscriptions/feature-keys.catalogue';
import type {
  AddMemberByEmailDto,
  InvitePersonDto,
  ListInvitationsQueryDto,
  ListMembersQueryDto,
} from './dto/organization-members.dto';
import {
  findMembership,
  findMemberships,
  type InvitationView,
  invitationStateOf,
  type MemberStatus,
  memberStatusOf,
  type MembershipRow,
  type MemberView,
  storedStatus,
  toInvitation,
  toMember,
  updateMembership,
  whereInvitationState,
  whereMemberStatus,
  writeInvitation,
} from './membership-records';
import { OrganizationMailer } from './organization-mailer.service';

type Tx = Prisma.TransactionClient;
type RoleRef = { id: string; name: string };

export type LookupState = 'available' | 'member' | 'invited' | 'not_found';
export interface MemberChange {
  member: MemberView;
  /** What Keycloak said. `pending` means no access yet, and a retry is scheduled. */
  identityProvider: IdentityProviderOutcome;
}
export interface HistoryEntry {
  id: string;
  at: Date;
  action: string;
  actor: string | null;
  result: string;
  reason: string | null;
  previous: unknown;
  next: unknown;
}

const RESEND_WAIT_MS = 60_000;
const TRANSITIONS: Record<
  'suspend' | 'deactivate' | 'reactivate',
  { from: MemberStatus[]; to: 'active' | 'suspended' | 'deactivated' }
> = {
  suspend: { from: ['active'], to: 'suspended' },
  deactivate: { from: ['active', 'suspended'], to: 'deactivated' },
  reactivate: { from: ['suspended', 'deactivated'], to: 'active' },
};
export type StatusAction = keyof typeof TRANSITIONS;
const USABLE_ACCOUNT = new Set(['active', 'pending']);

/**
 * Members and invitations of one Academy or Corporate. The same rules serve
 * both; membership-records.ts hides the difference between their tables.
 *
 * Who may do what is decided by AssignmentAuthorityService, under the
 * organization's lock and in the transaction that makes the change.
 * Keycloak follows after commit: until it confirms, the person has no
 * access here, and the worker keeps retrying (IdentitySyncService).
 */
@Injectable()
export class OrganizationMembersService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly roleAssignment: RoleAssignmentService,
    private readonly users: UsersService,
    private readonly entitlements: EntitlementsService,
    private readonly mailer: OrganizationMailer,
  ) {}

  // ---- Reading -----------------------------------------------------------

  async list(
    actorUserId: string,
    tenant: Tenant,
    query: ListMembersQueryDto,
  ): Promise<Paginated<MemberView & { manageable: boolean }>> {
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const text = query.search
        ? { contains: query.search, mode: 'insensitive' as const }
        : undefined;
      const [rows, total] = await findMemberships(
        tx,
        tenant,
        {
          AND: [
            whereMemberStatus(tenant, query.status),
            text
              ? {
                  OR: [
                    { title: text },
                    { user: { email: text } },
                    { user: { firstName: text } },
                    { user: { lastName: text } },
                  ],
                }
              : {},
            query.roleId
              ? {
                  user: {
                    userRoles: { some: { roleId: query.roleId, status: 'active', ...tenant } },
                  },
                }
              : {},
          ],
        },
        paginationArgs(query),
        [{ user: { firstName: 'asc' } }, { user: { email: 'asc' } }],
      );
      const roles = await this.rolesOf(tx, tenant, rows);
      const actorRoles = await this.rolesForDisplay(tx, actorUserId, tenant);
      return paginate(
        rows.map((row) => {
          const held = roles.get(row.userId) ?? [];
          return {
            ...toMember(row, held),
            manageable: this.manageable(tenant, actorUserId, actorRoles, row.userId, held),
          };
        }),
        total,
        query,
      );
    });
  }

  async get(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
  ): Promise<MemberView & { manageable: boolean }> {
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const row = await this.require(tx, tenant, userId);
      const held = (await this.rolesOf(tx, tenant, [row])).get(userId) ?? [];
      const actorRoles = await this.rolesForDisplay(tx, actorUserId, tenant);
      return {
        ...toMember(row, held),
        manageable: this.manageable(tenant, actorUserId, actorRoles, userId, held),
      };
    });
  }

  /** The fixed role catalogue, and which of its roles the caller may give. Ownership has its own workflow. */
  async roles(actorUserId: string, tenant: Tenant) {
    const scope = tenantScope(tenant);
    const catalogue = scope === 'academy' ? ACADEMY_ROLES : CORPORATE_ROLES;
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const actorRoles = await this.rolesForDisplay(tx, actorUserId, tenant);
      const rows = await tx.role.findMany({
        where: { scope, type: 'system', academyId: null, corporateId: null, deletedAt: null },
        select: { id: true, name: true },
      });
      const ids = new Map(rows.map(({ id, name }) => [name, id]));
      return {
        roles: catalogue.flatMap(({ name, permissions }) => {
          const id = ids.get(name);
          if (!id) return [];
          const isOwner = name === ownerRole(tenant);
          return [
            {
              id,
              name,
              isOwner,
              permissions,
              grantable: !isOwner && canGrant(scope, actorRoles, name),
            },
          ];
        }),
        permissions: PERMISSIONS.filter((permission) => permission.scope === scope).map(
          ({ id, label, category }) => ({ id, label, category }),
        ),
        callerRoles: [...actorRoles],
      };
    });
  }

  /**
   * For "add an existing user". Needs the complete address, and says no more
   * than whether that person can be added, so it cannot be used to browse
   * the platform's users.
   */
  async lookup(
    actorUserId: string,
    tenant: Tenant,
    email: string,
  ): Promise<{ state: LookupState; name: string | null }> {
    const user = await this.findUser(email);
    if (!user) return { state: 'not_found', name: null };
    const row = await this.inTenant(actorUserId, tenant, (tx) =>
      findMembership(tx, tenant, user.id),
    );
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
    const status = row ? memberStatusOf(row) : 'removed';
    if (row && status === 'invited' && invitationStateOf(row) === 'pending') {
      return { state: 'invited', name };
    }
    return { state: ['removed', 'invited'].includes(status) ? 'available' : 'member', name };
  }

  async invitations(
    actorUserId: string,
    tenant: Tenant,
    query: ListInvitationsQueryDto,
  ): Promise<Paginated<InvitationView>> {
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const [rows, total] = await findMemberships(
        tx,
        tenant,
        whereInvitationState(query.status),
        paginationArgs(query),
        [{ updatedAt: 'desc' }, { id: 'asc' }],
      );
      const roles = await this.rolesOf(tx, tenant, rows);
      return paginate(
        rows.map((row) =>
          toInvitation(
            row,
            (roles.get(row.userId) ?? []).map(({ name }) => name),
          ),
        ),
        total,
        query,
      );
    });
  }

  /** Changes to one person in this organization. Only named fields leave the audit log. */
  async history(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<HistoryEntry>> {
    return this.inTenant(actorUserId, tenant, async (tx) => {
      const row = await this.require(tx, tenant, userId);
      const where: Prisma.AuditLogWhereInput = {
        ...tenant,
        targetId: { in: [userId, row.id] },
        NOT: { action: { startsWith: 'access.' } },
      };
      const entries = await tx.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...paginationArgs(query),
      });
      const total = await tx.auditLog.count({ where });
      const actorIds = entries.flatMap((entry) => entry.actorUserId ?? []);
      const actors = await tx.user.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      return paginate(
        entries.map((entry) => {
          const details = (entry.metadata ?? {}) as Record<string, unknown>;
          return {
            id: entry.id,
            at: entry.createdAt,
            action: entry.action,
            actor: personName(actors.find(({ id }) => id === entry.actorUserId) ?? null),
            result: typeof details.result === 'string' ? details.result : 'success',
            reason: typeof details.reason === 'string' ? details.reason : null,
            previous: details.previous ?? null,
            next: details.next ?? (details.roleName ? { role: details.roleName } : null),
          };
        }),
        total,
        query,
      );
    });
  }

  // ---- Invitations -------------------------------------------------------

  /** Someone who already has an account. They still have to accept (decision D5). */
  async addExisting(
    actorUserId: string,
    tenant: Tenant,
    dto: AddMemberByEmailDto,
  ): Promise<InvitationView> {
    return this.audited(actorUserId, tenant, 'member.add', undefined, async () => {
      const role = await this.requireInvitableRole(actorUserId, tenant, dto.roleId);
      const user = await this.findUser(dto.email);
      if (!user) {
        throw new NotFoundException(
          'No VCS account uses this address. Invite the person as a new user instead.',
        );
      }
      return this.invite(actorUserId, tenant, 'member.add', user.id, role, dto.title);
    });
  }

  /** Works for any address: an existing account is used, never duplicated. */
  async invitePerson(
    actorUserId: string,
    tenant: Tenant,
    dto: InvitePersonDto,
  ): Promise<InvitationView> {
    return this.audited(actorUserId, tenant, 'member.invite', undefined, async () => {
      // Before the account is created, so a refused role leaves nothing behind.
      const role = await this.requireInvitableRole(actorUserId, tenant, dto.roleId);
      const { user } = await this.users.createPendingUser(
        actorUserId,
        dto,
        'organization_invitation',
      );
      return this.invite(actorUserId, tenant, 'member.invite', user.id, role, dto.title);
    });
  }

  /** A new link and a new expiry date on the same invitation. The earlier link stops working. */
  async resendInvitation(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
  ): Promise<InvitationView> {
    return this.audited(actorUserId, tenant, 'member.invitation.resend', userId, async () => {
      const token = newToken();
      const roles = await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.authority.lock(tx, tenant);
        const row = await this.require(tx, tenant, userId);
        const state = invitationStateOf(row);
        if (state !== 'pending' && state !== 'expired') {
          throw new ConflictException('Only an open or expired invitation can be sent again.');
        }
        const { actorRoles, targetRoles } = await this.authority.assertCanManage(
          tx,
          actorUserId,
          userId,
          tenant,
        );
        const offered = new Set(targetRoles);
        if (row.invitationRole) offered.add(row.invitationRole.name);
        for (const name of offered) this.roleAssignment.assertCanGrant(tenant, actorRoles, name);
        if (row.invitationSentAt && Date.now() - row.invitationSentAt.getTime() < RESEND_WAIT_MS) {
          throw new HttpException(
            'This invitation was sent less than a minute ago.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        await updateMembership(tx, tenant, row.id, {
          invitationStatus: 'invited',
          invitationTokenHash: hashInvitationToken(token),
          invitationExpiresAt: newInvitationExpiry(),
          invitedByUserId: actorUserId,
          updatedByUserId: actorUserId,
        });
        return [...offered];
      });
      const invitation = await this.deliver(actorUserId, tenant, userId, roles, token);
      await this.record(actorUserId, tenant, 'member.invitation.resend', userId, {
        next: { roles, expiresAt: invitation.expiresAt },
        emailSent: invitation.sentAt !== null,
      });
      return invitation;
    });
  }

  async revokeInvitation(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    reason?: string,
  ): Promise<void> {
    await this.audited(actorUserId, tenant, 'member.invitation.revoke', userId, async () => {
      const previous = await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.roleAssignment.assertCanChangeMember(tx, actorUserId, userId, tenant, false);
        const row = await this.require(tx, tenant, userId);
        const state = invitationStateOf(row);
        // A declined invitation still occupies a seat until it is cleared here.
        const open = !row.deletedAt && state !== null && state !== 'accepted';
        if (!open) throw new ConflictException('There is no open invitation for this person.');
        await updateMembership(tx, tenant, row.id, {
          invitationStatus: 'revoked',
          status: storedStatus(tenant, 'removed'),
          deletedAt: new Date(),
          statusReason: reason ?? null,
          updatedByUserId: actorUserId,
        });
        await this.roleAssignment.removeAllTenantRoles(tx, userId, tenant);
        return state;
      });
      await this.releaseSeat(tenant);
      // Invitations from the older endpoints may already have reached Keycloak.
      await this.roleAssignment.pushMembership(userId, tenant);
      await this.record(actorUserId, tenant, 'member.invitation.revoke', userId, {
        previous: { invitation: previous },
        next: { invitation: 'revoked' },
        reason,
      });
    });
  }

  // ---- Membership --------------------------------------------------------

  async changeRole(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    roleId: string,
    reason?: string,
  ): Promise<MemberChange> {
    return this.audited(actorUserId, tenant, 'member.role.change', userId, async () => {
      const role = await this.roleAssignment.requireTenantRole(tenant, roleId);
      this.refuseOwnerRole(tenant, role);
      const previous = await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.roleAssignment.assertCanChangeMember(tx, actorUserId, userId, tenant, true);
        this.roleAssignment.assertCanGrant(
          tenant,
          await this.authority.activeRoles(tx, actorUserId, tenant),
          role.name,
        );
        const row = await this.require(tx, tenant, userId);
        if (['invited', 'removed'].includes(memberStatusOf(row))) {
          throw new ConflictException('Only a member can be given another role.');
        }
        const removed = await this.roleAssignment.removeAllTenantRoles(tx, userId, tenant);
        await tx.userRole.create({ data: { userId, roleId: role.id, ...tenant } });
        await updateMembership(tx, tenant, row.id, { updatedByUserId: actorUserId });
        return removed;
      });
      return this.afterChange(actorUserId, tenant, 'member.role.change', userId, {
        previous: { roles: previous },
        next: { roles: [role.name] },
        reason,
      });
    });
  }

  async setStatus(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    action: StatusAction,
    reason?: string,
  ): Promise<MemberChange> {
    const { from, to } = TRANSITIONS[action];
    return this.audited(actorUserId, tenant, `member.${action}`, userId, async () => {
      const previous = await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.roleAssignment.assertCanChangeMember(
          tx,
          actorUserId,
          userId,
          tenant,
          action !== 'reactivate',
        );
        const row = await this.require(tx, tenant, userId);
        const status = memberStatusOf(row);
        if (!from.includes(status)) {
          throw new ConflictException(`Cannot ${action} a membership that is ${status}.`);
        }
        await updateMembership(tx, tenant, row.id, {
          status: storedStatus(tenant, to),
          statusReason: reason ?? null,
          updatedByUserId: actorUserId,
          ...(to === 'active'
            ? { activatedAt: new Date(), deactivatedAt: null }
            : { deactivatedAt: new Date() }),
        });
        return status;
      });
      return this.afterChange(actorUserId, tenant, `member.${action}`, userId, {
        previous: { status: previous },
        next: { status: to },
        reason,
      });
    });
  }

  /** Ends this membership and every role in it. The account and other memberships are untouched. */
  async remove(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    reason: string,
  ): Promise<MemberChange> {
    return this.audited(actorUserId, tenant, 'member.remove', userId, async () => {
      const previous = await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.roleAssignment.assertCanChangeMember(tx, actorUserId, userId, tenant, true);
        const row = await this.require(tx, tenant, userId);
        const status = memberStatusOf(row);
        if (status === 'invited') {
          throw new ConflictException('This person has not joined yet. Revoke the invitation.');
        }
        if (status === 'removed') {
          throw new ConflictException('This membership has already been removed.');
        }
        await updateMembership(tx, tenant, row.id, {
          status: storedStatus(tenant, 'removed'),
          deletedAt: new Date(),
          deactivatedAt: new Date(),
          statusReason: reason,
          updatedByUserId: actorUserId,
        });
        const roles = await this.roleAssignment.removeAllTenantRoles(tx, userId, tenant);
        return { status, roles };
      });
      await this.releaseSeat(tenant);
      return this.afterChange(actorUserId, tenant, 'member.remove', userId, {
        previous,
        next: { status: 'removed', roles: [] },
        reason,
      });
    });
  }

  /** Tries Keycloak again now instead of waiting for the worker. Changes nothing in VCS, so it needs no reason. */
  async retryProvisioning(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
  ): Promise<MemberChange> {
    return this.audited(actorUserId, tenant, 'member.provisioning.retry', userId, async () => {
      await this.inTenant(actorUserId, tenant, async (tx) => {
        await this.authority.assertCanManage(tx, actorUserId, userId, tenant);
        await this.require(tx, tenant, userId);
      });
      return this.afterChange(actorUserId, tenant, 'member.provisioning.retry', userId, {});
    });
  }

  // ---- Internals ---------------------------------------------------------

  private async invite(
    actorUserId: string,
    tenant: Tenant,
    action: 'member.add' | 'member.invite',
    userId: string,
    role: Role,
    title: string | undefined,
  ): Promise<InvitationView> {
    const token = newToken();
    const write = (seatHeld: boolean): Promise<void> =>
      this.inTenant(actorUserId, tenant, async (tx) => {
        await this.authority.lock(tx, tenant);
        const { actorRoles } = await this.authority.assertCanManage(
          tx,
          actorUserId,
          userId,
          tenant,
        );
        this.roleAssignment.assertCanGrant(tenant, actorRoles, role.name);
        const existing = await findMembership(tx, tenant, userId);
        this.assertInvitable(existing);
        if (holdsSeat(existing) !== seatHeld) {
          throw new ConflictException('This membership has just changed. Please try again.');
        }
        // Left over from an earlier membership or an invitation that lapsed.
        await this.roleAssignment.removeAllTenantRoles(tx, userId, tenant);
        await writeInvitation(tx, tenant, userId, existing, {
          title: title || null,
          invitationStatus: 'invited',
          invitationRoleId: role.id,
          invitationTokenHash: hashInvitationToken(token),
          invitationExpiresAt: newInvitationExpiry(),
          invitationSentAt: null,
          invitationSendCount: 0,
          invitedByUserId: actorUserId,
          updatedByUserId: actorUserId,
          joinedAt: null,
          activatedAt: null,
          deactivatedAt: null,
          statusReason: null,
        });
      });

    const existing = await this.inTenant(actorUserId, tenant, (tx) =>
      findMembership(tx, tenant, userId),
    );
    // Before a seat is taken for nothing. Checked again under the lock.
    this.assertInvitable(existing);
    if (holdsSeat(existing)) await write(true);
    else await this.withSeat(tenant, () => write(false));

    const invitation = await this.deliver(actorUserId, tenant, userId, [role.name], token);
    await this.record(actorUserId, tenant, action, userId, {
      previous: null,
      next: { status: 'invited', roles: [role.name], expiresAt: invitation.expiresAt },
      emailSent: invitation.sentAt !== null,
    });
    return invitation;
  }

  private assertInvitable(row: MembershipRow | null): void {
    if (!row) return;
    const status = memberStatusOf(row);
    if (status === 'invited' && invitationStateOf(row) === 'pending') {
      throw new ConflictException(
        'This person already has an open invitation. Send it again instead.',
      );
    }
    if (status !== 'removed' && status !== 'invited') {
      throw new ConflictException('This person is already a member.');
    }
  }

  /** Outside the transaction: a slow mail server must not hold the organization's lock. */
  private async deliver(
    actorUserId: string,
    tenant: Tenant,
    userId: string,
    roles: string[],
    token: string,
  ): Promise<InvitationView> {
    const row = await this.inTenant(actorUserId, tenant, (tx) => this.require(tx, tenant, userId));
    const sent = await this.mailer.invitation(row.user, {
      organization: await this.organizationName(tenant),
      role: roles.join(', '),
      invitedBy: personName(row.invitedBy) ?? 'An administrator',
      expiresAt: row.invitationExpiresAt as Date,
      token,
    });
    const sentAt = sent ? new Date() : null;
    await this.inTenant(actorUserId, tenant, (tx) =>
      updateMembership(tx, tenant, row.id, {
        invitationSentAt: sentAt,
        ...(sent ? { invitationSendCount: { increment: 1 } } : {}),
      }),
    );
    return {
      ...toInvitation(row, roles),
      sentAt,
      sendCount: row.invitationSendCount + (sent ? 1 : 0),
    };
  }

  private async afterChange(
    actorUserId: string,
    tenant: Tenant,
    action: string,
    userId: string,
    details: Record<string, unknown>,
  ): Promise<MemberChange> {
    const identityProvider = await this.roleAssignment.pushMembership(userId, tenant);
    await this.record(actorUserId, tenant, action, userId, { ...details, identityProvider });
    return { member: await this.get(actorUserId, tenant, userId), identityProvider };
  }

  /** Records who tried what when the operation is refused; the operation records its own success. */
  private audited<T>(
    actorUserId: string,
    tenant: Tenant,
    action: string,
    targetId: string | undefined,
    operation: () => Promise<T>,
  ): Promise<T> {
    return this.audit.recordingRefusal(
      { actorUserId, action, targetType: 'user', targetId, ...tenant },
      operation,
    );
  }

  private record(
    actorUserId: string,
    tenant: Tenant,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record({
      actorUserId,
      action,
      targetType: 'user',
      targetId,
      ...tenant,
      metadata: { result: 'success', ...metadata },
    });
  }

  private async requireInvitableRole(
    actorUserId: string,
    tenant: Tenant,
    roleId: string,
  ): Promise<Role> {
    const role = await this.roleAssignment.requireTenantRole(tenant, roleId);
    await this.roleAssignment.assertMayGrant(actorUserId, roleId, tenant);
    this.refuseOwnerRole(tenant, role);
    return role;
  }

  private refuseOwnerRole(tenant: Tenant, role: Role): void {
    if (role.name === ownerRole(tenant)) {
      throw new ForbiddenException(
        'Ownership cannot be given as a role. Use the ownership transfer.',
      );
    }
  }

  private async findUser(email: string) {
    const user = await this.admin.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    return user && !user.deletedAt && USABLE_ACCOUNT.has(user.status) ? user : null;
  }

  private async require(tx: Tx, tenant: Tenant, userId: string): Promise<MembershipRow> {
    const row = await findMembership(tx, tenant, userId);
    if (!row) throw new NotFoundException('Member not found.');
    return row;
  }

  private async rolesOf(
    tx: Tx,
    tenant: Tenant,
    rows: MembershipRow[],
  ): Promise<Map<string, RoleRef[]>> {
    const held = await tx.userRole.findMany({
      where: {
        userId: { in: rows.map(({ userId }) => userId) },
        ...tenant,
        status: 'active',
        deletedAt: null,
        role: { type: 'system' },
      },
      select: { userId: true, role: { select: { id: true, name: true } } },
    });
    const byUser = new Map<string, RoleRef[]>();
    for (const { userId, role } of held) byUser.set(userId, [...(byUser.get(userId) ?? []), role]);
    return byUser;
  }

  /** Unreachable Keycloak: show the page without actions rather than no page. */
  private async rolesForDisplay(tx: Tx, userId: string, tenant: Tenant): Promise<Set<string>> {
    try {
      return await this.authority.activeRoles(tx, userId, tenant);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) return new Set();
      throw error;
    }
  }

  /** Only for showing or hiding actions; every action checks again. */
  private manageable(
    tenant: Tenant,
    actorUserId: string,
    actorRoles: Set<string>,
    userId: string,
    held: RoleRef[],
  ): boolean {
    const heldNames = new Set(held.map(({ name }) => name));
    return actorUserId !== userId && canManage(tenantScope(tenant), actorRoles, heldNames);
  }

  private async organizationName({ academyId, corporateId }: Tenant): Promise<string> {
    if (academyId) {
      return (await this.admin.academy.findUniqueOrThrow({ where: { id: academyId } })).name;
    }
    const where = { id: corporateId as string };
    return (await this.admin.corporateAccount.findUniqueOrThrow({ where })).legalName;
  }

  private seat({ academyId, corporateId }: Tenant) {
    return academyId
      ? {
          subscriber: { subscriberType: 'academy' as const, subscriberId: academyId },
          feature: FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS,
        }
      : {
          subscriber: { subscriberType: 'corporate' as const, subscriberId: corporateId as string },
          feature: FEATURE_KEYS.CORPORATE_EMPLOYEES,
        };
  }

  /** Same rule as the older member endpoints: one seat per member or open invitation, no limit without a subscription. */
  private async withSeat(tenant: Tenant, write: () => Promise<void>): Promise<void> {
    const { subscriber, feature } = this.seat(tenant);
    if (!(await this.entitlements.resolveActiveSubscription(subscriber))) return write();
    await this.entitlements.consumeQuota(subscriber, feature);
    try {
      await write();
    } catch (error) {
      await this.entitlements.releaseQuota(subscriber, feature);
      throw error;
    }
  }

  private async releaseSeat(tenant: Tenant): Promise<void> {
    const { subscriber, feature } = this.seat(tenant);
    if (await this.entitlements.resolveActiveSubscription(subscriber)) {
      await this.entitlements.releaseQuota(subscriber, feature);
    }
  }

  private inTenant<T>(userId: string, tenant: Tenant, fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (Boolean(tenant.academyId) === Boolean(tenant.corporateId)) {
      throw new BadRequestException('Exactly one organization is required.');
    }
    return this.tenantContext.withTenantContext({ userId, ...tenant }, fn);
  }
}

/** 256 random bits, safe in a link. */
const newToken = (): string => randomBytes(32).toString('base64url');
const holdsSeat = (row: MembershipRow | null): boolean => row !== null && !row.deletedAt;
