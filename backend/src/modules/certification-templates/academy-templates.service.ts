import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CertificationTemplate, CertificationTemplateVersion, Prisma } from '@prisma/client';
import { paginate, paginationArgs } from '../../common/pagination/pagination-query.dto';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { academyOrigins, describeChanges, fieldsOf } from './academy-template-origins';
import type {
  AcademyTemplateQueryDto,
  AdaptTemplateDto,
  CreateAcademyTemplateDto,
} from './dto/academy-template.dto';
import type { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import {
  contentOf,
  type DomainContent,
  editOf,
  replaceStructure,
  type SectionContent,
  writeDomains,
  writeSections,
} from './template-content';
import {
  type ReleasedTemplate,
  TemplateCatalogueService,
  type UsableTemplate,
  versionView,
} from './template-catalogue.service';
import type { VersionValues } from './template-fields';
import { TemplateSharedQueries } from './template-shared-queries.service';
import { TemplateValidationService } from './template-validation.service';

type Tx = Prisma.TransactionClient;
type Locked = { template: CertificationTemplate; versions: CertificationTemplateVersion[] };

export const ACADEMY_TEMPLATE_NOTICE =
  'This template belongs to your Academy. It is not an official description of the exam and is not issued, endorsed or approved by a certification authority.';
const OWN = ['academy_custom' as const, 'academy_adapted' as const];
const ACTIONS: Record<string, string> = {
  'academy_template.create': 'created',
  'academy_template.adapt': 'adapted',
  'academy_template.create_from_examination': 'created_from_examination',
  'academy_template.rename': 'renamed',
  'academy_template.dismiss_update': 'update_dismissed',
  'academy_template.archive': 'archived',
  'academy_template.restore': 'restored',
  'academy_template_version.create': 'version_started',
  'academy_template_version.update': 'edited',
  'academy_template_version.publish': 'published',
};

/** What a new Academy template starts with. */
export interface TemplateSeed {
  title: string;
  certificationId: string;
  values: VersionValues;
  domains: DomainContent[];
  sections: SectionContent[];
  /** The official version it is based on, or null for a custom template. */
  officialVersionId: string | null;
  audit: { action: string; metadata: Record<string, unknown> };
}

/**
 * Phase 3B — an Academy's own templates. Every read and write runs in the
 * Academy's tenant context, where the database shows and accepts only its own
 * rows: an official template is only ever read here. There is no platform
 * approval; content can change only while a version is a draft, and a
 * published version stays as it is.
 */
@Injectable()
export class AcademyTemplatesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly shared: TemplateSharedQueries,
    private readonly validation: TemplateValidationService,
    private readonly catalogue: TemplateCatalogueService,
  ) {}

  async list(actorUserId: string, academyId: string, query: AcademyTemplateQueryDto) {
    const { skip, take } = paginationArgs(query);
    const { templates, versions, total } = await this.run(actorUserId, academyId, async (tx) => {
      const where: Prisma.CertificationTemplateWhereInput = {
        academyId,
        kind: query.kind ?? { in: OWN },
        status: query.status,
        certificationId: query.certificationId,
        ...(query.q?.trim() ? { title: { contains: query.q.trim(), mode: 'insensitive' } } : {}),
      };
      const [templates, total] = await Promise.all([
        tx.certificationTemplate.findMany({ where, skip, take, orderBy: { updatedAt: 'desc' } }),
        tx.certificationTemplate.count({ where }),
      ]);
      const versions = await tx.certificationTemplateVersion.findMany({
        where: { academyId, templateId: { in: templates.map((t) => t.id) } },
        orderBy: { versionNumber: 'desc' },
      });
      return { templates, versions, total };
    });
    const rows = await Promise.all(
      templates.map(async (template) => {
        const own = versions.filter((v) => v.templateId === template.id);
        const published = own.find((v) => v.status === 'published');
        const shown = published ?? own[0];
        return {
          ...(await this.summary(template)),
          publishedVersion: brief(published),
          draftVersion: brief(own.find((v) => v.status === 'draft')),
          totalQuestions: shown?.totalQuestions ?? null,
          durationMinutes: shown?.durationMinutes ?? null,
          updatedAt: template.updatedAt,
          official: await this.officialState(template, own[0]?.copiedFromVersionId),
        };
      }),
    );
    return paginate(rows, total, query);
  }

  async getById(actorUserId: string, academyId: string, templateId: string) {
    const { template, versions } = await this.run(actorUserId, academyId, (tx) =>
      this.requireOwn(tx, academyId, templateId),
    );
    const names = await this.shared.namesOf(
      versions.flatMap((v) => [v.createdByUserId, v.publishedByUserId]),
    );
    return {
      ...(await this.summary(template)),
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
      official: await this.officialState(template, versions[0]?.copiedFromVersionId),
      versions: versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        status: v.status,
        changeSummary: v.changeSummary ?? null,
        createdAt: v.createdAt,
        createdBy: names[v.createdByUserId] ?? null,
        publishedAt: v.publishedAt ?? null,
        publishedBy: (v.publishedByUserId && names[v.publishedByUserId]) || null,
      })),
    };
  }

  /** One version with the origin of every value, and what prevents its publication. */
  async getVersion(actorUserId: string, academyId: string, templateId: string, versionId: string) {
    const found = await this.run(actorUserId, academyId, async (tx) => {
      const { template, versions } = await this.requireOwn(tx, academyId, templateId);
      const version = requireVersion(versions, versionId);
      return { template, version, structure: await this.shared.structure(versionId, tx) };
    });
    const view = await this.view(found.template, found.version, found.structure);
    return {
      ...view,
      revisionCounter: found.version.revisionCounter,
      blockers: found.version.status === 'draft' ? this.blockers(view) : [],
    };
  }

  async history(actorUserId: string, academyId: string, templateId: string) {
    const { entries, numbers } = await this.run(actorUserId, academyId, async (tx) => {
      const { versions } = await this.requireOwn(tx, academyId, templateId);
      const entries = await tx.auditLog.findMany({
        where: {
          academyId,
          targetId: { in: [templateId, ...versions.map((v) => v.id)] },
          action: { in: Object.keys(ACTIONS) },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return { entries, numbers: new Map(versions.map((v) => [v.id, v.versionNumber])) };
    });
    const names = await this.shared.namesOf(entries.map((e) => e.actorUserId));
    return entries.map((e) => ({
      id: e.id,
      kind: ACTIONS[e.action]!,
      createdAt: e.createdAt,
      actorName: (e.actorUserId && names[e.actorUserId]) || null,
      versionNumber: numbers.get(e.targetId ?? '') ?? null,
      details: e.metadata ?? null,
    }));
  }

  create(actorUserId: string, academyId: string, dto: CreateAcademyTemplateDto) {
    return this.run(actorUserId, academyId, (tx) =>
      this.createIn(tx, actorUserId, academyId, {
        ...dto,
        values: {},
        domains: [],
        sections: [],
        officialVersionId: null,
        audit: { action: 'academy_template.create', metadata: {} },
      }),
    );
  }

  /** A copy that belongs to the Academy. Only a version that can be selected for an examination can be adapted. */
  async adapt(actorUserId: string, academyId: string, dto: AdaptTemplateDto) {
    const official = await this.catalogue.requireSelectable(dto.templateId, dto.templateVersionId);
    return this.run(actorUserId, academyId, (tx) =>
      this.createIn(tx, actorUserId, academyId, {
        title: dto.title,
        certificationId: official.certificationId!,
        values: official.version as VersionValues,
        domains: official.domains,
        sections: official.sections,
        officialVersionId: official.version.id,
        audit: {
          action: 'academy_template.adapt',
          metadata: {
            officialTemplateId: official.id,
            officialVersionId: official.version.id,
            officialVersionNumber: official.version.versionNumber,
          },
        },
      }),
    );
  }

  /** Inside the caller's tenant transaction, so that saving an examination as a template is one step. */
  async createIn(tx: Tx, actorUserId: string, academyId: string, seed: TemplateSeed) {
    const certification = await tx.certification.findFirst({
      where: {
        id: seed.certificationId,
        OR: [
          { ownerType: 'platform', status: 'active' },
          { ownerType: 'academy', academyId, status: { in: ['draft', 'active'] } },
        ],
      },
    });
    if (!certification) {
      throw new BadRequestException('This certification does not exist or is not in use.');
    }
    let relations: Pick<
      Prisma.CertificationTemplateUncheckedCreateInput,
      'certificationExamId' | 'authorityId'
    > = {};
    if (seed.officialVersionId) {
      const version = await tx.certificationTemplateVersion.findFirst({
        where: { id: seed.officialVersionId, academyId: null },
      });
      const official =
        version &&
        (await tx.certificationTemplate.findFirst({
          where: { id: version.templateId, kind: 'official', status: 'active' },
        }));
      if (!official) throw new NotFoundException('Certification template not found.');
      if (version.status === 'suspended') {
        throw new ConflictException('The platform has suspended the official version.');
      }
      const { certificationExamId, authorityId } = official;
      relations = { certificationExamId, authorityId };
    }
    const template = await tx.certificationTemplate.create({
      data: {
        kind: seed.officialVersionId ? 'academy_adapted' : 'academy_custom',
        academyId,
        certificationId: seed.certificationId,
        ...relations,
        title: seed.title.trim(),
        status: 'active',
        createdByUserId: actorUserId,
      },
    });
    const version = await this.addVersion(tx, actorUserId, template, 1, {
      ...seed,
      // Without an official source there is no official number of questions either.
      domains: seed.officialVersionId
        ? seed.domains
        : seed.domains.map((d) => ({ ...d, officialQuestionCount: null })),
    });
    await this.record(actorUserId, academyId, seed.audit.action, template.id, {
      title: template.title,
      versionId: version.id,
      ...seed.audit.metadata,
    });
    return { id: template.id, kind: template.kind, title: template.title, versionId: version.id };
  }

  async rename(actorUserId: string, academyId: string, templateId: string, title: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { template } = await this.lockActive(tx, academyId, templateId);
      await tx.certificationTemplate.update({
        where: { id: templateId },
        data: { title: title.trim() },
      });
      await this.record(actorUserId, academyId, 'academy_template.rename', templateId, {
        from: template.title,
        to: title.trim(),
      });
      return { id: templateId, title: title.trim() };
    });
  }

  async updateVersion(
    actorUserId: string,
    academyId: string,
    templateId: string,
    versionId: string,
    dto: UpdateTemplateVersionDto,
  ) {
    const { revision, values, domains, sections, changed } = editOf(dto);
    return this.run(actorUserId, academyId, async (tx) => {
      const { versions } = await this.lockActive(tx, academyId, templateId);
      const version = requireVersion(versions, versionId);
      if (version.status !== 'draft') {
        throw new ConflictException(
          `Version ${version.versionNumber} is ${version.status} and cannot be changed. Start a new version instead.`,
        );
      }
      if (version.revisionCounter !== revision) {
        throw new ConflictException(
          'This version changed since you last read it. Reload and try again.',
        );
      }
      if (domains) await this.assertOfficialCounts(tx, version, domains);
      const updated = await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: { ...values, revisionCounter: { increment: 1 } },
      });
      await replaceStructure(tx, versionId, { domains, sections });
      await this.record(actorUserId, academyId, 'academy_template_version.update', versionId, {
        templateId,
        fields: changed,
      });
      return { id: updated.id, revisionCounter: updated.revisionCounter };
    });
  }

  /** A new draft with the content of an earlier version. An adapted template keeps its official source. */
  async createVersion(
    actorUserId: string,
    academyId: string,
    templateId: string,
    fromVersionId?: string,
  ) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { template, versions } = await this.lockActive(tx, academyId, templateId);
      const draft = versions.find((v) => v.status === 'draft');
      if (draft) {
        throw new ConflictException(
          `Version ${draft.versionNumber} is still a draft. Finish it before you start another one.`,
        );
      }
      const source = fromVersionId ? requireVersion(versions, fromVersionId) : versions[0]!;
      const { domains, sections } = await this.shared.structure(source.id, tx);
      const version = await this.addVersion(
        tx,
        actorUserId,
        template,
        versions[0]!.versionNumber + 1,
        {
          values: source,
          domains,
          sections,
          officialVersionId: source.copiedFromVersionId ?? null,
        },
      );
      await this.record(actorUserId, academyId, 'academy_template_version.create', version.id, {
        templateId,
        fromVersionId: source.id,
        fromVersionNumber: source.versionNumber,
        versionNumber: version.versionNumber,
      });
      return { id: version.id, versionNumber: version.versionNumber };
    });
  }

  /** From now on examinations can be made from it, and it can no longer be changed. */
  async publish(actorUserId: string, academyId: string, templateId: string, versionId: string) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { template, versions } = await this.lockActive(tx, academyId, templateId);
      const version = requireVersion(versions, versionId);
      if (version.status !== 'draft') {
        throw new ConflictException(`Version ${version.versionNumber} is not a draft.`);
      }
      const view = await this.view(template, version, await this.shared.structure(versionId, tx));
      const blockers = this.blockers(view);
      if (blockers.length) {
        throw new BadRequestException({
          message: `This version is not ready. ${blockers.join(' ')}`,
          errors: blockers,
        });
      }
      const now = new Date();
      const current = versions.find((v) => v.status === 'published');
      if (current) {
        await tx.certificationTemplateVersion.update({
          where: { id: current.id },
          data: { status: 'superseded', effectiveTo: now },
        });
      }
      await tx.certificationTemplateVersion.update({
        where: { id: versionId },
        data: {
          status: 'published',
          publishedAt: now,
          publishedByUserId: actorUserId,
          effectiveFrom: now,
          supersedesVersionId: current?.id,
          frozenFields: view.version.fields as Prisma.InputJsonValue,
        },
      });
      await this.record(actorUserId, academyId, 'academy_template_version.publish', versionId, {
        templateId,
        versionNumber: version.versionNumber,
        replaces: current?.versionNumber ?? null,
      });
      return { id: versionId, versionNumber: version.versionNumber, status: 'published' as const };
    });
  }

  /** Takes a template out of use. Nothing is deleted, and examinations made from it go on. */
  archive(actorUserId: string, academyId: string, templateId: string, reason?: string) {
    return this.setStatus(actorUserId, academyId, templateId, 'archived', reason);
  }

  restore(actorUserId: string, academyId: string, templateId: string) {
    return this.setStatus(actorUserId, academyId, templateId, 'active');
  }

  /** No more reminders of this official version on the screen. The template itself does not change. */
  async dismissUpdate(
    actorUserId: string,
    academyId: string,
    templateId: string,
    versionId: string,
  ) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { template, versions } = await this.lockActive(tx, academyId, templateId);
      const state = await this.officialState(template, versions[0]?.copiedFromVersionId);
      if (!state?.newerVersion || state.newerVersion.id !== versionId) {
        throw new BadRequestException('There is no such newer official version.');
      }
      await tx.certificationTemplate.update({
        where: { id: templateId },
        data: { dismissedOfficialVersionId: versionId },
      });
      await this.record(actorUserId, academyId, 'academy_template.dismiss_update', templateId, {
        officialVersionId: versionId,
        officialVersionNumber: state.newerVersion.versionNumber,
      });
      return { id: templateId, dismissedOfficialVersionId: versionId };
    });
  }

  /**
   * The Academy's own template next to a newer official version: what the
   * authority changed, and how the Academy's version differs from it now.
   */
  async compareWithOfficial(actorUserId: string, academyId: string, templateId: string) {
    const { template, version, structure } = await this.run(actorUserId, academyId, async (tx) => {
      const { template, versions } = await this.requireOwn(tx, academyId, templateId);
      const version = versions.find((v) => v.status === 'published') ?? versions[0]!;
      return { template, version, structure: await this.shared.structure(version.id, tx) };
    });
    const own = await this.view(template, version, structure);
    if (!own.basedOn) return { adapted: false as const };
    const [newest] = await this.catalogue.releasedVersions(own.basedOn.id);
    const latest =
      newest && newest.id !== own.basedOn.version.id
        ? (await this.catalogue.released(newest.id, template)).released
        : null;
    return {
      adapted: true as const,
      ownVersion: { id: version.id, versionNumber: version.versionNumber, status: version.status },
      official: await this.officialState(template, version.copiedFromVersionId),
      customised: describeChanges(own.basedOn, own),
      officialChanges: latest && describeChanges(own.basedOn, latest),
      againstNewest: latest && describeChanges(own, latest),
    };
  }

  /**
   * For a new examination: exactly this published version, or null if the
   * Academy has no template with this id.
   */
  async findUsable(
    actorUserId: string,
    academyId: string,
    templateId: string,
    versionId: string,
  ): Promise<UsableTemplate | null> {
    const found = await this.run(actorUserId, academyId, async (tx) => {
      const template = await tx.certificationTemplate.findFirst({
        where: { id: templateId, academyId },
      });
      if (!template) return null;
      const { versions } = await this.requireOwn(tx, academyId, templateId);
      const version = requireVersion(versions, versionId);
      return { template, version, structure: await this.shared.structure(versionId, tx) };
    });
    if (!found) return null;
    const { template, version } = found;
    const refuse = (why: string) =>
      new ConflictException(`This template version cannot be used. ${why}`);
    if (template.status === 'archived') throw refuse('The template is archived.');
    if (version.status === 'draft') throw refuse('It is still a draft. Publish it first.');
    if (version.status !== 'published') throw refuse('A newer version has replaced this one.');
    const view = await this.view(template, version, found.structure);
    if (view.certificationStatus === 'inactive' || view.certificationStatus === 'archived') {
      throw refuse('The certification is not active.');
    }
    if (view.basedOn?.version.status === 'suspended') {
      throw refuse('The platform has suspended the official version it is based on.');
    }
    return view;
  }

  private run<T>(actorUserId: string, academyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, fn);
  }

  /** Written before the change commits: without its entry a change does not happen. */
  private record(
    actorUserId: string,
    academyId: string,
    action: string,
    targetId: string,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.recordOrFail({
      actorUserId,
      academyId,
      action,
      targetType: action.startsWith('academy_template_version')
        ? 'certification_template_version'
        : 'certification_template',
      targetId,
      metadata,
    });
  }

  /** Newest version first. Another Academy's template is answered like one that does not exist. */
  private async requireOwn(tx: Tx, academyId: string, templateId: string): Promise<Locked> {
    const template = await tx.certificationTemplate.findFirst({
      where: { id: templateId, academyId },
    });
    if (!template) throw new NotFoundException('Template not found.');
    const versions = await tx.certificationTemplateVersion.findMany({
      where: { templateId, academyId },
      orderBy: { versionNumber: 'desc' },
    });
    return { template, versions };
  }

  private async lock(tx: Tx, academyId: string, templateId: string): Promise<Locked> {
    await tx.$queryRaw`SELECT id FROM certification_templates WHERE id = ${templateId} AND academy_id = ${academyId} FOR UPDATE`;
    return this.requireOwn(tx, academyId, templateId);
  }

  private async lockActive(tx: Tx, academyId: string, templateId: string): Promise<Locked> {
    const locked = await this.lock(tx, academyId, templateId);
    if (locked.template.status === 'archived') {
      throw new ConflictException('This template is archived. Restore it first.');
    }
    return locked;
  }

  private async setStatus(
    actorUserId: string,
    academyId: string,
    templateId: string,
    status: 'active' | 'archived',
    reason?: string,
  ) {
    return this.run(actorUserId, academyId, async (tx) => {
      const { template } = await this.lock(tx, academyId, templateId);
      if (template.status === status) {
        throw new ConflictException(`This template is already ${status}.`);
      }
      await tx.certificationTemplate.update({ where: { id: templateId }, data: { status } });
      await this.record(
        actorUserId,
        academyId,
        `academy_template.${status === 'archived' ? 'archive' : 'restore'}`,
        templateId,
        reason?.trim() ? { reason: reason.trim() } : {},
      );
      return { id: templateId, status };
    });
  }

  private async addVersion(
    tx: Tx,
    actorUserId: string,
    template: CertificationTemplate,
    versionNumber: number,
    seed: Pick<TemplateSeed, 'values' | 'domains' | 'sections' | 'officialVersionId'>,
  ) {
    const version = await tx.certificationTemplateVersion.create({
      data: {
        ...contentOf(seed.values),
        templateId: template.id,
        academyId: template.academyId,
        versionNumber,
        status: 'draft',
        revisionCounter: 0,
        copiedFromVersionId: seed.officialVersionId,
        createdByUserId: actorUserId,
      },
    });
    await writeDomains(tx, version.id, seed.domains);
    await writeSections(tx, version.id, seed.sections);
    return version;
  }

  /** "Official number of questions" can only repeat what the official version says. */
  private async assertOfficialCounts(
    tx: Tx,
    version: CertificationTemplateVersion,
    domains: DomainContent[],
  ) {
    const claimed = domains.filter((d) => d.officialQuestionCount != null);
    if (!claimed.length) return;
    const official = version.copiedFromVersionId
      ? await tx.templateDomain.findMany({
          where: { templateVersionId: version.copiedFromVersionId },
        })
      : [];
    const invented = claimed.find(
      (d) =>
        official.find((o) => o.domainKey === d.domainKey)?.officialQuestionCount !==
        d.officialQuestionCount,
    );
    if (invented) {
      throw new BadRequestException(
        `“${invented.name}”: only the official template can state an official number of questions. Enter a suggested number instead.`,
      );
    }
  }

  private blockers(view: UsableTemplate): string[] {
    const { version, domains, sections } = view;
    const names = domains.map((d) => d.name.trim().toLowerCase());
    const empty = version.totalQuestions == null && !domains.length && !sections.length;
    return [
      ...(empty ? ['Enter the number of questions, or at least one domain or section.'] : []),
      ...(new Set(names).size === names.length ? [] : ['Two domains have the same name.']),
      ...(domains.length || !empty
        ? this.validation
            .structuralBlockers(version as VersionValues, domains, sections)
            // An Academy may leave domains out; an official template may not.
            .filter((blocker) => domains.length || blocker !== 'No domains are defined.')
        : []),
    ];
  }

  private async summary(template: CertificationTemplate) {
    const identity = await this.catalogue.identity(template);
    return { ...identity, kind: template.kind as UsableTemplate['kind'], status: template.status };
  }

  /** The Academy's version in the shape official ones have, with who set each value. */
  private async view(
    template: CertificationTemplate,
    version: CertificationTemplateVersion,
    structure: Awaited<ReturnType<TemplateSharedQueries['structure']>>,
  ) {
    const basedOn: ReleasedTemplate | null = version.copiedFromVersionId
      ? (await this.catalogue.released(version.copiedFromVersionId, template)).released
      : null;
    const shown = versionView(version);
    const own = { version: shown as VersionValues, ...structure };
    const frozen = fieldsOf(shown);
    return {
      ...(await this.summary(template)),
      independenceNotice: ACADEMY_TEMPLATE_NOTICE,
      version: {
        ...shown,
        fields: Object.keys(frozen).length
          ? frozen
          : academyOrigins(own, basedOn as Parameters<typeof academyOrigins>[1]),
      },
      ...structure,
      basedOn,
    } as UsableTemplate & Awaited<ReturnType<AcademyTemplatesService['summary']>>;
  }

  /** What became of the official version an adapted template is based on. */
  private async officialState(
    template: CertificationTemplate,
    officialVersionId: string | null | undefined,
  ) {
    if (!officialVersionId) return null;
    const { released, blocker } = await this.catalogue.released(officialVersionId, template);
    const [newest] = await this.catalogue.releasedVersions(released.id);
    const newer =
      newest && newest.status === 'published' && newest.id !== officialVersionId ? newest : null;
    return {
      templateId: released.id,
      title: released.title,
      versionId: officialVersionId,
      versionNumber: released.version.versionNumber,
      status: released.version.status,
      notSelectableReason: blocker,
      newerVersion: newer && { id: newer.id, versionNumber: newer.versionNumber },
      dismissed: !!newer && template.dismissedOfficialVersionId === newer.id,
    };
  }
}

const brief = (v: CertificationTemplateVersion | undefined) =>
  v ? { id: v.id, versionNumber: v.versionNumber } : null;

function requireVersion(versions: CertificationTemplateVersion[], versionId: string) {
  const version = versions.find((v) => v.id === versionId);
  if (!version) throw new NotFoundException('Template version not found.');
  return version;
}
