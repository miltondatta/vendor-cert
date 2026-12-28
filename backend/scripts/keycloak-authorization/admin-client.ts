interface Group {
  id: string;
  name: string;
  path: string;
  subGroupCount?: number;
  subGroups?: Group[];
}
export interface KeycloakUser {
  id: string;
}
interface Role {
  id: string;
  name: string;
}
interface Mapper {
  name: string;
  protocolMapper: string;
  config?: Record<string, string>;
}

const PAGE = 100;

/**
 * Keycloak Admin API client limited to reading and adding. There is no
 * delete or password operation here on purpose, so no caller can remove a
 * user, role, group or client. Two PUTs exist: Keycloak's own "join group"
 * call, and one that changes a single realm setting, the access-token
 * lifetime.
 */
export class KeycloakAdminClient {
  private constructor(
    private readonly baseUrl: string,
    private readonly realm: string,
    private readonly signIn: () => Promise<string>,
    private token: string,
  ) {}

  static async connect(baseUrl: string, realm: string): Promise<KeycloakAdminClient> {
    const username = process.env.KEYCLOAK_ADMIN_USER;
    const password = process.env.KEYCLOAK_ADMIN_PASSWORD;
    if (!username || !password) {
      throw new Error('Set KEYCLOAK_ADMIN_USER and KEYCLOAK_ADMIN_PASSWORD first.');
    }
    const url = baseUrl.replace(/\/+$/, '');
    const signIn = async (): Promise<string> => {
      const response = await fetch(`${url}/realms/master/protocol/openid-connect/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'password',
          client_id: 'admin-cli',
          username,
          password,
        }),
      });
      // Status only: the body can echo submitted values.
      if (!response.ok) throw new Error(`Keycloak admin sign-in failed (${response.status}).`);
      return ((await response.json()) as { access_token: string }).access_token;
    };
    return new KeycloakAdminClient(url, realm, signIn, await signIn());
  }

  private async send(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
    retry = true,
  ): Promise<Response> {
    const url = `${this.baseUrl}/admin/realms/${encodeURIComponent(this.realm)}${path}`;
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401 && retry) {
      // Admin tokens last about a minute; a long run outlives one.
      this.token = await this.signIn();
      return this.send(method, path, body, false);
    }
    return response;
  }

  private async get<T>(path: string): Promise<T> {
    const response = await this.send('GET', path);
    if (!response.ok) throw new Error(`Keycloak GET ${path} failed (${response.status}).`);
    return (await response.json()) as T;
  }

  /** 409 means someone else already created it, which is the state we want. */
  private async add(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<void> {
    const response = await this.send(method, path, body);
    if (!response.ok && response.status !== 409) {
      throw new Error(`Keycloak ${method} ${path} failed (${response.status}).`);
    }
  }

  private async getAll<T>(path: string): Promise<T[]> {
    const all: T[] = [];
    for (;;) {
      const separator = path.includes('?') ? '&' : '?';
      const page = await this.get<T[]>(`${path}${separator}first=${all.length}&max=${PAGE}`);
      all.push(...page);
      if (page.length < PAGE) return all;
    }
  }

  /** Keycloak masks client secrets and mail passwords in this export itself. */
  async partialExport(): Promise<unknown> {
    const response = await this.send(
      'POST',
      '/partial-export?exportClients=true&exportGroupsAndRoles=true',
    );
    if (!response.ok) throw new Error(`Keycloak partial export failed (${response.status}).`);
    return response.json();
  }

  async realmRoles(): Promise<string[]> {
    return (await this.getAll<Role>('/roles')).map((role) => role.name);
  }

  private async defaultRole(): Promise<Role> {
    const { defaultRole } = await this.get<{ defaultRole?: Role }>('');
    if (!defaultRole) throw new Error('This Keycloak version does not report a default role.');
    return defaultRole;
  }

  async defaultRoles(): Promise<string[]> {
    const { id } = await this.defaultRole();
    return (await this.get<Role[]>(`/roles-by-id/${id}/composites/realm`)).map((r) => r.name);
  }

  private async children(group: Group): Promise<Group[]> {
    const response = await this.send('GET', `/groups/${group.id}/children?first=0&max=1`);
    if (response.ok) return this.getAll<Group>(`/groups/${group.id}/children`);
    // Keycloak before 23 has no children endpoint and nests them instead.
    if (response.status === 404 || response.status === 405) return group.subGroups ?? [];
    throw new Error(`Keycloak could not list child groups (${response.status}).`);
  }

  /** path → id for each requested top-level tree. */
  async groupTree(roots: string[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    const pending = (await this.getAll<Group>('/groups')).filter((g) => roots.includes(g.name));
    for (let group = pending.pop(); group; group = pending.pop()) {
      found.set(group.path, group.id);
      pending.push(...(await this.children(group)));
    }
    return found;
  }

  private async clientUuid(clientId: string): Promise<string> {
    const [client] = await this.get<{ id: string }[]>(
      `/clients?clientId=${encodeURIComponent(clientId)}`,
    );
    if (!client) throw new Error(`Client '${clientId}' does not exist in this realm.`);
    return client.id;
  }

  async clientMappers(clientId: string): Promise<Mapper[]> {
    return this.get(`/clients/${await this.clientUuid(clientId)}/protocol-mappers/models`);
  }

  users(): Promise<KeycloakUser[]> {
    return this.getAll('/users?briefRepresentation=true');
  }

  async userRealmRoles(userId: string): Promise<string[]> {
    // "composite" includes roles inherited from the default role, as a token would.
    const roles = await this.get<Role[]>(`/users/${userId}/role-mappings/realm/composite`);
    return roles.map((role) => role.name);
  }

  async userGroupPaths(userId: string): Promise<string[]> {
    return (await this.getAll<Group>(`/users/${userId}/groups`)).map((group) => group.path);
  }

  async createRealmRole(name: string, description: string): Promise<void> {
    await this.add('POST', '/roles', { name, description });
  }

  async addDefaultRole(name: string): Promise<void> {
    const { id } = await this.defaultRole();
    const role = await this.get<Role>(`/roles/${encodeURIComponent(name)}`);
    await this.add('POST', `/roles-by-id/${id}/composites`, [role]);
  }

  async createGroup(name: string, parentId?: string): Promise<void> {
    await this.add('POST', parentId ? `/groups/${parentId}/children` : '/groups', { name });
  }

  async addClientMapper(clientId: string, mapper: object): Promise<void> {
    const uuid = await this.clientUuid(clientId);
    await this.add('POST', `/clients/${uuid}/protocol-mappers/models`, mapper);
  }

  async clientExists(clientId: string): Promise<boolean> {
    const found = await this.get<unknown[]>(`/clients?clientId=${encodeURIComponent(clientId)}`);
    return found.length > 0;
  }

  async createServiceClient(client: object & { clientId: string }): Promise<void> {
    await this.add('POST', '/clients', client);
  }

  /** realm-management roles held by a client's service account. */
  async serviceAccountRoles(clientId: string): Promise<string[]> {
    const { user, management } = await this.serviceAccount(clientId);
    const roles = await this.get<Role[]>(`/users/${user}/role-mappings/clients/${management}`);
    return roles.map((role) => role.name);
  }

  async grantServiceAccountRole(clientId: string, name: string): Promise<void> {
    const { user, management } = await this.serviceAccount(clientId);
    const role = await this.get<Role>(`/clients/${management}/roles/${encodeURIComponent(name)}`);
    await this.add('POST', `/users/${user}/role-mappings/clients/${management}`, [role]);
  }

  private async serviceAccount(clientId: string): Promise<{ user: string; management: string }> {
    const uuid = await this.clientUuid(clientId);
    const { id } = await this.get<KeycloakUser>(`/clients/${uuid}/service-account-user`);
    return { user: id, management: await this.clientUuid('realm-management') };
  }

  /** For writing to .env only. Never print the result. */
  async clientSecret(clientId: string): Promise<string> {
    const uuid = await this.clientUuid(clientId);
    const { value } = await this.get<{ value?: string }>(`/clients/${uuid}/client-secret`);
    if (!value) throw new Error(`Client '${clientId}' has no secret.`);
    return value;
  }

  async accessTokenLifespan(): Promise<number> {
    return (await this.get<{ accessTokenLifespan: number }>('')).accessTokenLifespan;
  }

  /** Keycloak leaves every realm setting that is not in the body as it is. */
  async setAccessTokenLifespan(seconds: number): Promise<void> {
    const response = await this.send('PUT', '', { accessTokenLifespan: seconds });
    if (!response.ok) throw new Error(`Keycloak realm update failed (${response.status}).`);
  }

  async grantRealmRole(userId: string, name: string): Promise<void> {
    const role = await this.get<Role>(`/roles/${encodeURIComponent(name)}`);
    await this.add('POST', `/users/${userId}/role-mappings/realm`, [role]);
  }

  async joinGroup(userId: string, groupId: string): Promise<void> {
    await this.add('PUT', `/users/${userId}/groups/${groupId}`);
  }
}
