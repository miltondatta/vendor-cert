import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Role, type User, type UserProvisioningJob } from '@prisma/client';
import { canGrant, SUPER_ADMIN } from '../../common/security/role-policy';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AssignmentAuthorityService } from './assignment-authority.service';
import { IdentitySyncService } from './identity-sync.service';
import { KeycloakProvisioningService } from './keycloak-provisioning.service';

export interface NewPlatformUser {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  roleId: string;
  notes?: string;
}

/** Why the last attempt stopped. Codes, so no Keycloak detail reaches a screen or a log. */
export type ProvisioningError = 'identity' | 'role' | 'email' | 'account_blocked' | 'address_taken';

export interface ProvisioningState {
  userId: string;
  status: UserProvisioningJob['status'];
  roleName: string;
  notes: string | null;
  identityCreatedAt: Date | null;
  roleAssignedAt: Date | null;
  emailSentAt: Date | null;
  lastError: ProvisioningError | null;
  attempts: number;
  /** Null when nothing will be tried again without an administrator. */
  nextAttemptAt: Date | null;
  createdAt: Date;
}

type Job = UserProvisioningJob & { user: User; role: Role };

const MAX_ATTEMPTS = 20;
const FIRST_RETRY_MS = 60_000;
const LONGEST_RETRY_MS = 60 * 60_000;
/** Longer than one attempt can take, so the sweep never repeats one that is still running. */
const ATTEMPT_MS = 3 * 60_000;

/**
 * Creates platform staff accounts. VCS records the person, the role and a
 * job in one transaction, then brings Keycloak along step by step:
 * identity, role, setup email. Each finished step is saved and never
 * repeated, so an attempt can stop anywhere and be continued by
 * `reconcile` or by an administrator.
 *
 * Until the last step nobody can use the account: it has no password, and
 * the email that lets the person choose one goes out only when identity
 * and role are in place. It stays `pending` until they sign in with a
 * proven address.
 */
@Injectable()
export class UserProvisioningService {
  private readonly logger = new Logger(UserProvisioningService.name);
  private readonly returnUrl: string;

  constructor(
    config: ConfigService,
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly authority: AssignmentAuthorityService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly sync: IdentitySyncService,
  ) {
    this.returnUrl = `${(config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '')}/`;
  }

  async create(actorUserId: string, input: NewPlatformUser): Promise<ProvisioningState> {
    const email = input.email.trim().toLowerCase();
    const role = await this.admin.role.findUnique({ where: { id: input.roleId } });
    if (!role || role.scope !== 'platform' || role.type !== 'system') {
      throw new BadRequestException('Choose one of the platform roles.');
    }
    const entry = { actorUserId, action: 'user.create', targetType: 'user' };
    const metadata = { email, roleName: role.name, source: 'platform_administration' };

    const userId = await this.audit.recordingRefusal({ ...entry, metadata }, async () => {
      await this.admin.$transaction((tx) => this.assertMayCreate(tx, actorUserId, role.name));
      if (role.name === SUPER_ADMIN) {
        // A mistyped address must never receive a link to a Super Admin account.
        throw new ConflictException(
          'Create the account with another role. Super Admin can be given once the person has signed in.',
        );
      }
      if (!this.keycloak.enabled) {
        throw new ServiceUnavailableException('VCS is not connected to Keycloak administration.');
      }
      await this.assertUnknownInVcs(this.admin, email);
      if (await this.keycloak.findIdentity(email)) {
        throw new ConflictException(
          'This address already has a sign-in account that has never opened VCS. Ask the person to sign in once, then assign the role to their existing account.',
        );
      }

      try {
        return await this.admin.$transaction(async (tx) => {
          await this.authority.lock(tx);
          await this.assertMayCreate(tx, actorUserId, role.name);
          await this.assertUnknownInVcs(tx, email);
          const user = await tx.user.create({
            data: {
              email,
              firstName: input.firstName,
              lastName: input.lastName,
              phone: input.phone,
              status: 'pending',
            },
          });
          await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
          await tx.userProvisioningJob.create({
            data: {
              userId: user.id,
              roleId: role.id,
              requestedBy: actorUserId,
              notes: input.notes,
              nextAttemptAt: new Date(Date.now() + ATTEMPT_MS),
            },
          });
          await this.audit.recordIn(tx, { ...entry, targetId: user.id, metadata });
          await this.audit.recordIn(tx, {
            ...entry,
            action: 'role.assign',
            targetId: user.id,
            metadata: {
              roleId: role.id,
              roleName: role.name,
              scope: 'platform',
              privileged: true,
              reason: 'Account created',
            },
          });
          return user.id;
        });
      } catch (error) {
        // The same address, entered twice at the same moment.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException(EXISTS);
        }
        throw error;
      }
    });
    await this.attempt(userId);
    return this.state(userId);
  }

  async state(userId: string): Promise<ProvisioningState> {
    const job = await this.find(userId);
    if (!job) throw new NotFoundException('This account was not created by an administrator.');
    return toState(job);
  }

  /** Continues an unfinished job now, or sends a new setup link while the person has not signed in yet. */
  async retry(actorUserId: string, userId: string): Promise<ProvisioningState> {
    const entry = {
      actorUserId,
      action: 'user.provisioning.retry',
      targetType: 'user',
      targetId: userId,
    };
    await this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        await this.authority.lock(tx);
        await this.authority.assertCanManage(tx, actorUserId, userId);
        const job = await tx.userProvisioningJob.findUnique({
          where: { userId },
          include: { user: true },
        });
        if (!job) {
          throw new NotFoundException('This account was not created by an administrator.');
        }
        if (job.user.status !== 'pending' || job.user.deletedAt || job.status === 'cancelled') {
          throw new ConflictException(
            'A setup link can only be sent while the account is Invited.',
          );
        }
        if (!this.keycloak.enabled) {
          throw new ServiceUnavailableException('VCS is not connected to Keycloak administration.');
        }
        await tx.userProvisioningJob.update({
          where: { userId },
          data: {
            status: 'pending',
            emailSentAt: null,
            completedAt: null,
            attempts: 0,
            lastError: null,
            nextAttemptAt: new Date(Date.now() + ATTEMPT_MS),
          },
        });
        await this.audit.recordIn(tx, entry);
      }),
    );
    await this.attempt(userId);
    return this.state(userId);
  }

  async unfinished(): Promise<
    (ProvisioningState & { email: string; firstName: string | null; lastName: string | null })[]
  > {
    const jobs = await this.admin.userProvisioningJob.findMany({
      where: { status: 'pending', user: { status: 'pending', deletedAt: null } },
      include: { user: true, role: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return jobs.map((job) => ({
      ...toState(job),
      email: job.user.email,
      firstName: job.user.firstName,
      lastName: job.user.lastName,
    }));
  }

  /** Worker process, every minute: continues whatever is due, including jobs whose request died halfway. */
  async reconcile(now = new Date()): Promise<number> {
    if (!this.keycloak.enabled) return 0;
    const due = await this.admin.userProvisioningJob.findMany({
      where: { status: 'pending', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: 20,
      select: { userId: true },
    });
    for (const { userId } of due) await this.attempt(userId);
    return due.length;
  }

  /** Never throws: the outcome is on the job, where the administrator and the sweep read it. */
  private async attempt(userId: string): Promise<void> {
    const progress: { step: ProvisioningError } = { step: 'identity' };
    try {
      // One attempt per person at a time. Progress is saved outside this
      // transaction, so a later failure does not undo it.
      await this.admin.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`vcs:provision:${userId}`}, 0))`;
          await this.advance(userId, progress);
        },
        { timeout: 60_000, maxWait: 5_000 },
      );
    } catch (error) {
      this.logger.warn({
        event: 'user.provisioning.failed',
        userId,
        step: progress.step,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      await this.recordFailure(userId, progress.step);
    }
  }

  private async advance(userId: string, progress: { step: ProvisioningError }): Promise<void> {
    const job = await this.find(userId);
    if (!job || job.status !== 'pending') return;
    const { user, role } = job;
    if (user.deletedAt) return this.save(userId, { status: 'cancelled', nextAttemptAt: null });
    // They signed in, so there is nothing left to set up.
    if (user.status === 'active') return this.complete(userId, job, false);
    if (user.status !== 'pending') {
      return this.save(userId, { lastError: 'account_blocked', nextAttemptAt: null });
    }

    let subject = user.authProviderId;
    if (!subject) {
      const found = await this.keycloak.findIdentity(user.email);
      // Nobody had this address when the job started. An account without a
      // password or proven address is our own, from an attempt that died
      // before saving. Anything else is a stranger's.
      if (found?.claimed) return this.giveUpAddress(job);
      subject =
        found?.id ??
        (await this.keycloak.createIdentity({
          email: user.email,
          firstName: user.firstName ?? '',
          lastName: user.lastName ?? '',
        }));
      if (!subject) throw new Error('Keycloak refused a second account.');
      const { count } = await this.admin.user.updateMany({
        where: { id: userId, authProviderId: null },
        data: { authProviderId: subject },
      });
      if (count === 0) throw new Error('The account was linked by someone else.');
    }
    if (!job.identityCreatedAt) await this.save(userId, { identityCreatedAt: new Date() });

    progress.step = 'role';
    if (!job.roleAssignedAt) {
      // Reads user_roles, so a role revoked meanwhile is not brought back.
      await this.sync.run({ userId, roles: [{ roleName: role.name }] });
      await this.save(userId, { roleAssignedAt: new Date() });
    }

    progress.step = 'email';
    await this.keycloak.emailAccountSetup(subject, this.returnUrl);
    await this.complete(userId, job, true);
  }

  private async complete(userId: string, job: Job, emailed: boolean): Promise<void> {
    const now = new Date();
    await this.save(userId, {
      status: 'completed',
      completedAt: now,
      lastError: null,
      nextAttemptAt: null,
      ...(emailed ? { emailSentAt: now } : {}),
    });
    await this.audit.record({
      actorUserId: job.requestedBy ?? undefined,
      action: 'user.provisioning.completed',
      targetType: 'user',
      targetId: userId,
      metadata: { result: 'success', roleName: job.role.name, setupEmailSent: emailed },
    });
  }

  /** Someone else registered the address first. They must not inherit the role. */
  private async giveUpAddress(job: Job): Promise<void> {
    const { userId, roleId, role } = job;
    const target = { targetType: 'user', targetId: userId };
    await this.admin.$transaction(async (tx) => {
      await this.authority.lock(tx);
      const { count } = await tx.userRole.deleteMany({
        where: { userId, roleId, academyId: null, corporateId: null },
      });
      await tx.userProvisioningJob.update({
        where: { userId },
        data: { status: 'cancelled', lastError: 'address_taken', nextAttemptAt: null },
      });
      if (count > 0) {
        await this.audit.recordIn(tx, {
          ...target,
          action: 'role.revoke',
          metadata: {
            roleId,
            roleName: role.name,
            scope: 'platform',
            privileged: true,
            reason: 'Someone else registered this address first',
          },
        });
      }
      await this.audit.recordIn(tx, {
        ...target,
        action: 'user.provisioning.cancelled',
        metadata: { result: 'cancelled', reason: 'address_taken' },
      });
    });
  }

  private async recordFailure(userId: string, step: ProvisioningError): Promise<void> {
    try {
      const { attempts } = await this.admin.userProvisioningJob.update({
        where: { userId },
        data: { attempts: { increment: 1 }, lastError: step },
      });
      const wait = Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), LONGEST_RETRY_MS);
      await this.save(userId, {
        nextAttemptAt: attempts < MAX_ATTEMPTS ? new Date(Date.now() + wait) : null,
      });
      // The first failure and the last; the steps between say nothing new.
      if (attempts === 1 || attempts === MAX_ATTEMPTS) {
        await this.audit.record({
          action: 'user.provisioning.failed',
          targetType: 'user',
          targetId: userId,
          metadata: { result: 'failed', step, attempts, willRetry: attempts < MAX_ATTEMPTS },
        });
      }
    } catch {
      // Still pending with its original next attempt, so the sweep finds it.
      this.logger.error({ event: 'user.provisioning.not_recorded', userId });
    }
  }

  private async assertMayCreate(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    roleName: string,
  ): Promise<void> {
    const actorRoles = await this.authority.activeRoles(tx, actorUserId);
    if (!canGrant('platform', actorRoles, roleName)) {
      throw new ForbiddenException(
        `Your role does not allow you to grant or revoke "${roleName}".`,
      );
    }
  }

  private async assertUnknownInVcs(tx: Prisma.TransactionClient, email: string): Promise<void> {
    const existing = await tx.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existing) throw new ConflictException(existing.deletedAt ? EXISTS_DELETED : EXISTS);
  }

  private find(userId: string): Promise<Job | null> {
    return this.admin.userProvisioningJob.findUnique({
      where: { userId },
      include: { user: true, role: true },
    });
  }

  private async save(
    userId: string,
    data: Prisma.UserProvisioningJobUncheckedUpdateInput,
  ): Promise<void> {
    await this.admin.userProvisioningJob.update({ where: { userId }, data });
  }
}

const EXISTS =
  'This address already has a VCS account. Assign the role to the existing account instead.';
const EXISTS_DELETED =
  'This address belongs to a deleted VCS account. A Super Admin can restore it.';

const toState = (job: Job): ProvisioningState => ({
  userId: job.userId,
  status: job.status,
  roleName: job.role.name,
  notes: job.notes,
  identityCreatedAt: job.identityCreatedAt,
  roleAssignedAt: job.roleAssignedAt,
  emailSentAt: job.emailSentAt,
  lastError: job.lastError as ProvisioningError | null,
  attempts: job.attempts,
  nextAttemptAt: job.nextAttemptAt,
  createdAt: job.createdAt,
});
