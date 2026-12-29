import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { JWKS_RESOLVER, LocalJwksResolver } from '../../src/auth/jwks-resolver';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';
import { createTestKeySet, signTestToken } from '../support/test-jwt';

const canRun = Boolean(
  process.env.APP_ADMIN_DATABASE_URL &&
  process.env.DATABASE_URL &&
  process.env.KEYCLOAK_URL &&
  process.env.KEYCLOAK_REALM &&
  process.env.SMTP_HOST,
);

const KINDS = [
  {
    kind: 'academy' as const,
    base: 'academies',
    owner: 'Academy Owner',
    limited: 'Academy Manager',
    plain: 'Reviewer',
    workspace: 'profile',
  },
  {
    kind: 'corporate' as const,
    base: 'corporate',
    owner: 'Owner',
    limited: 'HR',
    plain: 'Employee',
    workspace: 'profile',
  },
];

/**
 * User Management Milestone 06 through HTTP: the real guards, validation,
 * rate limiter, database and mail server. The invitation link is read back
 * from Mailpit, the development mail server, as its recipient would.
 */
describe.skipIf(!canRun).each(KINDS)('Organization members over HTTP: $kind', (k) => {
  let app: INestApplication;
  let sign: (name: string) => Promise<string>;
  const db = new PrismaClient({
    datasources: { db: { url: process.env.APP_ADMIN_DATABASE_URL } },
  });
  const tag = `e2e-orgmem-${k.kind}`;
  const email = (name: string) => `${tag}-${name}@example.com`;
  const ids: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const roles: Record<string, string> = {};
  let home: string;
  let away: string;

  const as = (who: string, method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](`/api/v1/${path}`)
      .set('Authorization', `Bearer ${tokens[who]}`);
  const team = (path: string, organization = home) => `${k.base}/${organization}/team/${path}`;

  /** The link in the newest email to this address, once it has arrived. */
  async function emailedToken(address: string): Promise<string> {
    const mailpit = process.env.MAILPIT_URL ?? `http://${process.env.SMTP_HOST}:8025`;
    const query = encodeURIComponent(`to:"${address}"`);
    for (let attempt = 0; attempt < 20; attempt++) {
      const found = (await (
        await fetch(`${mailpit}/api/v1/search?query=${query}&limit=1`)
      ).json()) as { messages: { ID: string }[] };
      if (found.messages[0]) {
        const message = (await (
          await fetch(`${mailpit}/api/v1/message/${found.messages[0].ID}`)
        ).json()) as { Text: string };
        return /#token=([\w-]+)/.exec(message.Text)![1]!;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('The invitation email did not arrive.');
  }

  async function cleanup(): Promise<void> {
    const owner = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const users = `(SELECT id FROM users WHERE email LIKE '${tag}-%')`;
    const academies = `(SELECT id FROM academies WHERE name LIKE '${tag}-%')`;
    const corporates = `(SELECT id FROM corporate_accounts WHERE code LIKE '${tag}-%')`;
    for (const sql of [
      `DELETE FROM ownership_transfers WHERE academy_id IN ${academies} OR corporate_id IN ${corporates}`,
      `DELETE FROM user_roles WHERE user_id IN ${users}`,
      `DELETE FROM academy_members WHERE academy_id IN ${academies}`,
      `DELETE FROM corporate_employees WHERE corporate_id IN ${corporates}`,
      `DELETE FROM academies WHERE name LIKE '${tag}-%'`,
      `DELETE FROM corporate_accounts WHERE code LIKE '${tag}-%'`,
      `DELETE FROM users WHERE email LIKE '${tag}-%'`,
    ]) {
      await owner.$executeRawUnsafe(sql);
    }
    await owner.$disconnect();
  }

  async function signIn(name: string): Promise<void> {
    tokens[name] = await sign(name);
    await as(name, 'get', 'me').expect(200);
    const user = await db.user.update({
      where: { email: email(name) },
      data: { emailVerifiedAt: new Date() },
    });
    ids[name] = user.id;
  }

  async function seat(name: string, organization: string, roleName: string): Promise<void> {
    await signIn(name);
    const tenant =
      k.kind === 'academy' ? { academyId: organization } : { corporateId: organization };
    const data = { ...tenant, userId: ids[name]!, status: 'active' as const };
    if (k.kind === 'academy') await db.academyMember.create({ data: data as never });
    else await db.corporateEmployee.create({ data: data as never });
    await db.userRole.create({ data: { userId: ids[name]!, roleId: roles[roleName]!, ...tenant } });
  }

  beforeAll(async () => {
    await cleanup();
    const keySet = await createTestKeySet();
    const issuer = `${process.env.KEYCLOAK_URL!.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`;
    sign = (name) =>
      signTestToken(keySet.privateKey, {
        sub: `${tag}-${name}-sub`,
        email: email(name),
        issuer,
        audience: process.env.KEYCLOAK_CLIENT_ID as string,
      });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(JWKS_RESOLVER)
      .useValue(new LocalJwksResolver(keySet.jwks))
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(app.get(Logger));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    for (const { id, name } of await db.role.findMany({
      where: { scope: k.kind, type: 'system', academyId: null, corporateId: null },
    })) {
      roles[name] = id;
    }
    const create = async (name: string): Promise<string> =>
      k.kind === 'academy'
        ? (await db.academy.create({ data: { name: `${tag}-${name}`, status: 'active' } })).id
        : (
            await db.corporateAccount.create({
              data: { code: `${tag}-${name}`, legalName: `${tag}-${name}`, status: 'active' },
            })
          ).id;
    home = await create('home');
    away = await create('away');
    await seat('owner', home, k.owner);
    await seat('limited', home, k.limited);
    await seat('plain', home, k.plain);
    await seat('outsider', away, k.owner);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await db.$disconnect();
  }, 30_000);

  it('hides the organization from non-members and refuses members without the permission', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/${team('members')}`)
      .expect(401);
    for (const path of ['members', 'roles', 'invitations', `members/${ids.plain}`]) {
      await as('outsider', 'get', team(path)).expect(404);
    }
    const change = { reason: 'Not allowed to' };
    await as('outsider', 'post', team(`members/${ids.plain}/suspend`))
      .send(change)
      .expect(404);
    await as('plain', 'post', team(`members/${ids.limited}/suspend`))
      .send(change)
      .expect(403);
    await as('plain', 'get', team('invitations')).expect(403);
    await as('limited', 'post', team(`members/${ids.owner}/suspend`))
      .send(change)
      .expect(403);
    // Through one's own organization, someone else's member does not exist.
    await as('outsider', 'post', team(`members/${ids.plain}/suspend`, away))
      .send(change)
      .expect(404);
  });

  it('validates input', async () => {
    await as('owner', 'post', team('invitations')).send({ email: 'nonsense' }).expect(400);
    await as('owner', 'post', team(`members/${ids.plain}/suspend`))
      .send({})
      .expect(400);
    await as('owner', 'get', `${team('members')}?status=invented`).expect(400);
    await as('owner', 'post', 'me/invitations/lookup').send({ token: 'short' }).expect(400);
  });

  it('invite, open the emailed link, accept, work, be suspended with the same token', async () => {
    await signIn('invitee');
    await as('invitee', 'get', `${k.base}/${home}/${k.workspace}`).expect(404);
    const invited = await as('limited', 'post', team('invitations')).send({
      email: email('invitee'),
      roleId: roles[k.kind === 'academy' ? 'Question Manager' : k.plain],
    });
    expect(invited.status).toBe(201);
    expect(invited.body.data).toMatchObject({ status: 'pending', sendCount: 1 });
    expect(JSON.stringify(invited.body)).not.toMatch(/token/i);
    await as('invitee', 'get', `${k.base}/${home}/${k.workspace}`).expect(404);

    const token = await emailedToken(email('invitee'));
    await as('outsider', 'post', 'me/invitations/lookup').send({ token }).expect(403);
    const { body } = await as('invitee', 'post', 'me/invitations/lookup')
      .send({ token })
      .expect(200);
    expect(body.data).toMatchObject({ organizationName: `${tag}-home` });
    await as('outsider', 'post', `me/invitations/${body.data.id}/accept`).expect(404);
    await as('invitee', 'post', `me/invitations/${body.data.id}/accept`).expect(204);
    await as('invitee', 'post', 'me/invitations/lookup').send({ token }).expect(409);

    const mine = await as('invitee', 'get', 'me/organizations').expect(200);
    expect(mine.body.data).toMatchObject([{ type: k.kind, id: home, name: `${tag}-home` }]);

    const listed = await as('owner', 'get', `${team('members')}?search=${email('invitee')}`).expect(
      200,
    );
    expect(listed.body.data.data).toHaveLength(1);
    expect(listed.body.data.data[0]).toMatchObject({ status: 'active', manageable: true });

    await as('owner', 'post', team(`members/${ids.invitee}/suspend`))
      .send({ reason: 'Security incident' })
      .expect(200);
    // The very same, still unexpired token.
    await as('invitee', 'get', `${k.base}/${home}/${k.workspace}`).expect(404);
    expect((await as('invitee', 'get', 'me/organizations').expect(200)).body.data).toEqual([]);
    await as('owner', 'post', team(`members/${ids.invitee}/reactivate`))
      .send({})
      .expect(200);
    await as('owner', 'patch', team(`members/${ids.invitee}/role`))
      .send({ roleId: roles[k.plain], reason: 'New duties' })
      .expect(200);

    const history = await as('owner', 'get', team(`members/${ids.invitee}/history`)).expect(200);
    const suspended = history.body.data.data.find(
      ({ action }: { action: string }) => action === 'member.suspend',
    );
    expect(suspended).toMatchObject({ reason: 'Security incident', next: { status: 'suspended' } });
    // The source address is recorded, but only the platform's audit log shows it.
    expect(JSON.stringify(history.body)).not.toContain('sourceIp');
    const recorded = await db.auditLog.findFirstOrThrow({
      where: { action: 'member.suspend', targetId: ids.invitee },
    });
    expect(recorded.metadata).toHaveProperty('sourceIp');

    await as('owner', 'post', team(`members/${ids.invitee}/remove`))
      .send({ reason: 'Contract ended' })
      .expect(200);
    await as('invitee', 'get', 'me').expect(200);
  });

  it('ownership moves only when the new Owner accepts', async () => {
    const path = team('ownership/transfer');
    await as('limited', 'post', path).send({ newOwnerUserId: ids.plain }).expect(403);
    const started = await as('owner', 'post', path).send({ newOwnerUserId: ids.limited });
    expect(started.status).toBe(201);
    await as('plain', 'post', `me/ownership-transfers/${started.body.data.id}/accept`).expect(404);
    const mine = await as('limited', 'get', 'me/ownership-transfers').expect(200);
    expect(mine.body.data).toHaveLength(1);
    await as('limited', 'post', `me/ownership-transfers/${started.body.data.id}/accept`).expect(
      204,
    );
    await as('limited', 'post', `me/ownership-transfers/${started.body.data.id}/accept`).expect(
      409,
    );
    const { body } = await as('limited', 'get', team('roles')).expect(200);
    expect(body.data.callerRoles).toContain(k.owner);
    await as('owner', 'post', path).send({ newOwnerUserId: ids.plain }).expect(403);
  });
});
