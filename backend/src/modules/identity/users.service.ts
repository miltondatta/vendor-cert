import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, type User, type UserStatus } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import type { VerifiedIdentity } from '../../auth/token-verifier.service';
import { AuditService } from '../audit/audit.service';

const CANDIDATE_ROLE_NAME = 'Candidate';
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
  ) {}

  async syncFromVerifiedIdentity(identity: VerifiedIdentity): Promise<AuthenticatedUser> {
    let user = await this.admin.user.findUnique({ where: { authProviderId: identity.sub } });

    if (!user && identity.email) {
      const byEmail = await this.admin.user.findUnique({ where: { email: identity.email } });
      if (byEmail && !byEmail.authProviderId) {
        // Milestone 04 §6/§7: this is also the link-up point for a bulk-
        // invited user (created with status "pending", no authProviderId)
        // signing in for real, for the first time — their first successful
        // token verification is itself the identity-provider proof this
        // platform needed, so "pending" becomes "active" here, not via a
        // separate admin step.
        user = await this.admin.user.update({
          where: { id: byEmail.id },
          data: {
            authProviderId: identity.sub,
            lastLoginAt: new Date(),
            ...(byEmail.status === 'pending' ? { status: 'active' } : {}),
          },
        });
        // Milestone 05 §8: the same real event (first sign-in) that flips
        // a bulk-invited global identity from "pending" to "active" also
        // settles any Academy invitation(s) still waiting on it —
        // "accepted" and `joinedAt` were never knowable before this
        // moment, so this is where they are first set, not a separate
        // admin step.
        await this.admin.academyMember.updateMany({
          where: { userId: user.id, invitationStatus: 'invited' },
          data: { invitationStatus: 'accepted', joinedAt: new Date() },
        });
      }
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
            lastLoginAt: new Date(),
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
          return this.finishSync(user);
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
      user = await this.admin.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
    }

    return this.finishSync(user);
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
  private async finishSync(user: User): Promise<AuthenticatedUser> {
    if (BLOCKED_STATUSES.has(user.status)) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'access.denied.account_status',
        targetType: 'user',
        targetId: user.id,
        metadata: { status: user.status },
      });
      throw new ForbiddenException('This account is not currently permitted to sign in.');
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
  ): Promise<{ user: User; created: boolean }> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.admin.user.findUnique({ where: { email } });
    if (existing) {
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
      metadata: { source: 'bulk_import', email },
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
  ): Promise<User> {
    const target = await this.admin.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundException('User not found.');
    }

    const transitions: Record<typeof action, { from: UserStatus[]; to: UserStatus }> = {
      activate: { from: ['inactive'], to: 'active' },
      deactivate: { from: ['active'], to: 'inactive' },
      suspend: { from: ['active', 'inactive', 'pending'], to: 'suspended' },
      reactivate: { from: ['suspended'], to: 'active' },
    };
    const transition = transitions[action];
    if (!transition.from.includes(target.status)) {
      throw new BadRequestException(
        `Cannot ${action} a user whose current status is "${target.status}".`,
      );
    }

    const updated = await this.admin.user.update({
      where: { id: targetUserId },
      data: { status: transition.to },
    });

    await this.audit.record({
      actorUserId,
      action: `user.${action}`,
      targetType: 'user',
      targetId: targetUserId,
      metadata: { previousStatus: target.status, newStatus: transition.to, reason },
    });

    return updated;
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
