import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PrismaClient } from '@prisma/client';
import type { KeycloakTarget } from '../../src/common/security/keycloak-target';
import { PermissionResolutionService } from '../../src/auth/permission-resolution.service';
import { PermissionsService } from '../../src/auth/permissions.service';
import type { AuditService } from '../../src/modules/audit/audit.service';
import { AccountLifecycleService } from '../../src/modules/identity/account-lifecycle.service';
import { AccountSecurityService } from '../../src/modules/identity/account-security.service';
import { AssignmentAuthorityService } from '../../src/modules/identity/assignment-authority.service';
import type { IdentitySyncJobData } from '../../src/modules/identity/identity-sync.constants';
import { IdentitySyncService } from '../../src/modules/identity/identity-sync.service';
import { InvitationsService } from '../../src/modules/identity/invitations.service';
import {
  type KeycloakSession,
  KeycloakProvisioningService,
} from '../../src/modules/identity/keycloak-provisioning.service';
import { RoleAssignmentService } from '../../src/modules/identity/role-assignment.service';
import { UserProvisioningService } from '../../src/modules/identity/user-provisioning.service';
import { UsersService } from '../../src/modules/identity/users.service';
import type { AdminPrismaService } from '../../src/prisma/admin-prisma.service';
import type { TenantContextService } from '../../src/prisma/tenant-context.service';

/** Holds in memory what KeycloakProvisioningService would change. `failing` makes every call fail, like an outage. */
export class FakeKeycloak {
  enabled = true;
  failing = false;
  /** Reads still work, changes do not. */
  failingWrites = false;
  readonly held = new Map<string, Set<string>>();
  readonly disabled = new Set<string>();
  readonly loggedOut: string[] = [];
  readonly names = new Map<string, { firstName?: string; lastName?: string }>();
  readonly resetEmails: { subject: string; redirectUri: string }[] = [];
  readonly activeSessions = new Map<string, KeycloakSession[]>();
  passwordDate: Date | null = null;
  /** Accounts by address. */
  readonly identities = new Map<string, { id: string; claimed: boolean }>();
  readonly setupEmails: { subject: string; rolesThen: string[] }[] = [];
  failingEmail = false;
  /** Creates the account, but the answer never arrives. */
  losingAnswers = false;

  private name = (target: KeycloakTarget): string =>
    'realmRole' in target ? target.realmRole : target.groupPath;
  private of(subject: string): Set<string> {
    if (this.failing) throw new ServiceUnavailableException('Keycloak is unreachable');
    const held = this.held.get(subject) ?? new Set<string>();
    this.held.set(subject, held);
    return held;
  }
  private change(subject: string): Set<string> {
    if (this.failingWrites) throw new Error('Keycloak refused the change');
    return this.of(subject);
  }
  async holds(subject: string, target: KeycloakTarget) {
    return this.of(subject).has(this.name(target));
  }
  async ensure(subject: string, target: KeycloakTarget) {
    this.change(subject).add(this.name(target));
  }
  async remove(subject: string, target: KeycloakTarget) {
    this.change(subject).delete(this.name(target));
  }
  async groupPaths(subject: string) {
    return [...this.of(subject)].filter((name) => name.startsWith('/'));
  }
  async isEnabled(subject: string) {
    this.of(subject);
    return !this.disabled.has(subject);
  }
  async setEnabled(subject: string, enabled: boolean) {
    this.change(subject);
    if (enabled) this.disabled.delete(subject);
    else this.disabled.add(subject);
  }
  async endSessions(subject: string) {
    this.change(subject);
    this.loggedOut.push(subject);
    this.activeSessions.delete(subject);
  }
  async setName(subject: string, name: { firstName?: string; lastName?: string }) {
    this.change(subject);
    this.names.set(subject, name);
  }
  async sessions(subject: string) {
    this.of(subject);
    return this.activeSessions.get(subject) ?? [];
  }
  async passwordSetAt(subject: string) {
    this.of(subject);
    return this.passwordDate;
  }
  async realmRoleNames() {
    this.of('');
    return new Set(['Super Admin', 'Platform Admin', 'Candidate']);
  }
  async findIdentity(email: string) {
    this.of('');
    return this.identities.get(email) ?? null;
  }
  async createIdentity({ email }: { email: string }) {
    this.change('');
    if (this.identities.has(email)) return null;
    this.identities.set(email, { id: `kc-${email}`, claimed: false });
    if (this.losingAnswers) throw new Error('Connection reset');
    return `kc-${email}`;
  }
  async emailAccountSetup(subject: string) {
    if (this.failingEmail) throw new Error('Mail server refused');
    this.setupEmails.push({ subject, rolesThen: [...this.change(subject)] });
  }
  async emailPasswordReset(subject: string, redirectUri: string) {
    this.change(subject);
    this.resetEmails.push({ subject, redirectUri });
  }
}

/** The real identity services over a real database. Only Keycloak and the queue are stand-ins. */
export function identityServices(
  admin: AdminPrismaService,
  tenantContext: TenantContextService,
  audit: AuditService,
  source: 'database' | 'keycloak' = 'database',
) {
  const config = new ConfigService({
    app: { corsOrigin: 'http://web.test' },
    auth: { authorizationSource: source },
  });
  const keycloak = new FakeKeycloak();
  keycloak.enabled = source === 'keycloak';
  const port = keycloak as unknown as KeycloakProvisioningService;
  const queued: IdentitySyncJobData[] = [];
  const queue = { add: async (_name: string, data: IdentitySyncJobData) => queued.push(data) };

  const authority = new AssignmentAuthorityService(config, port);
  const sync = new IdentitySyncService(admin, port, audit, queue as never);
  const invitations = new InvitationsService(admin, authority, audit, sync, port);
  const users = new UsersService(admin, audit, authority, invitations, sync);
  return {
    keycloak,
    queued,
    authority,
    sync,
    invitations,
    users,
    lifecycle: new AccountLifecycleService(admin, audit, authority, sync),
    security: new AccountSecurityService(config, admin, audit, port, users),
    provisioning: new UserProvisioningService(config, admin, audit, authority, port, sync),
    roleAssignment: new RoleAssignmentService(admin, tenantContext, audit, authority, sync, port),
    permissions: new PermissionsService(tenantContext, new PermissionResolutionService(), config),
  };
}

export async function systemRoleId(
  db: PrismaClient,
  scope: 'platform' | 'academy' | 'corporate',
  name: string,
): Promise<string> {
  const role = await db.role.findFirstOrThrow({
    where: { scope, name, type: 'system', academyId: null, corporateId: null },
  });
  return role.id;
}
