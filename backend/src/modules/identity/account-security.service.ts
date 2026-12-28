import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { AuditService } from '../audit/audit.service';
import { KeycloakProvisioningService, RESET_LINK_SECONDS } from './keycloak-provisioning.service';
import { UsersService } from './users.service';

export interface AccountSession {
  ipAddress: string | null;
  startedAt: string | null;
  lastAccessAt: string | null;
  applications: string[];
  current: boolean;
}

export interface AccountSecurity {
  /** False until the backend has its Keycloak client; the two values below are then unknown, not empty. */
  connected: boolean;
  sessions: AccountSession[] | null;
  passwordSetAt: string | null;
}

/**
 * Passwords and sessions as Keycloak reports them. VCS keeps no copy of
 * either: with Keycloak unreachable this fails (503) rather than showing
 * something that may be untrue. No method accepts or returns a password.
 */
@Injectable()
export class AccountSecurityService {
  private readonly returnUrl: string;

  constructor(
    config: ConfigService,
    private readonly admin: AdminPrismaService,
    private readonly audit: AuditService,
    private readonly keycloak: KeycloakProvisioningService,
    private readonly users: UsersService,
  ) {
    this.returnUrl = `${(config.get<string>('app.corsOrigin') ?? '').replace(/\/+$/, '')}/`;
  }

  async overview(userId: string, currentSessionId?: string): Promise<AccountSecurity> {
    const user = await this.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found.');
    if (!this.keycloak.enabled) return { connected: false, sessions: null, passwordSetAt: null };
    if (!user.authProviderId) return { connected: true, sessions: [], passwordSetAt: null };
    const [sessions, passwordSetAt] = await Promise.all([
      this.keycloak.sessions(user.authProviderId),
      this.keycloak.passwordSetAt(user.authProviderId),
    ]);
    return {
      connected: true,
      passwordSetAt: passwordSetAt?.toISOString() ?? null,
      // The session id itself stays here; nobody needs it to read the list.
      sessions: sessions.map(({ id, ...session }) => ({
        ...session,
        current: id === currentSessionId,
      })),
    };
  }

  /** The person and the outcome are recorded; the link exists only in Keycloak and the email. */
  async emailPasswordReset(actorUserId: string, userId: string): Promise<void> {
    const entry = {
      actorUserId,
      action: 'user.password.reset',
      targetType: 'user',
      targetId: userId,
    };
    const subject = await this.audit.recordingRefusal(entry, () =>
      this.admin.$transaction(async (tx) => {
        await this.users.assertCanManageAccount(tx, actorUserId, userId);
        const target = await tx.user.findUnique({ where: { id: userId } });
        if (!target || target.deletedAt) throw new NotFoundException('User not found.');
        if (target.status !== 'active' || !target.authProviderId) {
          throw new ConflictException(
            'A reset link can only be sent to an active account that has signed in before.',
          );
        }
        return target.authProviderId;
      }),
    );
    if (!this.keycloak.enabled) {
      throw new ServiceUnavailableException('VCS is not connected to Keycloak administration.');
    }
    try {
      await this.keycloak.emailPasswordReset(subject, this.returnUrl);
    } catch (error) {
      await this.audit.record({ ...entry, metadata: { result: 'failed' } });
      throw error;
    }
    await this.audit.record({
      ...entry,
      metadata: { result: 'sent', linkValidSeconds: RESET_LINK_SECONDS },
    });
  }

  /**
   * Called when the person returns from Keycloak's password page. The
   * browser's word is not enough: an entry is written only when Keycloak
   * reports a password newer than the last one recorded.
   */
  async recordPasswordChange(userId: string): Promise<{ passwordSetAt: string | null }> {
    const { passwordSetAt } = await this.overview(userId);
    const recent =
      passwordSetAt !== null && Date.now() - Date.parse(passwordSetAt) < RECENT_CHANGE_MS;
    if (recent) {
      await this.admin.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`vcs:password:${userId}`}, 0))`;
        const known = await tx.auditLog.findFirst({
          where: {
            targetType: 'user',
            targetId: userId,
            action: 'user.password.changed',
            metadata: { path: ['passwordSetAt'], equals: passwordSetAt },
          },
        });
        if (known) return;
        await this.audit.recordIn(tx, {
          actorUserId: userId,
          action: 'user.password.changed',
          targetType: 'user',
          targetId: userId,
          metadata: { result: 'success', source: 'identity_provider', passwordSetAt },
        });
      });
    }
    return { passwordSetAt };
  }
}

const RECENT_CHANGE_MS = 15 * 60_000;
