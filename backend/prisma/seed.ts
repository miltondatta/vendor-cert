/**
 * Idempotent seed data for Milestone 03's identity/RBAC schema (the
 * permission catalogue, the Platform/Academy/Corporate/Candidate system
 * role templates, and their role_permissions mappings) and Milestone 06's
 * certification taxonomy/authority reference data (one umbrella Industry +
 * its Category children, illustrative CertificationLevel rows, and the
 * brief's own named example Certification Authorities).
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

/**
 * Milestone 06 §7/§5 — a reasonable, non-invented starting point: one
 * umbrella Industry row (certifications only need `category_id`, not
 * `industry_id`, but `categories.industry_id` is a required FK — see
 * schema.prisma's doc comment on `Industry`/`Category`), the brief's own
 * §7 illustrative category list as its children, and the brief's own §7
 * illustrative level list. Seeding these names is not "inventing official
 * requirements" — they are generic classification labels, not a specific
 * Authority's actual certification policy.
 */
const DEFAULT_INDUSTRY = { code: 'certifications', name: 'Professional Certifications' };

const CERTIFICATION_CATEGORIES = [
  'IT and Technology',
  'Project Management',
  'Cybersecurity',
  'Networking',
  'Cloud Computing',
  'Data and Analytics',
  'Software Development',
  'Business and Management',
  'Quality and Process Improvement',
];

const CERTIFICATION_LEVELS = [
  'Foundation',
  'Associate',
  'Professional',
  'Expert',
  'Specialist',
  'Advanced',
];

/**
 * Milestone 06 §5 — the brief's own named examples of "globally recognized
 * Certification Authorities the platform must support". Only each
 * Authority's own basic public identity (name/website/type) is seeded —
 * never a specific certification or requirement under it, per the
 * brief's "do not invent official requirements or certification policies."
 */
const CERTIFICATION_AUTHORITIES = [
  {
    code: 'PMI',
    name: 'Project Management Institute',
    shortName: 'PMI',
    type: 'professional_body' as const,
    officialWebsite: 'https://www.pmi.org',
  },
  {
    code: 'CISCO',
    name: 'Cisco Systems, Inc.',
    shortName: 'Cisco',
    type: 'technology_vendor' as const,
    officialWebsite: 'https://www.cisco.com',
  },
  {
    code: 'AWS',
    name: 'Amazon Web Services, Inc.',
    shortName: 'AWS',
    type: 'technology_vendor' as const,
    officialWebsite: 'https://aws.amazon.com',
  },
  {
    code: 'MICROSOFT',
    name: 'Microsoft Corporation',
    shortName: 'Microsoft',
    type: 'technology_vendor' as const,
    officialWebsite: 'https://www.microsoft.com',
  },
  {
    code: 'ISACA',
    name: 'Information Systems Audit and Control Association',
    shortName: 'ISACA',
    type: 'professional_body' as const,
    officialWebsite: 'https://www.isaca.org',
  },
  {
    code: 'COMPTIA',
    name: 'Computing Technology Industry Association',
    shortName: 'CompTIA',
    type: 'certification_body' as const,
    officialWebsite: 'https://www.comptia.org',
  },
  {
    code: 'PEOPLECERT',
    name: 'PeopleCert International Ltd',
    shortName: 'PeopleCert',
    type: 'certification_body' as const,
    officialWebsite: 'https://www.peoplecert.org',
  },
];

async function seedCertificationTaxonomy(): Promise<void> {
  const industry = await prisma.industry.upsert({
    where: { code: DEFAULT_INDUSTRY.code },
    update: { name: DEFAULT_INDUSTRY.name },
    create: DEFAULT_INDUSTRY,
  });

  for (const [index, name] of CERTIFICATION_CATEGORIES.entries()) {
    const code = `cert-category-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    await prisma.category.upsert({
      where: { code },
      update: { name, order: index, industryId: industry.id },
      create: { code, name, order: index, industryId: industry.id },
    });
  }

  for (const [index, name] of CERTIFICATION_LEVELS.entries()) {
    const code = `cert-level-${name.toLowerCase()}`;
    await prisma.certificationLevel.upsert({
      where: { code },
      update: { name, order: index },
      create: { code, name, order: index },
    });
  }

  console.log(
    `Seeded 1 industry, ${CERTIFICATION_CATEGORIES.length} certification categories, ${CERTIFICATION_LEVELS.length} certification levels.`,
  );
}

async function seedCertificationAuthorities(): Promise<void> {
  for (const authority of CERTIFICATION_AUTHORITIES) {
    await prisma.certificationAuthority.upsert({
      where: { code: authority.code },
      update: authority,
      create: authority,
    });
  }
  console.log(`Seeded ${CERTIFICATION_AUTHORITIES.length} certification authorities.`);
}

async function main(): Promise<void> {
  await seedPermissions();
  await seedRoles();
  await seedCertificationTaxonomy();
  await seedCertificationAuthorities();
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
