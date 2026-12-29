/**
 * Archives one approved, platform-owned blueprint version through the
 * application's own workflow (`BlueprintDiscoveryService.archiveVersion`),
 * for when no signed-in screen is at hand. It writes nothing itself: the
 * service checks the state, locks the request, and saves the version, the
 * request and the audit entry in one transaction.
 *
 * The person named must hold the permission the API asks for
 * (`certification.template.verify`), and the audit entry says that the change
 * came from this script.
 *
 * Usage (only shows what would happen without --apply):
 *   npx ts-node scripts/archive-blueprint-version.ts \
 *     --request <id> --version <number> --actor <user id> --reason "<why>" [--apply]
 */
import * as path from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { PermissionResolutionService } from '../src/auth/permission-resolution.service';
import { AiUsageService } from '../src/modules/ai/ai-usage.service';
import { BlueprintDiscoveryService } from '../src/modules/ai/blueprint-discovery.service';
import { CertificationSourcePolicyService } from '../src/modules/ai/certification-source-policy.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { AuthoritySourcePoliciesService } from '../src/modules/platform-governance/authority-source-policies.service';
import { AdminPrismaService } from '../src/prisma/admin-prisma.service';

loadDotenv({ path: path.resolve(__dirname, '../.env') });
loadDotenv({ path: path.resolve(__dirname, '../../.env') });

function option(name: string): string {
  const value = process.argv[process.argv.indexOf(`--${name}`) + 1];
  if (!process.argv.includes(`--${name}`) || !value?.trim())
    throw new Error(`--${name} is needed.`);
  return value;
}

/** Archiving touches neither storage, queue, quota nor a tenant connection; reaching for one is a mistake. */
const unused = new Proxy(
  {},
  {
    get: (_target, name) => {
      throw new Error(`Archiving must not use "${String(name)}".`);
    },
  },
) as never;

async function main(): Promise<void> {
  const requestId = option('request');
  const versionNumber = Number(option('version'));
  const actorUserId = option('actor');
  const reason = option('reason');

  const admin = new AdminPrismaService({
    get: () => process.env.APP_ADMIN_DATABASE_URL,
  } as never);
  try {
    const roles = await admin.userRole.findMany({
      where: {
        userId: actorUserId,
        status: 'active',
        deletedAt: null,
        academyId: null,
        corporateId: null,
        role: { scope: 'platform', type: 'system' },
      },
      select: { role: { select: { name: true } } },
    });
    const permissions = new PermissionResolutionService().permissionsOf(
      'platform',
      roles.map(({ role }) => role.name),
    );
    if (!permissions.has('certification.template.verify')) {
      throw new Error('This person may not archive templates (certification.template.verify).');
    }

    const audit = new AuditService(admin);
    const service = new BlueprintDiscoveryService(
      admin,
      unused,
      audit,
      new AiUsageService(admin, unused),
      unused,
      unused,
      new CertificationSourcePolicyService(new AuthoritySourcePoliciesService(admin, audit)),
    );
    const ctx = { actorUserId, via: 'scripts/archive-blueprint-version.ts' };
    const show = async () => {
      const request = await service.getByIdOrThrow(ctx, requestId);
      console.log(
        `${request.certification?.name}: request "${request.status}", current version ${request.currentVersionId ?? 'none'}`,
      );
      for (const v of request.versions) {
        console.log(
          `  version ${v.versionNumber} (${v.id}): ${v.status}, ${v.result.domains.length} domains`,
        );
      }
      return request;
    };

    const before = await show();
    const version = before.versions.find((v) => v.versionNumber === versionNumber);
    if (!version) throw new Error(`Version ${versionNumber} does not exist.`);
    if (!process.argv.includes('--apply')) {
      console.log(`Would archive version ${versionNumber}. Nothing was changed; add --apply.`);
      return;
    }
    await service.archiveVersion(ctx, requestId, version.id, { note: reason });
    console.log(`Archived version ${versionNumber}.`);
    await show();
  } finally {
    await admin.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
