import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, type User, type UserStatus } from '@prisma/client';
import { SUPER_ADMIN } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import type { VerifiedIdentity } from '../../auth/token-verifier.service';
import { AuditService } from '../audit/audit.service';
import { AssignmentAuthorityService } from './assignment-authority.service';
import type { IdentityProviderOutcome } from './identity-sync.constants';
import { IdentitySyncService } from './identity-sync.service';
import { InvitationsService } from './invitations.service';

const PROFILE_FIELDS = ['firstName', 'lastName', 'displayName', 'profileImageUrl'] as const;
export type ProfileChanges = Partial<Record<(typeof PROFILE_FIELDS)[number], string | null>>;

const CANDIDATE_ROLE_NAME = 'Candidate';
const ACTIVITY_STEP_MS = 60_000;
const BLOCKED_STATUSES = new Set(['suspended', 'inactive']);

/**
 * Just-in-time identity provisioning (Milestone 03 §4.2): on a valid
 * token, upsert a local `User` row keyed by the Keycloak `sub` claim. No
 * password is ever stored here — Keycloak remains the sole credential
 * store. A brand-new user is auto-granted the global Candidate role
 * (§9 — a single global identity, not a separate "create an account"
 * step gated on a purchase).
 *
 * Reads/writes `users` (a global, non-RLS table) and grants the Candidate
 * `user_roles` row through the `app_admin` connection: this runs before
 * any tenant context exists for the request, and user provisioning is
 * itself a privileged, system-level operation, not an ordinary tenant-
 * scoped one.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly invitations: InvitationsService,
    private readonly sync: IdentitySyncService,
  ) {}

  async syncFromVerifiedIdentity(
    identity: Omit<VerifiedIdentity, 'authorization'>,
  ): Promise<AuthenticatedUser> {
    let user = await this.admin.user.findUnique({ where: { authProviderId: identity.sub } });
    const { auth_time: authTime } = identity.raw;
    const signIn = {
      lastActivityAt: new Date(),
      // `auth_time` is when the person signed in; a renewed token keeps it.
      lastLoginAt: typeof authTime === 'number' ? new Date(authTime * 1000) : new Date(),
    };

    if (!user && identity.email) {
      const byEmail = await this.admin.user.findUnique({ where: { email: identity.email } });
      // A deleted account is recovered by a Super Admin, never by signing up
      // again; and an address already tied to another identity stays there.
      if (byEmail?.authProviderId === identity.sub) {
        // A parallel first request created it a moment ago.
        user = byEmail;
      } else if (byEmail && (byEmail.deletedAt || byEmail.authProviderId)) {
        await this.audit.record({
          action: 'identity.conflict',
          targetType: 'user',
          targetId: byEmail.id,
          metadata: { reason: byEmail.deletedAt ? 'account_deleted' : 'different_identity' },
        });
        throw new ForbiddenException(
          'This email address belongs to another VCS account. Contact support.',
        );
      } else if (byEmail) {
        user = await this.completeFirstSignIn(byEmail, identity, signIn);
      }
    } else if (user?.status === 'pending' && !user.deletedAt) {
      // Created by an administrator, who linked the identity in advance.
      user = await this.completeFirstSignIn(user, identity, signIn);
    }

    if (!user) {
      if (!identity.email) {
        throw new UnauthorizedException('Token has no email claim; cannot provision an identity.');
      }
      try {
        user = await this.admin.user.create({
          data: {
            authProviderId: identity.sub,
            email: identity.email,
            firstName: identity.firstName,
            lastName: identity.lastName,
            emailVerifiedAt: identity.emailVerified ? new Date() : null,
            ...signIn,
          },
        });
      } catch (error) {
        // A brand-new identity's very first authenticated request commonly
        // arrives as more than one concurrent call (e.g. a page loading
        // /me and /me/contexts together) — both see no existing row and
        // both attempt to create one. The database's own unique
        // constraint on auth_provider_id is what actually prevents a
        // duplicate; this recovers the losing request by reading back the
        // row the winner just created, rather than failing it outright.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          user = await this.admin.user.findUnique({ where: { authProviderId: identity.sub } });
          if (!user) throw error;
          return this.finishSync(user, identity.raw.iat);
        }
        throw error;
      }
      await this.grantCandidateRole(user.id);
      await this.audit.record({
        actorUserId: user.id,
        action: 'identity.sync.created',
        targetType: 'user',
        targetId: user.id,
      });
    } else {
      user = await this.refresh(user, identity, signIn);
    }

    return this.finishSync(user, identity.raw.iat);
  }

  /**
   * The first sign-in of someone an administrator entered. It proves the
   * address, so "pending" becomes "active" and waiting invitations are
   * settled here, never by a separate admin step.
   */
  private async completeFirstSignIn(
    invited: User,
    identity: Omit<VerifiedIdentity, 'authorization'>,
    signIn: { lastActivityAt: Date; lastLoginAt: Date },
  ): Promise<User> {
    // Whoever completes this inherits the row's invitations and roles, so
    // the address must be proven, not merely claimed.
    if (identity.emailVerified !== true) {
      throw new ForbiddenException('Verify your email address before signing in.');
    }
    const user = await this.admin.user.update({
      where: { id: invited.id },
      data: {
        authProviderId: identity.sub,
        emailVerifiedAt: invited.emailVerifiedAt ?? new Date(),
        ...signIn,
        ...(invited.status === 'pending' ? { status: 'active' } : {}),
      },
    });
    await this.admin.academyMember.updateMany({
      where: { userId: user.id, invitationStatus: 'invited', memberKind: 'candidate' },
      data: { invitationStatus: 'accepted', joinedAt: new Date() },
    });
    // Staff invitations carry roles, so they are checked one by one.
    if (user.status === 'active' && !user.deletedAt) {
      await this.sync.pushAll(user.id);
      await this.invitations.acceptOnFirstSignIn(user.id);
    }
    return user;
  }

  /**
   * Brings a known account up to date from its token. Runs on every
   * request, so it writes only when something changed, and activity at most
   * once a minute. Keycloak owns the email address: a new, verified one is
   * taken over, unless another VCS account already uses it.
   */
  private async refresh(
    user: User,
    identity: Omit<VerifiedIdentity, 'authorization'>,
    signIn: { lastActivityAt: Date; lastLoginAt: Date },
  ): Promise<User> {
    const data: Prisma.UserUncheckedUpdateInput = {};
    if (!user.lastActivityAt || Date.now() - user.lastActivityAt.getTime() > ACTIVITY_STEP_MS) {
      data.lastActivityAt = signIn.lastActivityAt;
    }
    if (
      typeof identity.raw.auth_time === 'number' &&
      signIn.lastLoginAt.getTime() > (user.lastLoginAt?.getTime() ?? 0)
    ) {
      data.lastLoginAt = signIn.lastLoginAt;
    }
    if (identity.emailVerified && !user.emailVerifiedAt) data.emailVerifiedAt = new Date();

    const email = identity.email?.toLowerCase();
    if (email && identity.emailVerified && email !== user.email.toLowerCase()) {
      if (!(await this.admin.user.findUnique({ where: { email } }))) data.email = email;
    }
    if (Object.keys(data).length === 0) return user;

    const updated = await this.admin.user.update({ where: { id: user.id }, data });
    if (data.email) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'user.email.changed',
        targetType: 'user',
        targetId: user.id,
        metadata: { source: 'identity_provider', previousEmail: user.email, email },
      });
    }
    return updated;
  }

  /**
   * Milestone 04 §6/§15: "user status enforcement" — a valid token proves
   * *who* the caller is, never *whether the platform still lets them in*.
   * Global suspension/deactivation is a separately authorized operation
   * (UsersService.setStatus) and is enforced here, independent of
   * whatever any one Academy/Corporate membership status says. Shared by
   * both the normal sync path and the concurrent-first-request recovery
   * path above, so a request that lost the create race is still subject
   * to the exact same status check as the one that won it.
   */
  private async finishSync(user: User, issuedAt?: number): Promise<AuthenticatedUser> {
    if (BLOCKED_STATUSES.has(user.status) || user.deletedAt) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'access.denied.account_status',
        targetType: 'user',
        targetId: user.id,
        metadata: { status: user.deletedAt ? 'deleted' : user.status },
      });
      throw new ForbiddenException('This account is not currently permitted to sign in.');
    }
    // `iat` has one-second precision, so the whole second of the cut-off is
    // refused. A token without `iat` cannot prove it is newer.
    if (
      user.accessRevokedAt &&
      (issuedAt === undefined || issuedAt <= Math.floor(user.accessRevokedAt.getTime() / 1000))
    ) {
      throw new UnauthorizedException('This session has been ended. Sign in again.');
    }

    return this.toAuthenticatedUser(user);
  }

  private toAuthenticatedUser(user: User): AuthenticatedUser {
    return {
      id: user.id,
      authProviderId: user.authProviderId as string,
      email: user.email,
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
      registrationType: user.registrationType ?? null,
    };
  }

  /**
   * Records the signup choice from `POST /me/registration-intent` (brief
   * §1.2/§6). Callable only for the caller's own account, and only ever
   * writes this one business/onboarding-routing column — it cannot touch
   * `user_roles` and so cannot grant any role or permission by itself. Set
   * once at signup in the normal flow; left settable again (not a one-way
   * flag) so a user who picked the wrong option isn't permanently stuck.
   */
  async setRegistrationType(
    userId: string,
    registrationType: 'candidate' | 'company_academy',
  ): Promise<AuthenticatedUser> {
    const user = await this.admin.user.update({
      where: { id: userId },
      data: { registrationType },
    });
    return this.toAuthenticatedUser(user);
  }

  /**
   * Milestone 04 §7 (bulk user creation): creates the local identity ahead
   * of the person's first real sign-in — "pending" until
   * syncFromVerifiedIdentity links it by email on their first successful
   * token verification (see above). Idempotent by email: a second call for
   * the same address returns the existing row untouched rather than
   * erroring, so a retried/re-run bulk import never creates a duplicate
   * (brief §7's "ensure idempotency" / "prevent duplicate user creation").
   * Still auto-granted the global Candidate role (Milestone 03 §9 — one
   * global identity, Candidate from the moment it exists, not from the
   * moment someone first logs in).
   */
  async createPendingUser(
    actorUserId: string,
    input: { email: string; firstName?: string; lastName?: string },
    source = 'bulk_import',
  ): Promise<{ user: User; created: boolean }> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.admin.user.findUnique({ where: { email } });
    if (existing) {
      if (existing.deletedAt || BLOCKED_STATUSES.has(existing.status)) {
        throw new ConflictException('This account cannot be invited at the moment.');
      }
      return { user: existing, created: false };
    }

    const user = await this.admin.user.create({
      data: { email, firstName: input.firstName, lastName: input.lastName, status: 'pending' },
    });
    await this.grantCandidateRole(user.id);
    await this.audit.record({
      actorUserId,
      action: 'user.create',
      targetType: 'user',
      targetId: user.id,
      metadata: { source, email },
    });
    return { user, created: true };
  }

  /**
   * Milestone 04 §6: global account status transitions, independent of any
   * one Academy/Corporate membership. "active"/"inactive"/"suspended" are
   * the brief's own three required states; "pending" (set only by
   * createPendingUser, cleared only by a real first sign-in) is
   * deliberately not a target of any admin action here — an admin can
   * still suspend a not-yet-logged-in pending user, closing off the
   * eventual first-login link-up, but cannot hand-wave them straight to
   * "active" without that identity-provider proof.
   */
  async setStatus(
    actorUserId: string,
    targetUserId: string,
    action: 'activate' | 'deactivate' | 'suspend' | 'reactivate',
    reason?: string,
  ): Promise<{ user: User; identityProvider: IdentityProviderOutcome }> {
    return this.audit.recordingRefusal(
      { actorUserId, action: `user.${action}`, targetType: 'user', targetId: targetUserId },
      () => this.changeStatus(actorUserId, targetUserId, action, reason),
    );
  }

  private async changeStatus(
    actorUserId: string,
    targetUserId: string,
    action: 'activate' | 'deactivate' | 'suspend' | 'reactivate',
    reason?: string,
  ): Promise<{ user: User; identityProvider: IdentityProviderOutcome }> {
    const transitions: Record<typeof action, { from: UserStatus[]; to: UserStatus }> = {
      activate: { from: ['inactive'], to: 'active' },
      deactivate: { from: ['active'], to: 'inactive' },
      suspend: { from: ['active', 'inactive', 'pending'], to: 'suspended' },
      reactivate: { from: ['suspended'], to: 'active' },
    };
    const transition = transitions[action];
    const blocks = BLOCKED_STATUSES.has(transition.to);

    const updated = await this.admin.$transaction(async (tx) => {
      await this.authority.lock(tx);
      const target = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!target || target.deletedAt) throw new NotFoundException('User not found.');
      const { targetRoles } = await this.authority.assertCanManage(tx, actorUserId, targetUserId);
      if (!transition.from.includes(target.status)) {
        throw new BadRequestException(
          `Cannot ${action} a user whose current status is "${target.status}".`,
        );
      }
      if (blocks && targetRoles.has(SUPER_ADMIN)) {
        await this.authority.assertAnotherSuperAdmin(tx, targetUserId);
      }
      // Someone who never finished setting up their account still has to.
      const unfinished =
        action === 'reactivate' &&
        !target.lastLoginAt &&
        (await tx.userProvisioningJob.count({ where: { userId: targetUserId } })) > 0;
      const newStatus = unfinished ? 'pending' : transition.to;
      await this.audit.recordIn(tx, {
        actorUserId,
        action: `user.${action}`,
        targetType: 'user',
        targetId: targetUserId,
        metadata: { previousStatus: target.status, newStatus, reason },
      });
      return tx.user.update({
        where: { id: targetUserId },
        // The cut-off keeps old tokens dead after a later reactivation.
        data: {
          status: newStatus,
          statusReason: reason ?? null,
          statusChangedAt: new Date(),
          statusChangedBy: actorUserId,
          ...(blocks ? { accessRevokedAt: new Date() } : {}),
        },
      });
    });
    const identityProvider = await this.sync.push({
      userId: targetUserId,
      roles: [],
      account: true,
      endSessions: blocks,
    });
    return { user: updated, identityProvider };
  }

  /**
   * Ends every session: tokens already issued are refused from the next
   * request, and Keycloak stops renewing them. Allowed on oneself.
   */
  async revokeSessions(
    actorUserId: string,
    targetUserId: string,
  ): Promise<IdentityProviderOutcome> {
    return this.audit.recordingRefusal(
      { actorUserId, action: 'user.sessions.revoke', targetType: 'user', targetId: targetUserId },
      () => this.endEverySession(actorUserId, targetUserId),
    );
  }

  private async endEverySession(
    actorUserId: string,
    targetUserId: string,
  ): Promise<IdentityProviderOutcome> {
    await this.admin.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!target) throw new NotFoundException('User not found.');
      await this.assertCanManageAccount(tx, actorUserId, targetUserId);
      await tx.user.update({ where: { id: targetUserId }, data: { accessRevokedAt: new Date() } });
      await this.audit.recordIn(tx, {
        actorUserId,
        action: 'user.sessions.revoke',
        targetType: 'user',
        targetId: targetUserId,
      });
    });
    return this.sync.push({ userId: targetUserId, roles: [], endSessions: true });
  }

  /**
   * Name, display name and picture, for the person themselves or for an
   * administrator who may manage them. Nothing here touches the email
   * address, status, roles or the Keycloak subject.
   */
  async updateProfile(
    actorUserId: string,
    targetUserId: string,
    changes: ProfileChanges,
  ): Promise<{ user: User; identityProvider: IdentityProviderOutcome | null }> {
    const action = 'user.update';
    const entry = { actorUserId, action, targetType: 'user', targetId: targetUserId };
    return this.audit.recordingRefusal(entry, async () => {
      const { user, fields } = await this.admin.$transaction(async (tx) => {
        await this.assertCanManageAccount(tx, actorUserId, targetUserId);
        const before = await tx.user.findUnique({ where: { id: targetUserId } });
        if (!before || before.deletedAt) throw new NotFoundException('User not found.');
        const changed = PROFILE_FIELDS.filter(
          (field) => changes[field] !== undefined && changes[field] !== before[field],
        );
        if (changed.length === 0) return { user: before, fields: changed };
        const pick = (source: ProfileChanges) =>
          Object.fromEntries(changed.map((field) => [field, source[field] ?? null]));
        await this.audit.recordIn(tx, {
          ...entry,
          metadata: { fields: changed, before: pick(before), after: pick(changes) },
        });
        const updated = await tx.user.update({ where: { id: targetUserId }, data: pick(changes) });
        return { user: updated, fields: changed };
      });
      const renamed = fields.includes('firstName') || fields.includes('lastName');
      return {
        user,
        identityProvider: renamed
          ? await this.sync.push({ userId: targetUserId, roles: [], name: true })
          : null,
      };
    });
  }

  profileOf(userId: string) {
    return this.admin.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        emailVerifiedAt: true,
        firstName: true,
        lastName: true,
        displayName: true,
        profileImageUrl: true,
      },
    });
  }

  /** For changes that are harmless on one's own account but not on a superior's. */
  async assertCanManageAccount(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    if (actorUserId === targetUserId) return;
    await this.authority.lock(tx);
    await this.authority.assertCanManage(tx, actorUserId, targetUserId);
  }

  private async grantCandidateRole(userId: string): Promise<void> {
    const candidateRole = await this.admin.role.findFirst({
      where: { scope: 'candidate', name: CANDIDATE_ROLE_NAME, academyId: null, corporateId: null },
    });
    if (!candidateRole) {
      // Seed hasn't run yet (e.g. a fresh environment). Don't fail auth over it.
      return;
    }
    await this.admin.userRole.create({
      data: { userId, roleId: candidateRole.id, status: 'active' },
    });
  }
}
