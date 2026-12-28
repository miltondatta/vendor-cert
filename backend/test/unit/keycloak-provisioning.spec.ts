import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KeycloakProvisioningService } from '../../src/modules/identity/keycloak-provisioning.service';

interface Call {
  method: string;
  path: string;
  body: string;
}

/** Real HTTP against a small stand-in for Keycloak's admin API. */
describe('KeycloakProvisioningService', () => {
  let server: Server;
  let calls: Call[];
  let respond: (call: Call) => { status: number; body?: unknown; location?: string };
  let service: KeycloakProvisioningService;

  beforeEach(async () => {
    calls = [];
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        const path = req.url!.replace('/admin/realms/r', '');
        const call = { method: req.method!, path, body };
        const result = path.startsWith('/realms/')
          ? { status: 200, body: { access_token: 't', expires_in: 60 } }
          : (calls.push(call), respond(call));
        res.writeHead(result.status, {
          'Content-Type': 'application/json',
          ...(result.location ? { Location: result.location } : {}),
        });
        res.end(result.body === undefined ? '' : JSON.stringify(result.body));
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    service = new KeycloakProvisioningService(
      new ConfigService({
        keycloak: {
          url: `http://127.0.0.1:${port}/`,
          realm: 'r',
          provisioningClientId: 'p',
          provisioningClientSecret: 's',
        },
      }),
    );
  });
  afterEach(() => new Promise((done) => server.close(done)));

  const lines = () => calls.map(({ method, path }) => `${method} ${path}`);

  it('is off, and refuses to act, without its own client', async () => {
    const off = new KeycloakProvisioningService(
      new ConfigService({ keycloak: { url: 'http://127.0.0.1:1', realm: 'r', clientId: 'api' } }),
    );
    expect(off.enabled).toBe(false);
    await expect(off.holds('u', { realmRole: 'X' })).rejects.toMatchObject({ status: 503 });
  });

  it('adds a realm role', async () => {
    respond = ({ method, path }) => {
      if (method !== 'GET') return { status: 204 };
      const available = path.endsWith('/available');
      return { status: 200, body: available ? [{ id: 'r1', name: 'Super Admin' }] : [] };
    };
    await service.ensure('u/1', { realmRole: 'Super Admin' });
    expect(JSON.parse(calls.at(-1)!.body)).toEqual([{ id: 'r1', name: 'Super Admin' }]);
    expect(lines()).toEqual([
      'GET /users/u%2F1/role-mappings/realm',
      'GET /users/u%2F1/role-mappings/realm/available',
      'POST /users/u%2F1/role-mappings/realm',
    ]);
  });

  it('creates only the missing group levels, then joins the group', async () => {
    const existing = new Map([['/corporates', 'g0']]);
    respond = ({ method, path, body }) => {
      if (method === 'GET') {
        const id = existing.get(path.replace('/group-by-path', ''));
        return id ? { status: 200, body: { id } } : { status: 404 };
      }
      if (method === 'POST') {
        const parent = [...existing].find(([, id]) => path === `/groups/${id}/children`)![0];
        const { name } = JSON.parse(body) as { name: string };
        existing.set(`${parent}/${name}`, `g${existing.size}`);
        return { status: 201 };
      }
      return { status: 204 };
    };
    await service.ensure('u1', { groupPath: '/corporates/c1/HR' });
    expect(lines().filter((line) => !line.startsWith('GET'))).toEqual([
      'POST /groups/g0/children',
      'POST /groups/g1/children',
      'PUT /users/u1/groups/g2',
    ]);
  });

  it('matches a group by its full path only', async () => {
    respond = () => ({ status: 200, body: [{ path: '/corporates/c2/HR' }] });
    expect(await service.holds('u1', { groupPath: '/corporates/c1/HR' })).toBe(false);
    expect(await service.holds('u1', { groupPath: '/corporates/c2/HR' })).toBe(true);
  });

  it('disabling sends the whole profile back, changing only `enabled`', async () => {
    respond = ({ method }) =>
      method === 'GET'
        ? {
            status: 200,
            body: { id: 'u1', email: 'a@b.c', attributes: { x: ['1'] }, enabled: true },
          }
        : { status: 204 };
    await service.setEnabled('u1', false);
    expect(JSON.parse(calls[1]!.body)).toEqual({
      id: 'u1',
      email: 'a@b.c',
      attributes: { x: ['1'] },
      enabled: false,
    });
  });

  it('a deleted account counts as not enabled', async () => {
    respond = () => ({ status: 404 });
    expect(await service.isEnabled('gone')).toBe(false);
  });

  it('retries once after 401, then reports 503', async () => {
    respond = () => ({ status: 401 });
    await expect(service.endSessions('u1')).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(2);
  });

  it('an error is never read as "does not hold the role"', async () => {
    respond = () => ({ status: 500 });
    await expect(service.holds('u1', { realmRole: 'X' })).rejects.toMatchObject({ status: 503 });
    await expect(service.isEnabled('u1')).rejects.toMatchObject({ status: 503 });
  });

  it('exposes no way to set or read a password, and no user deletion', () => {
    const own = Object.getOwnPropertyNames(KeycloakProvisioningService.prototype);
    // One reads the date of the last change, the other has Keycloak email a link.
    expect(own.filter((name) => /password|credential|delete|reset/i.test(name)).sort()).toEqual([
      'emailPasswordReset',
      'passwordSetAt',
    ]);
  });

  it('updates only what was asked and sends the rest of the profile back', async () => {
    const stored = {
      id: 'u1',
      enabled: true,
      firstName: 'Old',
      email: 'a@b.c',
      attributes: { x: ['1'] },
    };
    respond = ({ method }) => (method === 'GET' ? { status: 200, body: stored } : { status: 204 });
    await service.setName('u1', { firstName: 'New' });
    expect(JSON.parse(calls.at(-1)!.body)).toEqual({ ...stored, firstName: 'New' });
    calls.length = 0;
    await service.setName('u1', { firstName: 'Old' });
    expect(calls.map(({ method }) => method)).toEqual(['GET']);
  });

  it('asks Keycloak to email a reset link and passes nothing resembling a password', async () => {
    respond = () => ({ status: 204 });
    await service.emailPasswordReset('u1', 'http://web.test/');
    const [call] = calls;
    expect(calls).toHaveLength(1);
    expect(call!.method).toBe('PUT');
    expect(call!.path).toMatch(/^\/users\/u1\/execute-actions-email\?/);
    expect(call!.path).toContain('redirect_uri=http%3A%2F%2Fweb.test%2F');
    expect(call!.path).toContain('lifespan=3600');
    expect(JSON.parse(call!.body)).toEqual(['UPDATE_PASSWORD']);
  });

  it('creates an account that has no password and must prove its address', async () => {
    respond = () => ({ status: 201, location: 'http://kc/admin/realms/r/users/new-id' });
    const person = { email: 'a@b.c', firstName: 'A', lastName: 'B' };
    expect(await service.createIdentity(person)).toBe('new-id');
    expect(lines()).toEqual(['POST /users']);
    expect(JSON.parse(calls[0]!.body)).toEqual({
      ...person,
      username: 'a@b.c',
      enabled: true,
      emailVerified: false,
      requiredActions: ['VERIFY_EMAIL', 'UPDATE_PASSWORD'],
    });
  });

  it('never makes a second account for an address, and says so', async () => {
    respond = () => ({ status: 409 });
    const person = { email: 'a@b.c', firstName: 'A', lastName: 'B' };
    expect(await service.createIdentity(person)).toBeNull();
  });

  it('finds an account by exact address, as email or as username, and tells whose it is', async () => {
    let credentials: unknown[] = [];
    respond = ({ path }) => {
      if (path.endsWith('/credentials')) return { status: 200, body: credentials };
      return { status: 200, body: path.includes('username=') ? [{ id: 'u1' }] : [] };
    };
    expect(await service.findIdentity('a+x@b.c')).toEqual({ id: 'u1', claimed: false });
    expect(lines()[0]).toBe('GET /users?email=a%2Bx%40b.c&exact=true');
    credentials = [{ type: 'password', createdDate: 1 }];
    expect(await service.findIdentity('a+x@b.c')).toEqual({ id: 'u1', claimed: true });
    respond = () => ({ status: 200, body: [] });
    expect(await service.findIdentity('a@b.c')).toBeNull();
    respond = () => ({ status: 500 });
    await expect(service.findIdentity('a@b.c')).rejects.toMatchObject({ status: 503 });
  });

  it('the setup link lasts seven days and asks for the address and a password', async () => {
    respond = () => ({ status: 204 });
    await service.emailAccountSetup('u1', 'http://web.test/');
    expect(calls[0]!.path).toContain('lifespan=604800');
    expect(JSON.parse(calls[0]!.body)).toEqual(['VERIFY_EMAIL', 'UPDATE_PASSWORD']);
  });

  it('reads the password date and drops everything else about the credential', async () => {
    respond = () => ({
      status: 200,
      body: [
        { type: 'otp', createdDate: 1 },
        { type: 'password', createdDate: 1_700_000_000_000, credentialData: 'hash settings' },
      ],
    });
    expect(await service.passwordSetAt('u1')).toEqual(new Date(1_700_000_000_000));
  });

  it('fails instead of reporting no sessions when Keycloak refuses', async () => {
    respond = () => ({ status: 403 });
    await expect(service.sessions('u1')).rejects.toMatchObject({ status: 503 });
  });
});
