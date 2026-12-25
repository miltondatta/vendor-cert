/**
 * Grants the Super Admin platform role to one real Keycloak identity.
 * Deliberately NOT a seeded default account with a hardcoded password —
 * Milestone 03 §16 explicitly forbids that. Instead:
 *
 *   1. A real person logs in through Keycloak at least once with their own
 *      credentials (created/managed entirely in Keycloak, never by this
 *      API) so the application's JIT identity sync has already created
 *      their local `users` row.
 *   2. An operator with direct database access (this script, run manually
 *      via `npm run db:bootstrap-super-admin -- <email>`) grants that one
 *      row the Super Admin role.
 *
 * This is the same "controlled, explicit administrative operation" pattern
 * used for Milestone 03's own `app_user`/`app_admin` DB role passwords
 * (scripts/bootstrap-db-roles.ts) — a privileged bootstrap step is run out
 * of band, once, by someone with real infrastructure access, never baked
 * into seed data.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: npm run db:bootstrap-super-admin -- <email>');
    console.error(
      'The user must already exist (sign in once through Keycloak so JIT sync creates the local `users` row first).',
    );
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(
      `No local user found for ${email}. Have them sign in through Keycloak at least once first (any authenticated API call JIT-provisions their identity).`,
    );
    process.exitCode = 1;
    return;
  }

  const superAdminRole = await prisma.role.findFirst({
    where: { scope: 'platform', name: 'Super Admin', academyId: null, corporateId: null },
  });
  if (!superAdminRole) {
    console.error('Super Admin role not found — run `npm run db:seed` first.');
    process.exitCode = 1;
    return;
  }

  const existing = await prisma.userRole.findFirst({
    where: { userId: user.id, roleId: superAdminRole.id, academyId: null, corporateId: null },
  });
  if (existing) {
    console.log(
      `${email} already holds Super Admin (user_roles id ${existing.id}). Nothing to do.`,
    );
    return;
  }

  const userRole = await prisma.userRole.create({
    data: { userId: user.id, roleId: superAdminRole.id },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      action: 'role.assign',
      targetType: 'user',
      targetId: user.id,
      metadata: {
        roleId: superAdminRole.id,
        roleName: 'Super Admin',
        scope: 'platform',
        privileged: true,
        via: 'scripts/bootstrap-super-admin.ts',
      },
    },
  });

  console.log(`Granted Super Admin to ${email} (user_roles id ${userRole.id}).`);
}

main()
  .catch((error) => {
    console.error('bootstrap-super-admin failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
