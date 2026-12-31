/**
 * Imports the recovered certification catalogue and exam blueprints into the
 * official template tables, as unverified drafts.
 *
 *   npm run db:import-recovered-blueprints                 show what would be written
 *   npm run db:import-recovered-blueprints -- --apply      write it to vendor_cert_test
 *   ... -- --apply --database=<name>                       any other database, only by name
 *
 * It only adds. What it finds is left as it is, so edits made since are kept:
 *   authority      by code
 *   certification  by authority and code, or name
 *   exam           by certification and code
 *   template       by exam (the database allows one official template per exam)
 *   version        by import_ref, which is unique
 * Everything runs in one transaction, one import at a time.
 *
 * Each version's author is an account without any role that cannot sign in, so
 * that no real person is recorded as having prepared it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type CertificationAuthorityType, type Prisma, PrismaClient } from '@prisma/client';
import { writeDomains } from '../src/modules/certification-templates/template-content';
import {
  type BackupSource,
  type BackupVersion,
  convertVersion,
  hasContent,
  inOrder,
} from './recovered-blueprints';
import { TEST_DATABASE, loadEnvironment } from './test-database-url';

const BACKUP = resolve(__dirname, '../../demo-seed-backup-2026-12-27/certifications');
const SOURCE = 'demo-seed-backup-2026-12-27/certifications';
const ACCOUNT = 'blueprint-import@system.invalid';

/** The backup's authorities by the codes `prisma/seed.ts` uses. The fictional PRV-SAMPLE is left out on purpose. */
const AUTHORITY_CODES: Record<string, string> = {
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
const AUTHORITY_TYPES: Record<string, CertificationAuthorityType> = {
  'Certification body': 'certification_body',
  'Professional body': 'professional_body',
  'Technology vendor': 'technology_vendor',
};

interface BackupProvider {
  id: string;
  name: string;
  shortName: string;
  type: string;
  officialWebsite: string | null;
  description: string;
}
interface BackupCertification {
  id: string;
  providerId: string;
  name: string;
  code: string;
  level: string;
  description: string;
  officialWebsite: string | null;
  officialExamGuideUrl: string | null;
  tags?: string[];
}
interface BackupBlueprint {
  id: string;
  certificationId: string;
  templateCode: string;
  title: string;
  versions: BackupVersion[];
}

const read = <T>(name: string): T[] =>
  JSON.parse(readFileSync(resolve(BACKUP, `${name}.json`), 'utf8')) as T[];

export type ImportCounts = Record<
  'authorities' | 'certifications' | 'exams' | 'templates' | 'versions',
  { added: number; present: number }
> & { withoutContent: string[] };

export async function importRecoveredBlueprints(
  tx: Prisma.TransactionClient,
): Promise<ImportCounts> {
  // Two imports at once would both find nothing.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('recovered-blueprint-import'))`;
  const none = () => ({ added: 0, present: 0 });
  const counts: ImportCounts = {
    authorities: none(),
    certifications: none(),
    exams: none(),
    templates: none(),
    versions: none(),
    withoutContent: [],
  };
  const sources = new Map(read<BackupSource>('blueprint-sources').map((s) => [s.id, s]));
  const account =
    (await tx.user.findUnique({ where: { email: ACCOUNT } })) ??
    (await tx.user.create({
      data: { email: ACCOUNT, displayName: 'Recovered blueprint import', status: 'inactive' },
    }));
  const record = (action: string, targetType: string, targetId: string, backupId: string) =>
    tx.auditLog.create({
      data: {
        actorUserId: account.id,
        action,
        targetType,
        targetId,
        metadata: { source: SOURCE, backupId },
      },
    });

  const authorityIds = new Map<string, string>();
  for (const p of read<BackupProvider>('providers')) {
    const code = AUTHORITY_CODES[p.id];
    if (!code) continue;
    let authority = await tx.certificationAuthority.findUnique({ where: { code } });
    if (authority) counts.authorities.present++;
    else {
      if (!AUTHORITY_TYPES[p.type]) throw new Error(`Unknown kind of authority: ${p.type}`);
      authority = await tx.certificationAuthority.create({
        data: {
          code,
          name: p.name,
          shortName: p.shortName,
          type: AUTHORITY_TYPES[p.type],
          description: p.description,
          officialWebsite: p.officialWebsite,
        },
      });
      counts.authorities.added++;
      await record('certification_authority.import', 'certification_authority', authority.id, p.id);
    }
    authorityIds.set(p.id, authority.id);
  }

  const certifications = new Map<string, { id: string; name: string; authorityId: string }>();
  for (const c of read<BackupCertification>('certifications')) {
    const authorityId = authorityIds.get(c.providerId);
    if (!authorityId) continue;
    const code = c.code.trim() || null;
    let certification = await tx.certification.findFirst({
      where: {
        ownerType: 'platform',
        authorityId,
        OR: [{ name: c.name }, ...(code ? [{ code }] : [])],
      },
    });
    if (certification) counts.certifications.present++;
    else {
      certification = await tx.certification.create({
        data: {
          ownerType: 'platform',
          authorityId,
          name: c.name,
          code,
          level: c.level === 'Not recorded' ? null : c.level,
          description: c.description,
          officialUrl: c.officialWebsite,
          officialExamUrl: c.officialExamGuideUrl,
          skills: c.tags ?? [],
          status: 'active',
          createdByUserId: account.id,
        },
      });
      counts.certifications.added++;
      await record('certification.import', 'certification', certification.id, c.id);
    }
    certifications.set(c.id, { id: certification.id, name: certification.name, authorityId });
  }

  for (const blueprint of read<BackupBlueprint>('blueprints')) {
    const certification = certifications.get(blueprint.certificationId);
    if (!certification) continue;
    const versions = inOrder(blueprint.versions).filter(hasContent);
    if (!versions.length) {
      counts.withoutContent.push(certification.name);
      continue;
    }

    const examCode = versions.at(-1)!.identity.examCode?.value as string;
    let exam = await tx.certificationExam.findFirst({
      where: { certificationId: certification.id, code: examCode },
    });
    if (exam) counts.exams.present++;
    else {
      exam = await tx.certificationExam.create({
        data: {
          certificationId: certification.id,
          ownerType: 'platform',
          authorityId: certification.authorityId,
          code: examCode,
          name: certification.name,
          status: 'active',
          createdByUserId: account.id,
        },
      });
      counts.exams.added++;
      await record('certification_exam.import', 'certification_exam', exam.id, blueprint.id);
    }

    let template = await tx.certificationTemplate.findFirst({
      where: { kind: 'official', certificationExamId: exam.id },
    });
    if (template) counts.templates.present++;
    else {
      template = await tx.certificationTemplate.create({
        data: {
          kind: 'official',
          certificationExamId: exam.id,
          certificationId: certification.id,
          authorityId: certification.authorityId,
          code: blueprint.templateCode,
          title: `${certification.name} exam blueprint`,
          createdByUserId: account.id,
        },
      });
      counts.templates.added++;
      await record(
        'certification_template.import',
        'certification_template',
        template.id,
        blueprint.id,
      );
    }

    for (const backup of versions) {
      if (await tx.certificationTemplateVersion.findUnique({ where: { importRef: backup.id } })) {
        counts.versions.present++;
        continue;
      }
      const { importRef, label, values, examDetails, domains, fields } = convertVersion(
        backup,
        sources,
      );
      const last = await tx.certificationTemplateVersion.aggregate({
        where: { templateId: template.id },
        _max: { versionNumber: true },
      });
      const version = await tx.certificationTemplateVersion.create({
        data: {
          ...values,
          templateId: template.id,
          versionNumber: (last._max.versionNumber ?? 0) + 1,
          importRef,
          label,
          examDetails,
          status: 'draft',
          changeSummary: `Recovered from the prototype’s backup (${label}). Not verified yet.`,
          createdByUserId: account.id,
        },
      });
      await writeDomains(tx, version.id, domains);
      await tx.templateFieldRecord.createMany({
        data: fields.map((f) => ({ ...f, templateVersionId: version.id })),
      });
      await tx.templateVersionContributor.create({
        data: { templateVersionId: version.id, userId: account.id, role: 'import' },
      });
      counts.versions.added++;
      await record(
        'certification_template_version.import',
        'certification_template_version',
        version.id,
        backup.id,
      );
    }
  }
  return counts;
}

class NothingWritten extends Error {}

async function main(): Promise<void> {
  loadEnvironment();
  const apply = process.argv.includes('--apply');
  const target =
    process.argv.find((a) => a.startsWith('--database='))?.slice('--database='.length) ??
    TEST_DATABASE;
  const address = new URL(process.env.DATABASE_URL!);
  address.pathname = `/${target}`;
  const db = new PrismaClient({ datasources: { db: { url: address.toString() } } });
  try {
    const [{ name }] = await db.$queryRaw<
      [{ name: string }]
    >`SELECT current_database()::text AS name`;
    if (name !== target) throw new Error(`Connected to ${name}. Nothing was changed.`);
    let counts: ImportCounts | undefined;
    await db
      .$transaction(
        async (tx) => {
          counts = await importRecoveredBlueprints(tx);
          if (!apply) throw new NothingWritten();
        },
        { maxWait: 20_000, timeout: 60_000 },
      )
      .catch((error: unknown) => {
        if (!(error instanceof NothingWritten)) throw error;
      });
    console.log(`${name}: ${apply ? 'imported' : 'dry run, nothing written'}`);
    for (const [what, n] of Object.entries(counts!)) {
      if (Array.isArray(n)) console.log(`no blueprint content in the backup: ${n.join(', ')}`);
      else console.log(`${what.padEnd(15)} added ${n.added}, already there ${n.present}`);
    }
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
