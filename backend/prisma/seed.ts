/**
 * Idempotent seed data for Milestone 03's identity/RBAC schema: the
 * permission catalogue, the Platform/Academy/Corporate/Candidate system
 * role templates, and their role_permissions mappings.
 *
 * Deliberately does NOT create a default Super Admin user/assignment — see
 * scripts/bootstrap-super-admin.ts for that controlled, separate step.
 *
 * Runs via the superuser (DATABASE_URL) connection, like migrations — this
 * is schema/reference data, not tenant-scoped application data, so RLS does
 * not apply to it regardless.
 */
import { PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '../src/common/security/permissions.catalogue';
import {
  ACADEMY_ROLES,
  CANDIDATE_ROLE,
  CORPORATE_ROLES,
  PLATFORM_ROLES,
  type SystemRoleDefinition,
} from '../src/common/security/roles.catalogue';

const prisma = new PrismaClient();

async function seedPermissions(): Promise<void> {
  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { id: permission.id },
      update: {
        category: permission.category,
        label: permission.label,
        description: permission.description,
        scope: permission.scope,
      },
      create: {
        id: permission.id,
        category: permission.category,
        label: permission.label,
        description: permission.description,
        scope: permission.scope,
      },
    });
  }
  console.log(`Seeded ${PERMISSIONS.length} permissions.`);
}

async function seedRole(def: SystemRoleDefinition): Promise<void> {
  // Prisma's generated compound-unique input type does not accept `null`
  // for the nullable academyId/corporateId fields here, so the lookup for
  // "does this system role template already exist" is a plain findFirst
  // rather than an upsert-by-compound-key.
  const found = await prisma.role.findFirst({
    where: { scope: def.scope, name: def.name, academyId: null, corporateId: null },
  });
  const role = found
    ? await prisma.role.update({ where: { id: found.id }, data: { type: 'system' } })
    : await prisma.role.create({ data: { scope: def.scope, name: def.name, type: 'system' } });

  // Make the role's permission set exactly match the definition: remove any
  // mapping not in the definition, then add any missing one. Safe to re-run.
  const existing = await prisma.rolePermission.findMany({
    where: { roleId: role.id },
    select: { permissionId: true },
  });
  const existingIds = new Set(existing.map((r) => r.permissionId));
  const desiredIds = new Set(def.permissions);

  const toRemove = [...existingIds].filter((id) => !desiredIds.has(id));
  if (toRemove.length > 0) {
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: { in: toRemove } },
    });
  }

  for (const permissionId of def.permissions) {
    if (!existingIds.has(permissionId)) {
      await prisma.rolePermission.create({ data: { roleId: role.id, permissionId } });
    }
  }
}

async function seedRoles(): Promise<void> {
  const all = [...PLATFORM_ROLES, ...ACADEMY_ROLES, ...CORPORATE_ROLES, CANDIDATE_ROLE];
  for (const def of all) {
    await seedRole(def);
  }
  console.log(
    `Seeded ${PLATFORM_ROLES.length} platform, ${ACADEMY_ROLES.length} academy, ${CORPORATE_ROLES.length} corporate and 1 candidate system role(s).`,
  );
}

async function main(): Promise<void> {
  await seedPermissions();
  await seedRoles();
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
