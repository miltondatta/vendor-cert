import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CertificationTemplate, CertificationTemplateVersion, Prisma } from '@prisma/client';
import { AdminPrismaService } from '../../prisma/admin-prisma.service';
import { PLATFORM_ROLES } from '../../common/security/roles.catalogue';
import { structureOf } from './template-fields';

export type Db = Prisma.TransactionClient | AdminPrismaService;

export interface LockedVersion {
  template: CertificationTemplate;
  version: CertificationTemplateVersion;
}

/**
 * Lookups and locks shared by the template services. Always queried by flat
 * fields (`findFirst({ where: { a, b } })`), never a Prisma compound-unique
 * object: the unit tests run against `MemoryPrisma`, which only matches flat
 * `where` keys.
 */
@Injectable()
export class TemplateSharedQueries {
  constructor(private readonly admin: AdminPrismaService) {}

  async getTemplateOrThrow(
    templateId: string,
    db: Db = this.admin,
  ): Promise<CertificationTemplate> {
    const template = await db.certificationTemplate.findFirst({
      where: { id: templateId, kind: 'official' },
    });
    if (!template) throw new NotFoundException('Certification template not found.');
    return template;
  }

  async getVersionOrThrow(
    templateId: string,
    versionId: string,
    db: Db = this.admin,
  ): Promise<CertificationTemplateVersion> {
    const version = await db.certificationTemplateVersion.findFirst({
      where: { id: versionId, templateId },
    });
    if (!version) throw new NotFoundException('Template version not found.');
    return version;
  }

  /** Changes to one template happen one after another; everything is read again under the lock. */
  async lockTemplate(
    tx: Prisma.TransactionClient,
    templateId: string,
  ): Promise<CertificationTemplate> {
    await tx.$queryRaw`SELECT id FROM certification_templates WHERE id = ${templateId} FOR UPDATE`;
    return this.getTemplateOrThrow(templateId, tx);
  }

  async lockVersion(
    tx: Prisma.TransactionClient,
    templateId: string,
    versionId: string,
  ): Promise<LockedVersion> {
    const template = await this.lockTemplate(tx, templateId);
    return { template, version: await this.getVersionOrThrow(templateId, versionId, tx) };
  }

  /**
   * Locks a version for its author. Editing one that was sent back reopens it
   * as a draft (design doc §6), and whoever edits becomes a contributor, who
   * can no longer verify or publish it.
   */
  async lockForEditing(
    tx: Prisma.TransactionClient,
    templateId: string,
    versionId: string,
    actorUserId: string,
    role: string,
  ): Promise<LockedVersion> {
    const { template, version } = await this.lockVersion(tx, templateId, versionId);
    this.assertEditable(template, version);
    if (version.status === 'changes_requested') {
      await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: { status: 'draft' },
      });
      version.status = 'draft';
    }
    await this.addContributor(tx, versionId, actorUserId, role);
    return { template, version };
  }

  assertEditable(template: CertificationTemplate, version: CertificationTemplateVersion): void {
    if (template.status === 'archived') {
      throw new ConflictException('This template is archived. Restore it first.');
    }
    if (version.status !== 'draft' && version.status !== 'changes_requested') {
      throw new ConflictException(
        `A version whose status is "${version.status}" cannot be edited. Create a new version instead.`,
      );
    }
  }

  async contributorIds(versionId: string, db: Db = this.admin): Promise<Set<string>> {
    const rows = await db.templateVersionContributor.findMany({
      where: { templateVersionId: versionId },
    });
    return new Set(rows.map((row) => row.userId));
  }

  /** Everyone who took part in verifying: any earlier round of review, and every field decision. */
  async verifierIds(version: CertificationTemplateVersion, db: Db = this.admin) {
    const [reviews, fields] = await Promise.all([
      db.templateReview.findMany({
        where: { templateVersionId: version.id, decision: 'verify' },
      }),
      db.templateFieldRecord.findMany({ where: { templateVersionId: version.id } }),
    ]);
    const ids = [version.verifiedByUserId, ...fields.map((f) => f.verifiedByUserId)];
    return new Set([...reviews.map((r) => r.actorUserId), ...ids.filter((id) => id != null)]);
  }

  async addContributor(
    tx: Prisma.TransactionClient,
    versionId: string,
    userId: string,
    role?: string,
  ): Promise<void> {
    const existing = await tx.templateVersionContributor.findFirst({
      where: { templateVersionId: versionId, userId },
    });
    if (!existing) {
      await tx.templateVersionContributor.create({
        data: { templateVersionId: versionId, userId, role },
      });
    }
  }

  async structure(
    versionId: string,
    db: Pick<Db, 'templateDomain' | 'templateTopic' | 'templateSection'>,
  ) {
    const where = { templateVersionId: versionId };
    const [domains, sections] = await Promise.all([
      db.templateDomain.findMany({ where }),
      db.templateSection.findMany({ where }),
    ]);
    const topics = domains.length
      ? await db.templateTopic.findMany({ where: { domainId: { in: domains.map((d) => d.id) } } })
      : [];
    return structureOf(domains, topics, sections);
  }

  /** A version's field records, each with its evidence and the documents cited. */
  async fields(versionId: string, db: Db = this.admin) {
    const records = await db.templateFieldRecord.findMany({
      where: { templateVersionId: versionId },
    });
    const evidence = records.length
      ? await db.templateFieldEvidence.findMany({
          where: { fieldRecordId: { in: records.map((r) => r.id) } },
        })
      : [];
    const documents = evidence.length
      ? await db.blueprintSourceDocument.findMany({
          where: { id: { in: [...new Set(evidence.map((e) => e.sourceDocumentId))] } },
        })
      : [];
    const documentOf = new Map(documents.map((d) => [d.id, d]));
    return records.map((record) => ({
      ...record,
      evidence: evidence
        .filter((e) => e.fieldRecordId === record.id)
        .map((e) => ({ ...e, document: documentOf.get(e.sourceDocumentId) })),
    }));
  }

  /** Every active platform account holding a system role with this permission. */
  async holdersOf(permission: string): Promise<string[]> {
    const roles = new Set(
      PLATFORM_ROLES.filter((r) => r.permissions.includes(permission)).map((r) => r.name),
    );
    const rows = await this.admin.userRole.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        academyId: null,
        corporateId: null,
        role: { scope: 'platform', type: 'system' },
        user: { status: 'active', deletedAt: null },
      },
      include: { role: true },
    });
    return [...new Set(rows.filter((r) => roles.has(r.role.name)).map((r) => r.userId))];
  }

  /** Names for the user ids shown next to decisions. */
  async namesOf(userIds: Iterable<string | null | undefined>): Promise<Record<string, string>> {
    const ids = [...new Set([...userIds].filter((id): id is string => !!id))];
    if (ids.length === 0) return {};
    const users = await this.admin.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    return Object.fromEntries(
      users.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email]),
    );
  }
}
