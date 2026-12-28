import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { KeycloakAdminClient } from './admin-client';

export const ACCESS_TOKEN_SECONDS = 300;
export const PROVISIONING_ROLE = 'manage-users';

/** No browser, password or public sign-in: the backend's own service account and nothing else. */
export const provisioningClient = (clientId: string) => ({
  clientId,
  name: 'VCS backend provisioning',
  description:
    'Role assignment, names, account enable/disable, sessions and reset emails for the VCS backend.',
  protocol: 'openid-connect',
  publicClient: false,
  serviceAccountsEnabled: true,
  standardFlowEnabled: false,
  implicitFlowEnabled: false,
  directAccessGrantsEnabled: false,
  fullScopeAllowed: true,
  redirectUris: [],
  webOrigins: [],
});

export type ProvisioningAction = 'create_client' | 'grant_role' | 'set_token_lifetime';

export async function planProvisioning(
  keycloak: KeycloakAdminClient,
  clientId: string,
): Promise<{ actions: ProvisioningAction[]; conflicts: string[]; lifespan: number }> {
  const actions: ProvisioningAction[] = [];
  const conflicts: string[] = [];
  if (!(await keycloak.clientExists(clientId))) {
    actions.push('create_client', 'grant_role');
  } else {
    const roles = await keycloak.serviceAccountRoles(clientId);
    if (!roles.includes(PROVISIONING_ROLE)) actions.push('grant_role');
    const extra = roles.filter((role) => role !== PROVISIONING_ROLE);
    if (extra.length > 0) conflicts.push(`${clientId} also holds ${extra.join(', ')}`);
  }
  const lifespan = await keycloak.accessTokenLifespan();
  if (lifespan > ACCESS_TOKEN_SECONDS) actions.push('set_token_lifetime');
  return { actions, conflicts, lifespan };
}

export async function applyProvisioning(
  keycloak: KeycloakAdminClient,
  clientId: string,
  actions: ProvisioningAction[],
): Promise<void> {
  for (const action of actions) {
    if (action === 'create_client')
      await keycloak.createServiceClient(provisioningClient(clientId));
    if (action === 'grant_role')
      await keycloak.grantServiceAccountRole(clientId, PROVISIONING_ROLE);
    if (action === 'set_token_lifetime')
      await keycloak.setAccessTokenLifespan(ACCESS_TOKEN_SECONDS);
    console.log(`  done  ${action}`);
  }
}

/** Adds or replaces only the two provisioning lines. */
export function writeCredentials(file: string, clientId: string, secret: string): void {
  const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  const kept = current
    .split(/\r?\n/)
    .filter((line) => !/^KEYCLOAK_PROVISIONING_CLIENT_/.test(line));
  while (kept.length > 0 && kept[kept.length - 1] === '') kept.pop();
  const added = [
    `KEYCLOAK_PROVISIONING_CLIENT_ID=${clientId}`,
    `KEYCLOAK_PROVISIONING_CLIENT_SECRET=${secret}`,
  ];
  writeFileSync(file, [...kept, ...added, ''].join(eol), { mode: 0o600 });
}
