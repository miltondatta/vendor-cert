/**
 * One-time (or rerun-safe) provisioning of the `vendor-cert` Keycloak
 * realm and its two OIDC clients, via the Keycloak Admin REST API.
 *
 * Why this exists: Milestone 03 built the backend to validate
 * Keycloak-issued JWTs (`src/auth/token-verifier.service.ts`,
 * `jwks-resolver.ts`) and the frontend's authentication rework
 * (Authentication Audit, Part C) adds a real browser-side OIDC
 * Authorization Code + PKCE flow — but nothing had ever actually created
 * the realm/clients in a running Keycloak server. This script is that
 * missing provisioning step, written the same way
 * `bootstrap-db-roles.ts`/`bootstrap-super-admin.ts` are: a controlled,
 * explicit administrative operation, run manually, that never stores or
 * invents a credential.
 *
 * It creates/updates, idempotently (GET-then-PUT-or-POST, safe to rerun):
 *   - Realm `vendor-cert`: self-registration, email verification and
 *     password reset enabled; a password policy; brute-force protection
 *     (SECURITY_REQUIREMENTS.md §1's "lockout after repeated failures");
 *     a 15-minute access-token lifespan (BACKEND_ARCHITECTURE.md §5); the
 *     realm's own outbound SMTP pointed at this project's existing dev
 *     mail catcher (SMTP_HOST/SMTP_PORT from .env) so registration/
 *     verification/reset emails are actually deliverable in dev.
 *   - Client `vendor-cert-api`: confidential, no browser flow — the
 *     backend's own server-to-server client (AuthController's logout
 *     proxy, Milestone 03 §5). Its secret is set to this project's
 *     already-configured KEYCLOAK_CLIENT_SECRET (read from .env, never
 *     printed, never generated here) so the backend's existing config
 *     works unchanged.
 *   - Client `vendor-cert-web`: public, PKCE (S256) required, standard
 *     flow only (no direct access grants, no implicit flow) — the
 *     frontend's own client. Gets one protocol mapper so its access
 *     tokens carry `vendor-cert-api` in their `aud` claim, satisfying
 *     TokenVerifierService's existing audience check without any backend
 *     code change.
 *
 * Usage:
 *   KEYCLOAK_ADMIN_USER=admin KEYCLOAK_ADMIN_PASSWORD=*** \
 *     npm run keycloak:provision
 *
 * Reads KEYCLOAK_URL / KEYCLOAK_REALM / KEYCLOAK_CLIENT_ID /
 * KEYCLOAK_CLIENT_SECRET from the repository-root .env (same
 * envFilePath precedence as app.module.ts: `.env` then `../.env`).
 * Reads the frontend's web client id from WEB_ORIGIN / KEYCLOAK_WEB_CLIENT_ID
 * / KEYCLOAK_WEB_REDIRECT_URIS if present, else sensible dev defaults.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnv(): void {
  for (const candidate of [resolve(__dirname, '../.env'), resolve(__dirname, '../../.env')]) {
    if (!existsSync(candidate)) continue;
    const content = readFileSync(candidate, 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}
loadEnv();

const KEYCLOAK_URL = requireEnv('KEYCLOAK_URL');
const REALM = requireEnv('KEYCLOAK_REALM');
const API_CLIENT_ID = requireEnv('KEYCLOAK_CLIENT_ID');
const API_CLIENT_SECRET = requireEnv('KEYCLOAK_CLIENT_SECRET');
const WEB_CLIENT_ID = process.env.KEYCLOAK_WEB_CLIENT_ID ?? 'vendor-cert-web';
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = process.env.SMTP_PORT;
const SMTP_FROM = process.env.SMTP_FROM;

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`${key} is not set — load it from the repository-root .env first.`);
  }
  return value;
}

interface AdminContext {
  token: string;
}

async function getAdminToken(): Promise<AdminContext> {
  const adminUser = process.env.KEYCLOAK_ADMIN_USER;
  const adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD;
  if (!adminUser || !adminPassword) {
    throw new Error(
      'Set KEYCLOAK_ADMIN_USER and KEYCLOAK_ADMIN_PASSWORD in the environment before running this script. Never hardcode them.',
    );
  }
  const res = await fetch(`${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: adminUser,
      password: adminPassword,
    }),
  });
  if (!res.ok) {
    throw new Error(`Keycloak admin authentication failed: ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { access_token: string };
  return { token: body.access_token };
}

async function adminFetch(
  ctx: AdminContext,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const res = await fetch(`${KEYCLOAK_URL}/admin${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${ctx.token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  return res;
}

async function ensureRealm(ctx: AdminContext): Promise<void> {
  const realmRepresentation: Record<string, unknown> = {
    realm: REALM,
    enabled: true,
    registrationAllowed: true,
    registrationEmailAsUsername: true,
    duplicateEmailsAllowed: false,
    loginWithEmailAllowed: true,
    verifyEmail: true,
    resetPasswordAllowed: true,
    editUsernameAllowed: false,
    bruteForceProtected: true,
    failureFactor: 10,
    waitIncrementSeconds: 900,
    maxFailureWaitSeconds: 900,
    passwordPolicy:
      'length(10) and upperCase(1) and lowerCase(1) and digits(1) and specialChars(1) and notUsername(undefined)',
    accessTokenLifespan: 900,
    ssoSessionIdleTimeout: 1800,
    ssoSessionMaxLifespan: 36000,
    ...(SMTP_HOST
      ? {
          smtpServer: {
            host: SMTP_HOST,
            port: SMTP_PORT ?? '1025',
            from: SMTP_FROM ?? 'no-reply@vendor-cert.local',
            fromDisplayName: 'Vendor Certification Platform',
            auth: 'false',
            ssl: 'false',
            starttls: 'false',
          },
        }
      : {}),
  };

  const existing = await adminFetch(ctx, `/realms/${REALM}`);
  if (existing.status === 404) {
    const created = await adminFetch(ctx, '/realms', {
      method: 'POST',
      body: JSON.stringify(realmRepresentation),
    });
    if (!created.ok) {
      throw new Error(`Failed to create realm: ${created.status} ${await created.text()}`);
    }
    console.log(`Realm '${REALM}' created.`);
    return;
  }
  if (!existing.ok) {
    throw new Error(`Failed to read realm: ${existing.status} ${await existing.text()}`);
  }
  const updated = await adminFetch(ctx, `/realms/${REALM}`, {
    method: 'PUT',
    body: JSON.stringify(realmRepresentation),
  });
  if (!updated.ok) {
    throw new Error(`Failed to update realm: ${updated.status} ${await updated.text()}`);
  }
  console.log(`Realm '${REALM}' already existed — settings reconciled.`);
}

async function findClient(ctx: AdminContext, clientId: string): Promise<{ id: string } | null> {
  const res = await adminFetch(
    ctx,
    `/realms/${REALM}/clients?clientId=${encodeURIComponent(clientId)}`,
  );
  if (!res.ok) {
    throw new Error(`Failed to list clients: ${res.status} ${await res.text()}`);
  }
  const clients = (await res.json()) as { id: string }[];
  return clients[0] ?? null;
}

async function ensureApiClient(ctx: AdminContext): Promise<void> {
  const representation = {
    clientId: API_CLIENT_ID,
    enabled: true,
    publicClient: false,
    protocol: 'openid-connect',
    standardFlowEnabled: false,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: false,
    secret: API_CLIENT_SECRET,
  };

  const existing = await findClient(ctx, API_CLIENT_ID);
  if (!existing) {
    const created = await adminFetch(ctx, `/realms/${REALM}/clients`, {
      method: 'POST',
      body: JSON.stringify(representation),
    });
    if (!created.ok) {
      throw new Error(`Failed to create client '${API_CLIENT_ID}': ${created.status} ${await created.text()}`);
    }
    console.log(`Client '${API_CLIENT_ID}' created (confidential, secret set from .env).`);
    return;
  }
  const updated = await adminFetch(ctx, `/realms/${REALM}/clients/${existing.id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...representation, id: existing.id }),
  });
  if (!updated.ok) {
    throw new Error(`Failed to update client '${API_CLIENT_ID}': ${updated.status} ${await updated.text()}`);
  }
  console.log(`Client '${API_CLIENT_ID}' already existed — settings and secret reconciled.`);
}

async function ensureWebClient(ctx: AdminContext): Promise<void> {
  const representation = {
    clientId: WEB_CLIENT_ID,
    enabled: true,
    publicClient: true,
    protocol: 'openid-connect',
    standardFlowEnabled: true,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: false,
    redirectUris: [`${WEB_ORIGIN}/*`],
    webOrigins: [WEB_ORIGIN],
    attributes: {
      'pkce.code.challenge.method': 'S256',
      'post.logout.redirect.uris': `${WEB_ORIGIN}/*`,
    },
  };

  let clientDbId: string;
  const existing = await findClient(ctx, WEB_CLIENT_ID);
  if (!existing) {
    const created = await adminFetch(ctx, `/realms/${REALM}/clients`, {
      method: 'POST',
      body: JSON.stringify(representation),
    });
    if (!created.ok) {
      throw new Error(`Failed to create client '${WEB_CLIENT_ID}': ${created.status} ${await created.text()}`);
    }
    console.log(`Client '${WEB_CLIENT_ID}' created (public, PKCE required).`);
    const found = await findClient(ctx, WEB_CLIENT_ID);
    if (!found) throw new Error('Client was created but could not be re-fetched.');
    clientDbId = found.id;
  } else {
    const updated = await adminFetch(ctx, `/realms/${REALM}/clients/${existing.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...representation, id: existing.id }),
    });
    if (!updated.ok) {
      throw new Error(`Failed to update client '${WEB_CLIENT_ID}': ${updated.status} ${await updated.text()}`);
    }
    console.log(`Client '${WEB_CLIENT_ID}' already existed — settings reconciled.`);
    clientDbId = existing.id;
  }

  await ensureAudienceMapper(ctx, clientDbId);
}

async function ensureAudienceMapper(ctx: AdminContext, clientDbId: string): Promise<void> {
  const mapperName = `audience-${API_CLIENT_ID}`;
  const res = await adminFetch(
    ctx,
    `/realms/${REALM}/clients/${clientDbId}/protocol-mappers/models`,
  );
  if (!res.ok) {
    throw new Error(`Failed to list protocol mappers: ${res.status} ${await res.text()}`);
  }
  const mappers = (await res.json()) as { id: string; name: string }[];
  if (mappers.some((m) => m.name === mapperName)) {
    console.log(`Audience mapper '${mapperName}' already present on '${WEB_CLIENT_ID}'.`);
    return;
  }
  const created = await adminFetch(
    ctx,
    `/realms/${REALM}/clients/${clientDbId}/protocol-mappers/models`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: mapperName,
        protocol: 'openid-connect',
        protocolMapper: 'oidc-audience-mapper',
        consentRequired: false,
        config: {
          'included.client.audience': API_CLIENT_ID,
          'id.token.claim': 'false',
          'access.token.claim': 'true',
        },
      }),
    },
  );
  if (!created.ok) {
    throw new Error(`Failed to create audience mapper: ${created.status} ${await created.text()}`);
  }
  console.log(`Audience mapper added to '${WEB_CLIENT_ID}' (access tokens now carry aud including '${API_CLIENT_ID}').`);
}

async function main(): Promise<void> {
  console.log(`Provisioning realm '${REALM}' at ${KEYCLOAK_URL} ...`);
  const ctx = await getAdminToken();
  await ensureRealm(ctx);
  await ensureApiClient(ctx);
  await ensureWebClient(ctx);
  console.log('Done. The backend\'s existing .env values work unchanged.');
  console.log(
    `Add to the frontend build (root .env): VITE_KEYCLOAK_URL=${KEYCLOAK_URL}, VITE_KEYCLOAK_REALM=${REALM}, VITE_KEYCLOAK_CLIENT_ID=${WEB_CLIENT_ID}, VITE_API_BASE_URL=http://localhost:3001/api/v1`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
