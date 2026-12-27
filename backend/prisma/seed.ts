/**
 * Idempotent seed data for Milestone 03's identity/RBAC schema (the
 * permission catalogue, the Platform/Academy/Corporate/Candidate system
 * role templates, and their role_permissions mappings), Milestone 06's
 * certification taxonomy/authority reference data (one umbrella Industry +
 * its Category children, illustrative CertificationLevel rows, and the
 * brief's own named example Certification Authorities), and Milestone 11's
 * starter subscription plan catalogue.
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
import { FEATURE_KEYS } from '../src/modules/subscriptions/feature-keys.catalogue';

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
  {
    code: 'ISC2',
    name: 'ISC2',
    shortName: 'ISC2',
    type: 'professional_body' as const,
    officialWebsite: 'https://www.isc2.org',
  },
  {
    code: 'EC-COUNCIL',
    name: 'EC-Council',
    shortName: 'EC-Council',
    type: 'certification_body' as const,
    officialWebsite: 'https://www.eccouncil.org',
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

/**
 * Milestone 11 §5 — a few concrete starter plans so the catalogue is not
 * empty the day this milestone lands, drawn from the brief's own
 * illustrative "Starter/Professional/Enterprise"-style tiering and
 * `feature-keys.catalogue.ts`'s feature list. Not an invented pricing
 * policy — `priceAmount` here is a placeholder magnitude, not a real
 * commercial decision (brief §17 explicitly defers real
 * billing/payment to "M12"). Idempotent at the *plan* level (upsert by
 * `code`); a plan's first version is only ever created once — re-running
 * this seed never bumps an existing plan to a new version, since that
 * would collide with `PlansAdminService.createVersion`'s own "always a
 * brand-new version, never edited in place" invariant.
 */
interface SeedPlanEntitlement {
  featureKey: string;
  featureName: string;
  limitType: 'boolean' | 'numeric' | 'usage';
  limitValue?: number;
  unlimited?: boolean;
  enabled?: boolean;
}

interface SeedPlan {
  code: string;
  name: string;
  description: string;
  audience: 'academy' | 'corporate';
  billingInterval: 'monthly' | 'annual';
  trialDurationDays?: number;
  priceAmount: number;
  entitlements: SeedPlanEntitlement[];
}

const SEED_PLANS: SeedPlan[] = [
  {
    code: 'academy-starter',
    name: 'Academy Starter',
    description: 'Entry-level plan for a single Academy getting started on the platform.',
    audience: 'academy',
    billingInterval: 'monthly',
    trialDurationDays: 14,
    priceAmount: 49,
    entitlements: [
      {
        featureKey: FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS,
        featureName: 'Staff accounts',
        limitType: 'numeric',
        limitValue: 3,
      },
      {
        featureKey: FEATURE_KEYS.CANDIDATE_ACCOUNTS,
        featureName: 'Candidate accounts',
        limitType: 'numeric',
        limitValue: 50,
      },
      {
        featureKey: FEATURE_KEYS.EXAM_ATTEMPTS,
        featureName: 'Exam attempts per period',
        limitType: 'numeric',
        limitValue: 200,
      },
      {
        featureKey: FEATURE_KEYS.PUBLISHED_EXAMINATIONS,
        featureName: 'Published examinations',
        limitType: 'numeric',
        limitValue: 5,
      },
      {
        featureKey: FEATURE_KEYS.QUESTION_BANK_CAPACITY,
        featureName: 'Question bank capacity',
        limitType: 'numeric',
        limitValue: 500,
      },
      {
        featureKey: FEATURE_KEYS.ACTIVE_CERTIFICATIONS,
        featureName: 'Active certifications',
        limitType: 'numeric',
        limitValue: 2,
      },
      {
        featureKey: FEATURE_KEYS.ADVANCED_ANALYTICS,
        featureName: 'Advanced analytics',
        limitType: 'boolean',
        enabled: false,
      },
      {
        featureKey: FEATURE_KEYS.CUSTOM_EXAMINATION_CREATION,
        featureName: 'Custom examination creation',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.EXAMINATION_SCHEDULING,
        featureName: 'Examination scheduling',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.BRANDING_CUSTOMIZATION,
        featureName: 'Branding customization',
        limitType: 'boolean',
        enabled: false,
      },
      {
        featureKey: FEATURE_KEYS.API_ACCESS,
        featureName: 'API access',
        limitType: 'boolean',
        enabled: false,
      },
      {
        featureKey: FEATURE_KEYS.EXPORT_FUNCTIONALITY,
        featureName: 'Export functionality',
        limitType: 'boolean',
        enabled: false,
      },
    ],
  },
  {
    code: 'academy-professional',
    name: 'Academy Professional',
    description:
      'Growth-tier plan for an established Academy with multiple staff and higher volume.',
    audience: 'academy',
    billingInterval: 'monthly',
    priceAmount: 199,
    entitlements: [
      {
        featureKey: FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS,
        featureName: 'Staff accounts',
        limitType: 'numeric',
        limitValue: 15,
      },
      {
        featureKey: FEATURE_KEYS.CANDIDATE_ACCOUNTS,
        featureName: 'Candidate accounts',
        limitType: 'numeric',
        limitValue: 500,
      },
      {
        featureKey: FEATURE_KEYS.EXAM_ATTEMPTS,
        featureName: 'Exam attempts per period',
        limitType: 'numeric',
        limitValue: 2000,
      },
      {
        featureKey: FEATURE_KEYS.PUBLISHED_EXAMINATIONS,
        featureName: 'Published examinations',
        limitType: 'numeric',
        limitValue: 25,
      },
      {
        featureKey: FEATURE_KEYS.QUESTION_BANK_CAPACITY,
        featureName: 'Question bank capacity',
        limitType: 'numeric',
        limitValue: 5000,
      },
      {
        featureKey: FEATURE_KEYS.ACTIVE_CERTIFICATIONS,
        featureName: 'Active certifications',
        limitType: 'numeric',
        limitValue: 10,
      },
      {
        featureKey: FEATURE_KEYS.ADVANCED_ANALYTICS,
        featureName: 'Advanced analytics',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.CUSTOM_EXAMINATION_CREATION,
        featureName: 'Custom examination creation',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.EXAMINATION_SCHEDULING,
        featureName: 'Examination scheduling',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.BRANDING_CUSTOMIZATION,
        featureName: 'Branding customization',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.API_ACCESS,
        featureName: 'API access',
        limitType: 'boolean',
        enabled: false,
      },
      {
        featureKey: FEATURE_KEYS.EXPORT_FUNCTIONALITY,
        featureName: 'Export functionality',
        limitType: 'boolean',
      },
    ],
  },
  {
    code: 'academy-enterprise',
    name: 'Academy Enterprise',
    description: 'Unlimited-scale plan for large multi-program Academies.',
    audience: 'academy',
    billingInterval: 'annual',
    priceAmount: 1999,
    entitlements: [
      {
        featureKey: FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS,
        featureName: 'Staff accounts',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.CANDIDATE_ACCOUNTS,
        featureName: 'Candidate accounts',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.EXAM_ATTEMPTS,
        featureName: 'Exam attempts per period',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.PUBLISHED_EXAMINATIONS,
        featureName: 'Published examinations',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.QUESTION_BANK_CAPACITY,
        featureName: 'Question bank capacity',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.ACTIVE_CERTIFICATIONS,
        featureName: 'Active certifications',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.ADVANCED_ANALYTICS,
        featureName: 'Advanced analytics',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.CUSTOM_EXAMINATION_CREATION,
        featureName: 'Custom examination creation',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.EXAMINATION_SCHEDULING,
        featureName: 'Examination scheduling',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.BRANDING_CUSTOMIZATION,
        featureName: 'Branding customization',
        limitType: 'boolean',
      },
      { featureKey: FEATURE_KEYS.API_ACCESS, featureName: 'API access', limitType: 'boolean' },
      {
        featureKey: FEATURE_KEYS.EXPORT_FUNCTIONALITY,
        featureName: 'Export functionality',
        limitType: 'boolean',
      },
    ],
  },
  {
    code: 'corporate-team',
    name: 'Corporate Team',
    description:
      'Entry-level plan for a Corporate account assigning certifications to a single team.',
    audience: 'corporate',
    billingInterval: 'monthly',
    trialDurationDays: 14,
    priceAmount: 99,
    entitlements: [
      {
        featureKey: FEATURE_KEYS.CORPORATE_EMPLOYEES,
        featureName: 'Employee accounts',
        limitType: 'numeric',
        limitValue: 50,
      },
      {
        featureKey: FEATURE_KEYS.CORPORATE_DEPARTMENTS,
        featureName: 'Departments',
        limitType: 'numeric',
        limitValue: 5,
      },
      {
        featureKey: FEATURE_KEYS.BULK_EMPLOYEE_MANAGEMENT,
        featureName: 'Bulk employee management',
        limitType: 'boolean',
        enabled: false,
      },
      {
        featureKey: FEATURE_KEYS.CORPORATE_REPORTING,
        featureName: 'Corporate reporting',
        limitType: 'boolean',
      },
    ],
  },
  {
    code: 'corporate-enterprise',
    name: 'Corporate Enterprise',
    description: 'Unlimited-scale plan for large Corporate accounts across many departments.',
    audience: 'corporate',
    billingInterval: 'annual',
    priceAmount: 2999,
    entitlements: [
      {
        featureKey: FEATURE_KEYS.CORPORATE_EMPLOYEES,
        featureName: 'Employee accounts',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.CORPORATE_DEPARTMENTS,
        featureName: 'Departments',
        limitType: 'numeric',
        unlimited: true,
      },
      {
        featureKey: FEATURE_KEYS.BULK_EMPLOYEE_MANAGEMENT,
        featureName: 'Bulk employee management',
        limitType: 'boolean',
      },
      {
        featureKey: FEATURE_KEYS.CORPORATE_REPORTING,
        featureName: 'Corporate reporting',
        limitType: 'boolean',
      },
    ],
  },
];

async function seedSubscriptionPlans(): Promise<void> {
  let versionsCreated = 0;
  for (const seedPlan of SEED_PLANS) {
    const plan = await prisma.subscriptionPlan.upsert({
      where: { code: seedPlan.code },
      update: {
        name: seedPlan.name,
        description: seedPlan.description,
        audience: seedPlan.audience,
      },
      create: {
        code: seedPlan.code,
        name: seedPlan.name,
        description: seedPlan.description,
        audience: seedPlan.audience,
      },
    });

    const existingVersion = await prisma.subscriptionPlanVersion.findFirst({
      where: { planId: plan.id },
    });
    if (existingVersion) {
      continue;
    }
    await prisma.subscriptionPlanVersion.create({
      data: {
        planId: plan.id,
        versionNumber: 1,
        billingInterval: seedPlan.billingInterval,
        trialDurationDays: seedPlan.trialDurationDays,
        priceAmount: seedPlan.priceAmount,
        priceCurrency: 'USD',
        status: 'active',
        isCurrent: true,
        entitlements: {
          create: seedPlan.entitlements.map((e) => ({
            featureKey: e.featureKey,
            featureName: e.featureName,
            limitType: e.limitType,
            limitValue: e.unlimited ? null : (e.limitValue ?? null),
            unlimited: e.unlimited ?? false,
            enabled: e.enabled ?? true,
          })),
        },
      },
    });
    versionsCreated += 1;
  }
  console.log(
    `Seeded ${SEED_PLANS.length} subscription plans (${versionsCreated} new initial version(s)).`,
  );
}

async function main(): Promise<void> {
  await seedPermissions();
  await seedRoles();
  await seedCertificationTaxonomy();
  await seedCertificationAuthorities();
  await seedSubscriptionPlans();
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
