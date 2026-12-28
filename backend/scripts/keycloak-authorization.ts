/**
 * Keycloak authorization foundation (User Management Milestone 02).
 *
 *   npm run keycloak:authorization                 show planned configuration; changes nothing
 *   npm run keycloak:authorization -- compare      compare user_roles with Keycloak; changes nothing
 *   npm run keycloak:authorization -- snapshot     save the realm and all assignments to disk
 *   npm run keycloak:authorization -- apply        snapshot, then create what the plan lists
 *   npm run keycloak:authorization -- backfill     snapshot, then add the eligible missing assignments
 *
 *   … -- provisioning-plan     show the backend service client and token lifetime; changes nothing
 *   … -- provisioning-apply    snapshot, make those changes, put the client's credentials in .env
 *
 * Adds only: see KeycloakAdminClient. The single setting ever changed is
 * the access-token lifetime, and only by provisioning-apply.
 * PostgreSQL is only ever read. Needs KEYCLOAK_ADMIN_USER and
 * KEYCLOAK_ADMIN_PASSWORD, which are never printed or stored.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { config as loadDotenv } from 'dotenv';
import { ACADEMIES_ROOT, CORPORATES_ROOT } from '../src/auth/keycloak-role-resolver';
import { KeycloakAdminClient } from './keycloak-authorization/admin-client';
import {
  ACCESS_TOKEN_SECONDS,
  applyProvisioning,
  planProvisioning,
  writeCredentials,
} from './keycloak-authorization/provisioning-client';
import {
  compareAssignments,
  type DatabaseAssignment,
  type Finding,
  type KeycloakAssignments,
} from './keycloak-authorization/assignment-comparison';
import {
  GROUP_MAPPER,
  planConfiguration,
  type ConfigurationAction,
  type ConfigurationPlan,
  type Organizations,
} from './keycloak-authorization/desired-state';

loadDotenv({ path: resolve(__dirname, '../.env') });
loadDotenv({ path: resolve(__dirname, '../../.env') });

const OUTPUT = resolve(__dirname, '../.keycloak-authorization');
const ROOTS = [ACADEMIES_ROOT, CORPORATES_ROOT];
const OPERATIONAL = new Set(['pending', 'active']);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

function save(name: string, content: unknown): string {
  mkdirSync(OUTPUT, { recursive: true });
  const file = resolve(OUTPUT, `${new Date().toISOString().replace(/[:.]/g, '-')}-${name}.json`);
  writeFileSync(file, JSON.stringify(content, null, 2), { mode: 0o600 });
  return file;
}

async function readDatabase(prisma: PrismaClient): Promise<{
  organizations: Organizations;
  assignments: DatabaseAssignment[];
  knownUsers: Map<string, string>;
}> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    const users = await tx.user.findMany({ select: { id: true, authProviderId: true } });
    const academies = await tx.academy.findMany({ select: { id: true, status: true } });
    const corporates = await tx.corporateAccount.findMany({ select: { id: true, status: true } });
    const members = await tx.academyMember.findMany({
      where: { memberKind: 'staff', deletedAt: null },
      select: { userId: true, academyId: true, status: true },
    });
    const employees = await tx.corporateEmployee.findMany({
      where: { deletedAt: null },
      select: { userId: true, corporateId: true, status: true },
    });
    const rows = await tx.userRole.findMany({
      where: { status: 'active' },
      include: { role: true, user: true, academy: true, corporate: true },
    });

    const membership = new Map<string, string>([
      ...members.map((m) => [`${m.userId}|${m.academyId}`, m.status] as const),
      ...employees.map((e) => [`${e.userId}|${e.corporateId}`, e.status] as const),
    ]);
    // Groups are created on approval, so an applicant's organization gets none.
    const active = (list: { id: string; status: string }[]): string[] =>
      list.filter((organization) => organization.status === 'active').map(({ id }) => id);

    return {
      organizations: { academyIds: active(academies), corporateIds: active(corporates) },
      knownUsers: new Map(
        users.flatMap((user) => (user.authProviderId ? [[user.authProviderId, user.id]] : [])),
      ),
      assignments: rows.map((row) => {
        const organizationId = row.academyId ?? row.corporateId;
        return {
          userId: row.userId,
          subject: row.user.authProviderId,
          accountActive: row.user.status === 'active' && row.user.deletedAt === null,
          scope: row.role.scope,
          roleName: row.role.name,
          organizationId,
          membershipStatus: membership.get(`${row.userId}|${organizationId}`) ?? null,
          organizationOperational: OPERATIONAL.has(
            row.academy?.status ?? row.corporate?.status ?? 'active',
          ),
        };
      }),
    };
  });
}

async function readAssignments(keycloak: KeycloakAdminClient): Promise<KeycloakAssignments[]> {
  const assignments: KeycloakAssignments[] = [];
  for (const { id } of await keycloak.users()) {
    assignments.push({
      subject: id,
      realmRoles: await keycloak.userRealmRoles(id),
      groupPaths: await keycloak.userGroupPaths(id),
    });
  }
  return assignments;
}

async function readPlan(
  keycloak: KeycloakAdminClient,
  webClientId: string,
  organizations: Organizations,
): Promise<ConfigurationPlan> {
  return planConfiguration(
    {
      realmRoles: await keycloak.realmRoles(),
      defaultRoles: await keycloak.defaultRoles(),
      groupPaths: [...(await keycloak.groupTree(ROOTS)).keys()],
      webClientMappers: (await keycloak.clientMappers(webClientId)).map((mapper) => ({
        name: mapper.name,
        type: mapper.protocolMapper,
        config: mapper.config ?? {},
      })),
    },
    organizations,
  );
}

const describe = (action: ConfigurationAction): string =>
  [action.kind, 'role' in action ? action.role : 'path' in action ? action.path : '']
    .join(' ')
    .trim();

async function applyPlan(
  keycloak: KeycloakAdminClient,
  webClientId: string,
  actions: ConfigurationAction[],
): Promise<void> {
  let groups = await keycloak.groupTree(ROOTS);
  for (const action of actions) {
    switch (action.kind) {
      case 'create_realm_role':
        await keycloak.createRealmRole(action.role, 'VCS role, defined in roles.catalogue.ts');
        break;
      case 'add_default_role':
        await keycloak.addDefaultRole(action.role);
        break;
      case 'create_group_mapper':
        await keycloak.addClientMapper(webClientId, GROUP_MAPPER);
        break;
      case 'create_group': {
        const cut = action.path.lastIndexOf('/');
        const parent = action.path.slice(0, cut);
        if (parent && !groups.has(parent)) groups = await keycloak.groupTree(ROOTS);
        if (parent && !groups.has(parent)) throw new Error(`Parent group ${parent} is missing.`);
        await keycloak.createGroup(
          action.path.slice(cut + 1),
          parent ? groups.get(parent) : undefined,
        );
        break;
      }
    }
    console.log(`  done  ${describe(action)}`);
  }
}

function summarize(findings: Finding[]): void {
  const counts = new Map<string, number>();
  for (const { kind } of findings) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  if (counts.size === 0) console.log('No differences: Keycloak matches user_roles.');
  for (const [kind, count] of [...counts].sort()) console.log(`  ${count}  ${kind}`);
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? 'plan';
  if (
    ![
      'plan',
      'compare',
      'snapshot',
      'apply',
      'backfill',
      'provisioning-plan',
      'provisioning-apply',
    ].includes(command)
  ) {
    throw new Error(`Unknown command '${command}'.`);
  }
  const webClientId = required('KEYCLOAK_WEB_CLIENT_ID');
  const keycloak = await KeycloakAdminClient.connect(
    required('KEYCLOAK_URL'),
    required('KEYCLOAK_REALM'),
  );
  const prisma = new PrismaClient({
    datasources: { db: { url: required('APP_ADMIN_DATABASE_URL') } },
  });

  try {
    if (['snapshot', 'apply', 'backfill', 'provisioning-apply'].includes(command)) {
      const file = save('snapshot', {
        realm: await keycloak.partialExport(),
        assignments: await readAssignments(keycloak),
      });
      console.log(`Snapshot saved: ${file}`);
      if (command === 'snapshot') return;
    }

    if (command.startsWith('provisioning-')) {
      const clientId = process.env.KEYCLOAK_PROVISIONING_CLIENT_ID || 'vendor-cert-provisioning';
      const plan = await planProvisioning(keycloak, clientId);
      console.log(`Client ${clientId}; access tokens last ${plan.lifespan} s now.`);
      for (const conflict of plan.conflicts) console.log(`  CONFLICT  ${conflict}`);
      for (const action of plan.actions) console.log(`  change  ${action}`);
      if (command === 'provisioning-plan') return;
      if (plan.conflicts.length > 0) throw new Error('Resolve the conflicts first.');
      save('applied-provisioning', { ...plan, newLifespan: ACCESS_TOKEN_SECONDS });
      await applyProvisioning(keycloak, clientId, plan.actions);
      const after = await planProvisioning(keycloak, clientId);
      if (after.actions.length > 0) throw new Error(`${after.actions.join(', ')} still missing.`);
      writeCredentials(
        resolve(__dirname, '../../.env'),
        clientId,
        await keycloak.clientSecret(clientId),
      );
      console.log('Verified. Credentials written to .env; AUTHORIZATION_SOURCE is unchanged.');
      return;
    }

    const { organizations, assignments, knownUsers } = await readDatabase(prisma);

    if (command === 'plan' || command === 'apply') {
      const plan = await readPlan(keycloak, webClientId, organizations);
      for (const conflict of plan.conflicts) console.log(`  CONFLICT  ${conflict}`);
      for (const action of plan.actions) console.log(`  create  ${describe(action)}`);
      console.log(`${plan.actions.length} to create, ${plan.conflicts.length} conflict(s).`);
      if (command === 'plan') return;
      if (plan.conflicts.length > 0) throw new Error('Resolve the conflicts first.');
      save('applied-configuration', plan.actions);
      await applyPlan(keycloak, webClientId, plan.actions);
      const after = await readPlan(keycloak, webClientId, organizations);
      if (after.actions.length > 0) throw new Error(`${after.actions.length} still missing.`);
      console.log('Verified: nothing left to create.');
      return;
    }

    const findings = compareAssignments(assignments, await readAssignments(keycloak), knownUsers);
    summarize(findings);
    console.log(`Report saved: ${save('comparison', findings)}`);
    if (command === 'compare') return;

    const eligible = findings.filter(
      ({ kind }) => kind === 'missing_realm_role' || kind === 'missing_group_membership',
    );
    save('applied-assignments', eligible);
    const groups = await keycloak.groupTree(ROOTS);
    for (const { kind, subject, target } of eligible) {
      if (!subject) continue;
      if (kind === 'missing_realm_role') {
        await keycloak.grantRealmRole(subject, target);
      } else {
        const groupId = groups.get(target);
        if (!groupId) throw new Error(`Group ${target} is missing. Run "apply" first.`);
        await keycloak.joinGroup(subject, groupId);
      }
    }
    console.log(`${eligible.length} assignment(s) added. Now:`);
    summarize(compareAssignments(assignments, await readAssignments(keycloak), knownUsers));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Failed.');
  process.exit(1);
});
