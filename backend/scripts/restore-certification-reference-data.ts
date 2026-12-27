/**
 * Controlled, one-off recovery utility — NOT a recurring seed mechanism.
 *
 * On 2026-12-27 the demo/QA data cleanup (commit `c3a3261`) emptied the
 * frontend's own browser-localStorage demo dataset
 * (`src/data/seed/certifications/*.json`), which is where the real
 * Certification catalogue (PMP, CCNA, AWS SAA, …) and the AI Blueprint
 * Discovery research behind a handful of them had lived — those records
 * were never written to the real Postgres database at all. The 7
 * Certification Authorities were never affected; they are permanently
 * seeded by `prisma/seed.ts` and remain live.
 *
 * This script restores the legitimate catalogue content preserved in
 * `demo-seed-backup-2026-12-27/certifications/` into the real
 * `certifications`, `blueprint_discovery_requests` and
 * `blueprint_draft_versions` tables. See
 * docs/CERTIFICATION_REFERENCE_DATA_RECOVERY_AUDIT.md and
 * docs/CERTIFICATION_REFERENCE_DATA_RESTORE_REPORT.md for the full
 * reasoning, including why administrative exam parameters (duration,
 * question count, scoring) are deliberately NOT restored here (no real
 * Academy exists yet to own an `Examination`/`ExaminationVersion`, and one
 * must not be fabricated to hold this data).
 *
 * Explicitly excludes every row tied to the backup's own self-flagged
 * fictional authority (`PRV-SAMPLE`, `"illustrative": true`) and its two
 * certifications / one blueprint.
 *
 * Usage:
 *   npm run db:restore-certification-reference-data -- --dry-run
 *   npm run db:restore-certification-reference-data
 *
 * Idempotent: re-running after a successful run finds every row already
 * present (matched by authorityId+name for certifications, by
 * certificationId for blueprint discovery requests) and reports it as
 * skipped rather than duplicating it.
 */
import {
  PrismaClient,
  Prisma,
  type BlueprintStatus,
  type CertificationStatus,
} from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');
const RESTORE_ACTOR_EMAIL = 'mdatta@vendorcert.local';

const BACKUP_DIR = path.join(__dirname, '..', '..', 'demo-seed-backup-2026-12-27', 'certifications');

interface BackupCertification {
  id: string;
  providerId: string;
  name: string;
  code: string;
  category: string;
  level: string;
  description: string;
  officialWebsite: string | null;
  officialExamGuideUrl: string | null;
  tags: string[];
}

// Matches src/types/certifications.ts's BlueprintField<T> exactly — the
// backup JSON was authored against that same shape, and the Platform
// Admin frontend's provenance/chip rendering (src/services/blueprints,
// src/features/admin/blueprints) is built to read it. Preserved verbatim
// here (not flattened) so that real shape survives into the database.
interface EvidenceField<T> {
  state: string;
  value: T | null;
  evidenceIds?: string[];
  origin?: string;
  verification?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  note?: string;
}

interface BackupTopic {
  id: string;
  code: string;
  title: string;
}

interface BackupDomain {
  id: string;
  code: string;
  name: string;
  description?: EvidenceField<string>;
  weight?: EvidenceField<number>;
  topics?: BackupTopic[];
  topicsEvidenceIds?: string[];
  recommendedMockQuestionCount?: EvidenceField<number>;
}

interface BackupBlueprintVersion {
  id: string;
  label: string;
  versionNumber: string;
  status: string;
  supersedesVersionId: string | null;
  domains?: BackupDomain[];
}

interface BackupBlueprint {
  id: string;
  certificationId: string;
  versions: BackupBlueprintVersion[];
}

// Only the 9 real authority codes the backup's providers.json uses, mapped
// to the real `certification_authorities.code` values already live (7
// pre-existing + ISC2/EC-COUNCIL added to prisma/seed.ts alongside this
// restoration). PRV-SAMPLE is the backup's own self-flagged fictional
// authority and is intentionally absent from this map.
const PROVIDER_TO_AUTHORITY_CODE: Record<string, string> = {
  'PRV-PMI': 'PMI',
  'PRV-CISCO': 'CISCO',
  'PRV-AWS': 'AWS',
  'PRV-MSFT': 'MICROSOFT',
  'PRV-ISACA': 'ISACA',
  'PRV-COMPTIA': 'COMPTIA',
  'PRV-PEOPLECERT': 'PEOPLECERT',
  'PRV-ISC2': 'ISC2',
  'PRV-ECCOUNCIL': 'EC-COUNCIL',
};

// The backup's free-text category labels, mapped to the real seeded
// `categories.name` values (prisma/seed.ts's CERTIFICATION_CATEGORIES).
// "IT Governance & Risk" and "IT Service Management" have no exact seeded
// counterpart; "Other" likewise. Mapped to the closest real category
// rather than left to guess a new one — documented in the restore report.
// Category is a soft internal taxonomy field, not an official certification
// detail, so a reasonable best-fit mapping is not "inventing an official
// requirement".
const CATEGORY_MAP: Record<string, string> = {
  'Project Management': 'Project Management',
  Networking: 'Networking',
  'Cloud Computing': 'Cloud Computing',
  Cybersecurity: 'Cybersecurity',
  'IT Service Management': 'Quality and Process Improvement',
  'IT Governance & Risk': 'IT and Technology',
  Other: 'IT and Technology',
};

const BLUEPRINT_STATUS_MAP: Record<string, BlueprintStatus> = {
  Draft: 'draft',
  'Needs Review': 'under_review',
  'AI Research Completed': 'generated',
  Superseded: 'archived',
  Published: 'approved',
};

const CERTIFICATION_STATUS_MAP: Record<string, CertificationStatus> = {
  Active: 'active',
};

function readJson<T>(fileName: string): T {
  const filePath = path.join(BACKUP_DIR, fileName);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

function fieldValue<T>(field: EvidenceField<T> | undefined): T | null {
  return field?.value ?? null;
}

const EMPTY_FIELD = (): EvidenceField<never> => ({
  state: 'unknown',
  value: null,
  evidenceIds: [],
  origin: 'ai-extraction',
  verification: 'unverified',
});

/**
 * Passes a domain's structured research through close to verbatim —
 * `BlueprintDraftVersion.domains` is schemaless `Json`, and the Platform
 * Admin frontend's `BlueprintDomain`/`BlueprintField<T>` types (and their
 * provenance-chip rendering) were built against exactly this shape. Only
 * normalizes missing optional sub-fields to a safe default so the frontend
 * never has to null-check deeper than `domains[i]` itself.
 */
function transformDomain(d: BackupDomain): {
  id: string;
  code: string;
  name: string;
  description: EvidenceField<string>;
  weight: EvidenceField<number>;
  topics: BackupTopic[];
  topicsEvidenceIds: string[];
  recommendedMockQuestionCount: EvidenceField<number>;
} {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    description: d.description ?? EMPTY_FIELD(),
    weight: d.weight ?? EMPTY_FIELD(),
    topics: d.topics ?? [],
    topicsEvidenceIds: d.topicsEvidenceIds ?? [],
    recommendedMockQuestionCount: d.recommendedMockQuestionCount ?? EMPTY_FIELD(),
  };
}

function computeFlags(domains: BackupDomain[]): string[] {
  const flags: string[] = [];
  for (const d of domains) {
    if (d.weight && d.weight.state !== 'known') {
      flags.push(`Domain ${d.code} (${d.name}) weight: ${d.weight.state}.`);
    }
    if (d.description && d.description.state !== 'known' && d.description.state !== 'not-applicable') {
      flags.push(`Domain ${d.code} (${d.name}) description: ${d.description.state}.`);
    }
  }
  return flags;
}

async function main(): Promise<void> {
  console.log(`Restoring certification reference data. Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}.`);

  const actor = await prisma.user.findUnique({ where: { email: RESTORE_ACTOR_EMAIL } });
  if (!actor) {
    console.error(
      `No local user found for ${RESTORE_ACTOR_EMAIL}. This script attributes every restored row and audit log entry to a real signed-in admin; have them sign in once first, or edit RESTORE_ACTOR_EMAIL.`,
    );
    process.exitCode = 1;
    return;
  }

  const authorities = await prisma.certificationAuthority.findMany();
  const authorityByCode = new Map(authorities.map((a) => [a.code, a]));
  for (const code of Object.values(PROVIDER_TO_AUTHORITY_CODE)) {
    if (!authorityByCode.has(code)) {
      console.error(
        `Certification authority '${code}' not found. Run \`npm run db:seed\` first (it must already include ISC2/EC-COUNCIL).`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const categories = await prisma.category.findMany();
  const categoryByName = new Map(categories.map((c) => [c.name, c]));

  const backupCertifications = readJson<BackupCertification[]>('certifications.json').filter(
    (c) => c.providerId !== 'PRV-SAMPLE',
  );
  const backupBlueprints = readJson<BackupBlueprint[]>('blueprints.json').filter(
    (b) => b.id !== 'BP-SAMPLE-SVC',
  );

  const summary = {
    certifications: { inserted: 0, skipped: 0 },
    discoveryRequests: { inserted: 0, skipped: 0 },
    draftVersions: { inserted: 0 },
  };

  const certificationIdMap = new Map<string, string>(); // backup id -> real id

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // --- Certifications ---
    for (const bc of backupCertifications) {
      const authorityCode = PROVIDER_TO_AUTHORITY_CODE[bc.providerId];
      if (!authorityCode) {
        console.warn(`  [warn] No authority mapping for provider ${bc.providerId}; skipping ${bc.name}.`);
        continue;
      }
      const authority = authorityByCode.get(authorityCode)!;

      const existing = await tx.certification.findFirst({
        where: { ownerType: 'platform', authorityId: authority.id, name: bc.name },
      });
      if (existing) {
        console.log(`  [skip] Certification already exists: ${bc.name} (${existing.id})`);
        certificationIdMap.set(bc.id, existing.id);
        summary.certifications.skipped += 1;
        continue;
      }

      const categoryName = CATEGORY_MAP[bc.category];
      const category = categoryName ? categoryByName.get(categoryName) : undefined;

      const created = await tx.certification.create({
        data: {
          ownerType: 'platform',
          name: bc.name,
          code: bc.code && bc.code.trim().length > 0 ? bc.code.trim() : undefined,
          authorityId: authority.id,
          categoryId: category?.id,
          level: bc.level && bc.level !== 'Not recorded' ? bc.level : undefined,
          description: bc.description,
          officialUrl: bc.officialWebsite ?? undefined,
          officialExamUrl: bc.officialExamGuideUrl ?? undefined,
          skills: bc.tags ?? [],
          status: CERTIFICATION_STATUS_MAP[bc.category as never] ?? 'active',
          createdByUserId: actor.id,
        },
      });
      certificationIdMap.set(bc.id, created.id);
      summary.certifications.inserted += 1;
      console.log(`  [insert] Certification: ${bc.name} (${created.id}) under ${authorityCode}`);

      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: 'certification.restore',
          targetType: 'certification',
          targetId: created.id,
          metadata: {
            source: 'demo-seed-backup-2026-12-27/certifications/certifications.json',
            backupId: bc.id,
            restoredAt: new Date().toISOString(),
            via: 'scripts/restore-certification-reference-data.ts',
          },
        },
      });
    }

    // --- Blueprint discovery requests + draft versions ---
    for (const bp of backupBlueprints) {
      const realCertificationId = certificationIdMap.get(bp.certificationId);
      if (!realCertificationId) {
        console.warn(`  [warn] No real certification found for blueprint ${bp.id} (${bp.certificationId}); skipping.`);
        continue;
      }

      const existingRequest = await tx.blueprintDiscoveryRequest.findFirst({
        where: { certificationId: realCertificationId, academyId: null },
      });
      if (existingRequest) {
        console.log(`  [skip] Blueprint discovery request already exists for ${bp.id} (${existingRequest.id})`);
        summary.discoveryRequests.skipped += 1;
        continue;
      }

      // Walk the lineage newest -> oldest (the newest version is the one no
      // other version's supersedesVersionId points at), then reverse for
      // chronological (oldest -> newest) insertion order.
      const versions = [...bp.versions];
      const byId = new Map(versions.map((v) => [v.id, v]));
      const supersededIds = new Set(versions.map((v) => v.supersedesVersionId).filter(Boolean));
      const newest = versions.find((v) => !supersededIds.has(v.id)) ?? versions[0];
      const newestToOldest: BackupBlueprintVersion[] = [];
      let cursor: BackupBlueprintVersion | undefined = newest;
      while (cursor) {
        newestToOldest.push(cursor);
        cursor = cursor.supersedesVersionId ? byId.get(cursor.supersedesVersionId) : undefined;
      }
      const chronological = newestToOldest.reverse();
      const latestVersion = chronological[chronological.length - 1];
      if (!latestVersion) {
        console.warn(`  [warn] Blueprint ${bp.id} has no versions; skipping.`);
        continue;
      }

      const requestStatus = BLUEPRINT_STATUS_MAP[latestVersion.status] ?? 'draft';
      const discoveryRequest = await tx.blueprintDiscoveryRequest.create({
        data: {
          certificationId: realCertificationId,
          academyId: null,
          requestedByUserId: actor.id,
          status: requestStatus,
        },
      });
      summary.discoveryRequests.inserted += 1;
      console.log(`  [insert] Blueprint discovery request for ${bp.id} (${discoveryRequest.id})`);

      let previousRealVersionId: string | null = null;
      let lastRealVersionId: string | null = null;
      for (const [index, v] of chronological.entries()) {
        const domains = (v.domains ?? []).map(transformDomain);
        const knownWeights = (v.domains ?? [])
          .map((d) => fieldValue(d.weight))
          .filter((w): w is number => typeof w === 'number');
        const weightingComplete =
          knownWeights.length === (v.domains ?? []).length && knownWeights.length > 0;
        const weightingTotal = knownWeights.length > 0 ? knownWeights.reduce((a, b) => a + b, 0) : null;

        const draftVersionData: Prisma.BlueprintDraftVersionUncheckedCreateInput = {
          discoveryRequestId: discoveryRequest.id,
          versionNumber: index + 1,
          status: BLUEPRINT_STATUS_MAP[v.status] ?? 'draft',
          domains: domains as unknown as Prisma.InputJsonValue,
          weightingComplete,
          weightingTotal: weightingTotal ?? undefined,
          flags: computeFlags(v.domains ?? []) as Prisma.InputJsonValue,
          supersedesVersionId: previousRealVersionId ?? undefined,
        };
        const created: { id: string } = await tx.blueprintDraftVersion.create({
          data: draftVersionData,
        });
        summary.draftVersions.inserted += 1;
        console.log(`    [insert] Draft version ${index + 1} (${v.label}) -> ${created.id}`);
        previousRealVersionId = created.id;
        lastRealVersionId = created.id;
      }

      if (lastRealVersionId) {
        await tx.blueprintDiscoveryRequest.update({
          where: { id: discoveryRequest.id },
          data: { currentVersionId: lastRealVersionId },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: 'blueprint_discovery.restore',
          targetType: 'blueprint_discovery_request',
          targetId: discoveryRequest.id,
          metadata: {
            source: 'demo-seed-backup-2026-12-27/certifications/blueprints.json',
            backupId: bp.id,
            versionsRestored: chronological.length,
            restoredAt: new Date().toISOString(),
            via: 'scripts/restore-certification-reference-data.ts',
          },
        },
      });
    }

    if (DRY_RUN) {
      throw new DryRunAbort();
    }
  }).catch((error) => {
    if (!(error instanceof DryRunAbort)) {
      throw error;
    }
  });

  console.log('\n--- Summary ---');
  console.log(`Certifications:          inserted ${summary.certifications.inserted}, skipped ${summary.certifications.skipped}`);
  console.log(`Blueprint discovery reqs: inserted ${summary.discoveryRequests.inserted}, skipped ${summary.discoveryRequests.skipped}`);
  console.log(`Blueprint draft versions: inserted ${summary.draftVersions.inserted}`);
  if (DRY_RUN) {
    console.log('\nDRY RUN — nothing was written. Re-run without --dry-run to apply.');
  }
}

class DryRunAbort extends Error {}

main()
  .catch((error) => {
    if (error instanceof DryRunAbort) {
      return;
    }
    console.error('restore-certification-reference-data failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
