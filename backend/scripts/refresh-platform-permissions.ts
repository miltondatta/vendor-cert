/**
 * Brings the stored platform roles and their permissions in line with the
 * code catalogue (permissions.catalogue.ts, roles.catalogue.ts).
 *
 *   npm run db:refresh-permissions                                    show the changes; changes nothing
 *   npm run db:refresh-permissions -- --database vendor_cert_test     the same for the test database
 *   npm run db:refresh-permissions -- --database <name> --apply       make them, in one transaction
 *
 * Writes only `permissions`, `roles` and `role_permissions`, unlike
 * `db:seed`, which also resets certification authorities and subscription
 * plans. It assigns no role to anyone and leaves Academy, Corporate and
 * Candidate roles alone.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '../src/common/security/permissions.catalogue';
import { PLATFORM_ROLES } from '../src/common/security/roles.catalogue';
import { type RefreshPlan, isEmpty, planRefresh } from './platform-permission-plan';
import { TEST_DATABASE, loadEnvironment, testDatabaseUrl } from './test-database-url';

type Tx = Prisma.TransactionClient;
const PLATFORM = { scope: 'platform' as const, academyId: null, corporateId: null };

async function read(tx: Tx): Promise<{ plan: RefreshPlan; before: Record<string, string[]> }> {
  const roles = await tx.role.findMany({
    where: { ...PLATFORM, name: { in: PLATFORM_ROLES.map((r) => r.name) } },
    include: { rolePermissions: true },
  });
  const unusable = roles.filter(
    (r, i) => r.deletedAt || roles.findIndex((other) => other.name === r.name) !== i,
  );
  if (unusable.length) {
    throw new Error(
      `Deleted or duplicate platform roles need a decision first: ${unusable.map((r) => r.name).join(', ')}.`,
    );
  }
  const stored = roles.map((r) => ({
    name: r.name,
    permissions: r.rolePermissions.map((p) => p.permissionId).sort(),
  }));
  return {
    plan: planRefresh(
      { permissions: PERMISSIONS, roles: PLATFORM_ROLES },
      { permissions: await tx.permission.findMany(), roles: stored },
    ),
    before: Object.fromEntries(stored.map((r) => [r.name, r.permissions])),
  };
}

async function apply(tx: Tx, plan: RefreshPlan): Promise<void> {
  for (const data of plan.createPermissions) await tx.permission.create({ data });
  for (const { id, ...data } of plan.updatePermissions) {
    await tx.permission.update({ where: { id }, data });
  }
  for (const name of plan.createRoles) {
    await tx.role.create({ data: { scope: 'platform', name, type: 'system' } });
  }
  const ids = new Map(
    (await tx.role.findMany({ where: PLATFORM })).map((role) => [role.name, role.id]),
  );
  const row = (g: { role: string; permission: string }) => ({
    roleId: ids.get(g.role)!,
    permissionId: g.permission,
  });
  for (const change of plan.revoke) {
    await tx.rolePermission.delete({ where: { roleId_permissionId: row(change) } });
  }
  await tx.rolePermission.createMany({ data: plan.grant.map(row) });
}

function print(plan: RefreshPlan): void {
  if (isEmpty(plan)) return console.log('Nothing to change.');
  plan.createPermissions.forEach((p) => console.log(`+ permission ${p.id}`));
  plan.updatePermissions.forEach((p) => console.log(`~ permission ${p.id} (text or category)`));
  plan.createRoles.forEach((name) => console.log(`+ role ${name}`));
  plan.grant.forEach((g) => console.log(`+ ${g.role}: ${g.permission}`));
  plan.revoke.forEach((g) => console.log(`- ${g.role}: ${g.permission}`));
}

async function main(): Promise<void> {
  loadEnvironment();
  const args = process.argv.slice(2);
  const at = args.indexOf('--database');
  const named = at >= 0 ? args[at + 1] : undefined;
  const applying = args.includes('--apply');
  if (applying && !named) throw new Error('Name the database to change: --database <name>.');

  const url =
    named === TEST_DATABASE
      ? testDatabaseUrl(process.env.DATABASE_URL, 'DATABASE_URL')
      : process.env.DATABASE_URL;
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    await prisma.$transaction(
      async (tx) => {
        if (!applying) await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        const [{ name }] = await tx.$queryRaw<
          [{ name: string }]
        >`SELECT current_database()::text AS name`;
        if (named && named !== name) throw new Error(`Connected to ${name}, not ${named}.`);
        console.log(`Database: ${name}${applying ? '' : ' (read only)'}`);
        const { plan, before } = await read(tx);
        print(plan);
        if (!applying || isEmpty(plan)) return;
        console.log(`Before, to restore by hand if needed: ${JSON.stringify(before)}`);
        await apply(tx, plan);
        if (!isEmpty((await read(tx)).plan)) throw new Error('The result is not as planned.');
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 },
    );
    if (applying) console.log('Done.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  console.error('Nothing was changed.');
  process.exitCode = 1;
});
