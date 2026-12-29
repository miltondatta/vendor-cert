import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { KeycloakTarget } from '../../common/security/keycloak-target';
import { INVITATION_TTL_MS } from './invitation.constants';

const TIMEOUT_MS = 3000;
const EMAIL_TIMEOUT_MS = 15_000;
const PAGE = 100;
export const RESET_LINK_SECONDS = 3600;
export const SETUP_LINK_SECONDS = INVITATION_TTL_MS / 1000;
const ACCOUNT_SETUP = ['VERIFY_EMAIL', 'UPDATE_PASSWORD'];

export interface KeycloakIdentity {
  id: string;
  /** Someone has already set a password or proven the address, so this is a person's own account. */
  claimed: boolean;
}

export interface KeycloakSession {
  id: string;
  ipAddress: string | null;
  startedAt: string | null;
  lastAccessAt: string | null;
  /** Client ids the session has signed in to. */
  applications: string[];
}

interface Named {
  id: string;
  name: string;
}

/**
 * The only code that changes anything in Keycloak at runtime. Signs in as a
 * separate service-account client and offers just these operations: read,
 * add and remove a role assignment, find or create an account without a
 * password, enable or disable it, update its name, list and end its sessions,
 * ask Keycloak to email an account-setup or password-reset link, and read
 * when the password was last set. There is deliberately no
 * generic request method, no user deletion and no way to read or set a
 * password, because the underlying Keycloak
 * permission (`manage-users`, the only one its client holds) would allow
 * all of them. Roles are looked up through the user for that reason:
 * reading the realm's role list would need a second permission.
 *
 * Disabled until both KEYCLOAK_PROVISIONING_* settings exist. Every failure
 * surfaces as 503, never as an empty answer.
 */
@Injectable()
export class KeycloakProvisioningService {
  private readonly baseUrl?: string;
  private readonly realm?: string;
  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private readonly webClientId?: string;
  private token?: { value: string; expiresAt: number };

  constructor(config: ConfigService) {
    this.baseUrl = config.get<string>('keycloak.url')?.replace(/\/+$/, '');
    this.realm = config.get<string>('keycloak.realm');
    this.clientId = config.get<string>('keycloak.provisioningClientId');
    this.clientSecret = config.get<string>('keycloak.provisioningClientSecret');
    this.webClientId = config.get<string>('keycloak.webClientId');
  }

  get enabled(): boolean {
    return Boolean(this.baseUrl && this.realm && this.clientId && this.clientSecret);
  }

  async holds(subject: string, target: KeycloakTarget): Promise<boolean> {
    const user = encodeURIComponent(subject);
    if ('realmRole' in target) {
      const roles = await this.json<Named[]>('GET', `/users/${user}/role-mappings/realm`);
      return roles.some(({ name }) => name === target.realmRole);
    }
    return (await this.groupPaths(subject)).includes(target.groupPath);
  }

  /** Every group the account belongs to, by full path. */
  async groupPaths(subject: string): Promise<string[]> {
    const paths: string[] = [];
    for (let first = 0; ; first += PAGE) {
      const groups = await this.json<{ path: string }[]>(
        'GET',
        `/users/${encodeURIComponent(subject)}/groups?first=${first}&max=${PAGE}`,
      );
      paths.push(...groups.map(({ path }) => path));
      if (groups.length < PAGE) return paths;
    }
  }

  async ensure(subject: string, target: KeycloakTarget): Promise<void> {
    const user = encodeURIComponent(subject);
    if ('realmRole' in target) {
      if (await this.holds(subject, target)) return;
      const assignable = await this.json<Named[]>(
        'GET',
        `/users/${user}/role-mappings/realm/available`,
      );
      const role = assignable.find(({ name }) => name === target.realmRole);
      if (!role) throw unavailable();
      await this.send('POST', `/users/${user}/role-mappings/realm`, [role]);
    } else {
      const groupId = await this.ensureGroup(target.groupPath);
      await this.send('PUT', `/users/${user}/groups/${groupId}`);
    }
  }

  async remove(subject: string, target: KeycloakTarget): Promise<void> {
    const user = encodeURIComponent(subject);
    if ('realmRole' in target) {
      const held = await this.json<Named[]>('GET', `/users/${user}/role-mappings/realm`);
      const role = held.find(({ name }) => name === target.realmRole);
      if (role) await this.send('DELETE', `/users/${user}/role-mappings/realm`, [role], [404]);
    } else {
      const group = await this.group(target.groupPath);
      if (group) await this.send('DELETE', `/users/${user}/groups/${group.id}`, undefined, [404]);
    }
  }

  /**
   * The names of every realm role, as seen through one account: the roles
   * it holds plus those it could be given.
   */
  async realmRoleNames(subject: string): Promise<Set<string>> {
    const mappings = `/users/${encodeURIComponent(subject)}/role-mappings/realm`;
    const [held, available] = await Promise.all([
      this.json<Named[]>('GET', mappings),
      this.json<Named[]>('GET', `${mappings}/available`),
    ]);
    return new Set([...held, ...available].map(({ name }) => name));
  }

  /** By exact address, as email or as username: Keycloak refuses a second account for either. */
  async findIdentity(email: string): Promise<KeycloakIdentity | null> {
    for (const field of ['email', 'username']) {
      const query = new URLSearchParams({ [field]: email, exact: 'true' });
      const [user] = await this.json<{ id: string; emailVerified?: boolean }[]>(
        'GET',
        `/users?${query}`,
      );
      if (user) {
        const claimed = user.emailVerified === true || (await this.passwordSetAt(user.id)) !== null;
        return { id: user.id, claimed };
      }
    }
    return null;
  }

  /**
   * Without a password: the person proves the address and chooses one
   * through the emailed link. Null when Keycloak already has the address.
   */
  async createIdentity(person: {
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<string | null> {
    const response = await this.send(
      'POST',
      '/users',
      {
        ...person,
        username: person.email,
        enabled: true,
        emailVerified: false,
        requiredActions: ACCOUNT_SETUP,
      },
      [409],
    );
    if (response.status === 409) return null;
    const id = response.headers.get('location')?.split('/').pop();
    if (!id) throw unavailable();
    return id;
  }

  async isEnabled(subject: string): Promise<boolean> {
    const response = await this.send(
      'GET',
      `/users/${encodeURIComponent(subject)}`,
      undefined,
      [404],
    );
    return response.ok && ((await response.json()) as { enabled?: boolean }).enabled === true;
  }

  setEnabled(subject: string, enabled: boolean): Promise<void> {
    return this.update(subject, { enabled });
  }

  setName(subject: string, name: { firstName?: string; lastName?: string }): Promise<void> {
    return this.update(subject, name);
  }

  async sessions(subject: string): Promise<KeycloakSession[]> {
    const rows = await this.json<
      {
        id: string;
        ipAddress?: string;
        start?: number;
        lastAccess?: number;
        clients?: Record<string, string>;
      }[]
    >('GET', `/users/${encodeURIComponent(subject)}/sessions`);
    const time = (ms?: number): string | null => (ms ? new Date(ms).toISOString() : null);
    return rows.map((row) => ({
      id: row.id,
      ipAddress: row.ipAddress ?? null,
      startedAt: time(row.start),
      lastAccessAt: time(row.lastAccess),
      applications: Object.values(row.clients ?? {}),
    }));
  }

  /** Only the date is read; Keycloak never returns the password or its hash here. */
  async passwordSetAt(subject: string): Promise<Date | null> {
    const credentials = await this.json<{ type: string; createdDate?: number }[]>(
      'GET',
      `/users/${encodeURIComponent(subject)}/credentials`,
    );
    const created = credentials.find(({ type }) => type === 'password')?.createdDate;
    return created ? new Date(created) : null;
  }

  /** Keycloak writes and emails the link itself; VCS never sees it. */
  emailPasswordReset(subject: string, redirectUri: string): Promise<void> {
    return this.emailActions(subject, ['UPDATE_PASSWORD'], redirectUri, RESET_LINK_SECONDS);
  }

  /** The link proves the address and lets the person choose their first password. */
  emailAccountSetup(subject: string, redirectUri: string): Promise<void> {
    return this.emailActions(subject, ACCOUNT_SETUP, redirectUri, SETUP_LINK_SECONDS);
  }

  private async emailActions(
    subject: string,
    actions: readonly string[],
    redirectUri: string,
    lifespan: number,
  ): Promise<void> {
    const query = new URLSearchParams({
      client_id: this.webClientId ?? '',
      redirect_uri: redirectUri,
      lifespan: String(lifespan),
    });
    await this.send(
      'PUT',
      `/users/${encodeURIComponent(subject)}/execute-actions-email?${query}`,
      actions,
      [],
      EMAIL_TIMEOUT_MS,
    );
  }

  private async update(subject: string, changes: Record<string, unknown>): Promise<void> {
    const path = `/users/${encodeURIComponent(subject)}`;
    // Keycloak treats a PUT as the full profile, so send back what is there.
    const user = await this.json<Record<string, unknown>>('GET', path);
    if (Object.entries(changes).every(([key, value]) => user[key] === value)) return;
    await this.send('PUT', path, { ...user, ...changes });
  }

  async endSessions(subject: string): Promise<void> {
    await this.send('POST', `/users/${encodeURIComponent(subject)}/logout`, undefined, [404]);
  }

  private async group(path: string): Promise<Named | undefined> {
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const response = await this.send('GET', `/group-by-path${encoded}`, undefined, [404]);
    return response.ok ? ((await response.json()) as Named) : undefined;
  }

  /** Creates missing levels, parents first, so a newly approved organization needs no separate setup. */
  private async ensureGroup(path: string): Promise<string> {
    let parentId: string | undefined;
    let current = '';
    const existing = await this.group(path);
    if (existing) return existing.id;
    for (const name of path.split('/').slice(1)) {
      current += `/${name}`;
      let group = await this.group(current);
      if (!group) {
        // 409: another request created it a moment ago.
        await this.send(
          'POST',
          parentId ? `/groups/${parentId}/children` : '/groups',
          { name },
          [409],
        );
        group = await this.group(current);
      }
      if (!group) throw unavailable();
      parentId = group.id;
    }
    return parentId as string;
  }

  private async json<T>(method: string, path: string): Promise<T> {
    return (await (await this.send(method, path)).json()) as T;
  }

  private async send(
    method: string,
    path: string,
    body?: unknown,
    accepted: number[] = [],
    timeoutMs = TIMEOUT_MS,
    retry = true,
  ): Promise<Response> {
    if (!this.enabled) throw unavailable();
    const token = await this.accessToken();
    const response = await this.fetch(
      `${this.baseUrl}/admin/realms/${encodeURIComponent(this.realm as string)}${path}`,
      {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      timeoutMs,
    );
    if (response.status === 401 && retry) {
      this.token = undefined;
      return this.send(method, path, body, accepted, timeoutMs, false);
    }
    if (!response.ok && !accepted.includes(response.status)) throw unavailable();
    return response;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const response = await this.fetch(
      `${this.baseUrl}/realms/${encodeURIComponent(this.realm as string)}/protocol/openid-connect/token`,
      {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: this.clientId as string,
          client_secret: this.clientSecret as string,
        }),
      },
    );
    if (!response.ok) throw unavailable();
    const body = (await response.json()) as { access_token: string; expires_in: number };
    this.token = {
      value: body.access_token,
      expiresAt: Date.now() + Math.max(body.expires_in - 10, 0) * 1000,
    };
    return body.access_token;
  }

  private async fetch(url: string, init: RequestInit, timeoutMs = TIMEOUT_MS): Promise<Response> {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw unavailable();
    }
  }
}

function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    'The identity provider could not confirm this change. Please try again.',
  );
}
