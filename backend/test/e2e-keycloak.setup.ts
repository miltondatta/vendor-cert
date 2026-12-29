import { PrismaClient } from '@prisma/client';
import { resolveKeycloakAuthorization } from '../src/auth/keycloak-role-resolver';
import { TokenVerifierService } from '../src/auth/token-verifier.service';
import {
  keycloakTarget,
  tenantScope,
  type KeycloakTarget,
} from '../src/common/security/keycloak-target';
import { KeycloakProvisioningService } from '../src/modules/identity/keycloak-provisioning.service';

/**
 * Runs the ordinary e2e suites with AUTHORIZATION_SOURCE=keycloak:
 *
 *   npm run test:e2e:keycloak
 *
 * The suites give people roles by writing `user_roles`, so this stands in
 * for a Keycloak in which every one of those roles has been provisioned:
 * tokens carry them as claims, in Keycloak's own format and through the
 * real claim resolver. It shows that the application works in this mode.
 * That roles missing from the token are refused is proven elsewhere
 * (authorization-guards.spec.ts, identity-security.spec.ts).
 */
if (process.env.E2E_KEYCLOAK === '1') {
  process.env.AUTHORIZATION_SOURCE = 'keycloak';
  process.env.KEYCLOAK_PROVISIONING_CLIENT_ID = 'test-only';
  process.env.KEYCLOAK_PROVISIONING_CLIENT_SECRET = 'test-only';

  let db: PrismaClient | undefined;
  const targetsOf = async (subject: string): Promise<KeycloakTarget[]> => {
    db ??= new PrismaClient({ datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } } });
    const rows = await db.userRole.findMany({
      where: { user: { authProviderId: subject }, status: 'active' },
      include: { role: true },
    });
    return rows.flatMap(({ academyId, corporateId, role }) => {
      if (role.scope === 'candidate') return [];
      const tenant = { academyId: academyId ?? undefined, corporateId: corporateId ?? undefined };
      const target =
        tenantScope(tenant) === role.scope ? keycloakTarget(tenant, role.name) : undefined;
      return target ? [target] : [];
    });
  };

  const verify = TokenVerifierService.prototype.verify;
  TokenVerifierService.prototype.verify = async function (token) {
    const identity = await verify.call(this, token);
    const targets = await targetsOf(identity.sub);
    const audience = process.env.KEYCLOAK_CLIENT_ID;
    const claims = {
      ...identity.raw,
      aud: audience,
      // Candidate is a default role of the realm, so even a first token has it.
      realm_access: {
        roles: ['Candidate', ...targets.flatMap((t) => ('realmRole' in t ? [t.realmRole] : []))],
      },
      vcs_groups: targets.flatMap((t) => ('groupPath' in t ? [t.groupPath] : [])),
    };
    return { ...identity, authorization: resolveKeycloakAuthorization(claims, audience) };
  };

  // Never the real Keycloak, whatever the environment points at.
  Object.assign(KeycloakProvisioningService.prototype, {
    holds: async (subject: string, target: KeycloakTarget) =>
      (await targetsOf(subject)).some((held) => JSON.stringify(held) === JSON.stringify(target)),
    groupPaths: async (subject: string) =>
      (await targetsOf(subject)).flatMap((t) => ('groupPath' in t ? [t.groupPath] : [])),
    isEnabled: async () => true,
    ensure: async () => undefined,
    remove: async () => undefined,
    setEnabled: async () => undefined,
    endSessions: async () => undefined,
    setName: async () => undefined,
    sessions: async () => [],
    passwordSetAt: async () => null,
    emailPasswordReset: async () => undefined,
    realmRoleNames: async () => new Set(),
    findIdentity: async () => null,
    createIdentity: async ({ email }: { email: string }) => `kc-${email}`,
    emailAccountSetup: async () => undefined,
  });
}
