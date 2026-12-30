import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TenantContextService } from '../../prisma/tenant-context.service';
import { AuditService } from '../audit/audit.service';
import { AcademyTemplatesService } from '../certification-templates/academy-templates.service';
import {
  TemplateCatalogueService,
  type UsableTemplate,
} from '../certification-templates/template-catalogue.service';
import type { CreateBlueprintDto } from './dto/create-blueprint.dto';
import type { CreateFromTemplateDto, PlanFromTemplateDto } from './dto/create-from-template.dto';
import { requireVersion } from './examination-access';
import {
  type DomainRow,
  resolveAllocation,
  sectionsFromAllocation,
  settingsForFormat,
  shortened,
  suggestAllocation,
} from './examination-allocation-plan';
import { configErrors } from './examination-config';
import {
  missingSettings,
  sectionsFromTemplate,
  settingRows,
  settingsFromTemplate,
  templateOrigins,
  type TemplateSettings,
} from './examination-template-mapping';
import { NOT_IN_TEMPLATE, templateContentOf } from './examination-to-template';
import { ExaminationsService } from './examinations.service';

type Tx = Prisma.TransactionClient;

/**
 * Examinations based on a template: an official one, or one of the Academy's
 * own. The template is only read. What is created is an ordinary draft that
 * goes through the same review and publication as any other, plus one row that
 * names the exact template version and keeps a copy of it, which no account
 * can change.
 */
@Injectable()
export class ExaminationTemplatesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly exams: ExaminationsService,
    private readonly catalogue: TemplateCatalogueService,
    private readonly ownTemplates: AcademyTemplatesService,
  ) {}

  /** What a draft from this version starts with, and what the Academy still has to decide. */
  async preview(actorUserId: string, academyId: string, templateId: string, versionId: string) {
    const template = await this.usable(actorUserId, academyId, templateId, versionId);
    const { settings, notTransferred } = settingsFromTemplate(template);
    return {
      template,
      settings,
      origins: templateOrigins(template),
      notTransferred,
      missing: missingSettings(settings),
    };
  }

  /**
   * What these choices would give, before anything is created: questions,
   * marks and eligible questions for each domain, the totals, and everything
   * that still stands in the way.
   */
  async plan(actorUserId: string, academyId: string, dto: PlanFromTemplateDto) {
    const planned = await this.prepare(actorUserId, academyId, dto);
    const { template, settings, rows, format } = planned;
    const domains = template.domains.map((d) => d.name.trim());
    const { eligible, bankErrors, banks } = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      (tx) => this.eligibleByDomain(tx, academyId, template, domains, dto.drawFromBankIds),
    );
    const byDomain = domains.map((domain) => {
      const row = rows?.find((r) => r.domain === domain);
      const available = eligible.get(domain) ?? 0;
      return {
        domain,
        questions: row?.questions ?? null,
        marks: row?.marks ?? null,
        eligible: available,
        missing: Math.max(0, (row?.questions ?? 0) - available),
      };
    });
    const missing = missingSettings(settings);
    const errors = [...planned.errors, ...bankErrors, ...shortages(rows ?? [], eligible)];
    return {
      format,
      settings,
      notTransferred: planned.notTransferred,
      missing,
      domains: byDomain,
      sections: planned.sections,
      /** Where questions can be drawn from. */
      banks: banks.map((b) => ({ id: b.id, name: b.name, shared: b.academyId === null })),
      suggestion:
        settings.totalQuestions == null
          ? null
          : suggestAllocation(template, settings.totalQuestions),
      errors,
      valid: !errors.length && !missing.length,
    };
  }

  async create(actorUserId: string, academyId: string, dto: CreateFromTemplateDto) {
    const planned = await this.prepare(actorUserId, academyId, dto);
    const { template, settings, rows, sections, format } = planned;
    const missing = missingSettings(settings);
    if (missing.length) {
      const names = missing.map((m) => m.label);
      throw new BadRequestException({
        message: `The template does not state everything an examination needs. Enter: ${names.join(', ')}.`,
        errors: names,
      });
    }
    refuseIf(planned.errors);

    const result = await this.tenantContext.withTenantContext(
      { userId: actorUserId, academyId },
      async (tx) => {
        if (rows) {
          const names = rows.map((r) => r.domain);
          const { eligible, bankErrors } = await this.eligibleByDomain(
            tx,
            academyId,
            template,
            names,
            dto.drawFromBankIds,
          );
          refuseIf([...bankErrors, ...shortages(rows, eligible)]);
        }
        const examination = await this.exams.createIn(tx, actorUserId, academyId, {
          name: dto.name,
          code: dto.code,
          description: dto.description,
          examinationType: dto.examinationType,
          language: dto.language,
          certificationId: template.certificationId!,
          blueprint: settings as CreateBlueprintDto,
        });
        const examinationVersionId = examination.currentVersionId!;
        await tx.examinationTemplateSource.create({
          data: {
            examinationVersionId,
            templateId: dto.templateId,
            templateVersionId: dto.templateVersionId,
            officialTemplateVersionId: template.basedOn?.version.id,
            // Dates and decimals as they are sent to an Academy.
            templateSnapshot: JSON.parse(JSON.stringify(template)) as Prisma.InputJsonValue,
          },
        });
        await tx.examinationSection.createMany({
          data: sections.map((section) => ({ ...section, examinationVersionId })),
        });
        if (rows && dto.drawFromBankIds) {
          await this.addDrawRules(tx, examinationVersionId, rows, dto.drawFromBankIds);
        }
        return examination;
      },
    );

    await this.audit.record({
      actorUserId,
      action: 'examination.create',
      targetType: 'examination',
      targetId: result.id,
      academyId,
      metadata: {
        certificationId: template.certificationId,
        templateId: dto.templateId,
        templateVersionId: dto.templateVersionId,
        ...(template.basedOn && { officialTemplateVersionId: template.basedOn.version.id }),
        format,
      },
    });
    return result;
  }

  /**
   * A new template of the Academy with the structure and settings of one
   * examination version, which is only read. If that came from an official
   * template, the new one names the same official version as its source.
   */
  async saveAsTemplate(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    examinationVersionId: string,
    title: string,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const version = await requireVersion(tx, academyId, examinationId, examinationVersionId);
      const examination = await tx.examination.findUniqueOrThrow({ where: { id: examinationId } });
      const where = { examinationVersionId };
      const [rule, sections, questions, pools, source] = await Promise.all([
        tx.examinationEvaluationRule.findUnique({ where }),
        tx.examinationSection.findMany({ where }),
        tx.examinationQuestion.findMany({ where }),
        tx.examinationQuestionPool.findMany({ where }),
        tx.examinationTemplateSource.findUnique({ where }),
      ]);
      if (!sections.length) {
        throw new BadRequestException(
          'This version has no sections yet, so there is no structure to save.',
        );
      }
      const template = (source?.templateSnapshot ?? null) as unknown as UsableTemplate | null;
      const officialVersionId =
        template && source
          ? template.kind
            ? source.officialTemplateVersionId
            : source.templateVersionId
          : null;
      const saved = await this.ownTemplates.createIn(tx, actorUserId, academyId, {
        title,
        certificationId: examination.certificationId,
        ...templateContentOf({
          version,
          rule,
          sections,
          // Once drawn, the questions stand for their rule.
          questions,
          pools: ['published', 'superseded'].includes(version.status) ? [] : pools,
          template,
        }),
        officialVersionId: await this.stillInLibrary(tx, officialVersionId),
        audit: {
          action: 'academy_template.create_from_examination',
          metadata: {
            examinationId,
            examinationVersionId,
            examinationVersionNumber: version.versionNumber,
            ...(officialVersionId && { officialVersionId }),
          },
        },
      });
      return { ...saved, notIncluded: NOT_IN_TEMPLATE };
    });
  }

  /** The template an examination version came from, from its snapshot, and who set each value. */
  async source(
    actorUserId: string,
    academyId: string,
    examinationId: string,
    examinationVersionId: string,
  ) {
    return this.tenantContext.withTenantContext({ userId: actorUserId, academyId }, async (tx) => {
      const version = await requireVersion(tx, academyId, examinationId, examinationVersionId);
      const source = await tx.examinationTemplateSource.findUnique({
        where: { examinationVersionId },
      });
      if (!source) return { linked: false as const };
      const [rule, sections, templateVersion, officialVersion] = await Promise.all([
        tx.examinationEvaluationRule.findUnique({ where: { examinationVersionId } }),
        tx.examinationSection.findMany({ where: { examinationVersionId } }),
        tx.certificationTemplateVersion.findFirst({ where: { id: source.templateVersionId } }),
        source.officialTemplateVersionId
          ? tx.certificationTemplateVersion.findFirst({
              where: { id: source.officialTemplateVersionId },
            })
          : null,
      ]);
      const template = source.templateSnapshot as unknown as UsableTemplate;
      const official = template.kind ? (template.basedOn ?? null) : template;
      return {
        linked: true as const,
        templateId: source.templateId,
        templateVersionId: source.templateVersionId,
        takenAt: source.createdAt,
        /** The state of that version in the library today. The examination does not depend on it. */
        currentStatus: templateVersion?.status ?? null,
        /** The official template version it rests on: this one, or the source of the Academy's own. */
        official: official && {
          templateId: official.id,
          title: official.title,
          versionId: official.version.id,
          versionNumber: official.version.versionNumber,
          currentStatus: (template.kind ? officialVersion : templateVersion)?.status ?? null,
        },
        template,
        settings: settingRows(template, version, rule, sections),
        notTransferred: settingsFromTemplate(template).notTransferred,
      };
    });
  }

  /** Exactly this version, of the Academy's own template with this id or else of an official one. */
  private async usable(
    actorUserId: string,
    academyId: string,
    templateId: string,
    versionId: string,
  ): Promise<UsableTemplate> {
    return (
      (await this.ownTemplates.findUsable(actorUserId, academyId, templateId, versionId)) ??
      (await this.catalogue.requireSelectable(templateId, versionId))
    );
  }

  /** Everything that follows from the template and the choices, without the question banks. */
  private async prepare(actorUserId: string, academyId: string, dto: PlanFromTemplateDto) {
    const template = await this.usable(
      actorUserId,
      academyId,
      dto.templateId,
      dto.templateVersionId,
    );
    const { format = 'full', allocation, marksPerQuestion } = dto;
    const errors: string[] = [];
    const chosen = allocation?.map((a) => a.domain.trim()) ?? null;
    const { settings: given, notTransferred } = settingsForFormat(
      settingsFromTemplate(template),
      format,
      chosen,
    );
    const own = Object.fromEntries(
      Object.entries(dto.settings ?? {}).filter(([, value]) => value !== undefined),
    ) as TemplateSettings;
    const settings: TemplateSettings = { ...given, ...own };
    if (settings.negativeMarkingEnabled === false) settings.negativeMarkingFraction = null;

    let rows: DomainRow[] | null = null;
    if (allocation) {
      const { totalQuestions, totalMarks } = settings;
      const resolved = resolveAllocation(template, allocation, {
        totalQuestions,
        // Marks for each question decide the total, unless the Academy entered one as well.
        totalMarks: marksPerQuestion ? own.totalMarks : totalMarks,
        marksPerQuestion,
      });
      errors.push(...resolved.errors);
      rows = resolved.rows;
      if (!resolved.errors.length) {
        const cents = rows.reduce((sum, r) => sum + Math.round(r.marks * 100), 0);
        settings.totalQuestions = rows.reduce((sum, r) => sum + r.questions, 0);
        settings.totalMarks = cents / 100;
      }
      if (dto.drawFromBankIds) {
        for (const r of rows) {
          if (Math.round(r.marks * 100) % r.questions) {
            errors.push(
              `“${r.domain}”: ${r.marks} marks cannot be divided equally among ${r.questions} drawn questions.`,
            );
          }
        }
      }
    } else {
      if (format === 'domain')
        errors.push('Choose at least one domain and its number of questions.');
      if (dto.drawFromBankIds) {
        errors.push('Questions can be drawn from the start only for an allocation by domain.');
      }
      if (marksPerQuestion && settings.totalQuestions && own.totalMarks == null) {
        settings.totalMarks = Math.round(settings.totalQuestions * marksPerQuestion * 100) / 100;
      }
    }
    const complete = template.version.totalQuestions;
    if (format === 'short' && complete && (settings.totalQuestions ?? 0) >= complete) {
      errors.push(`A short examination has fewer than the ${complete} questions of the template.`);
    }

    const ready = !missingSettings(settings).length;
    if (ready) errors.push(...settingErrors(settings, chosen));
    const totals = settings as CreateBlueprintDto;
    const sections = rows
      ? sectionsFromAllocation(template, rows)
      : ready
        ? sectionsFromTemplate(
            format === 'short' ? shortened(template, totals.totalQuestions) : template,
            totals,
          )
        : [];
    return { template, format, settings, notTransferred, rows, sections, errors };
  }

  /** Published questions the Academy may use, of the types the template allows, by domain. */
  private async eligibleByDomain(
    tx: Tx,
    academyId: string,
    template: UsableTemplate,
    domains: string[],
    bankIds?: string[],
  ) {
    const types = template.version.questionTypes;
    const owner = { OR: [{ academyId }, { academyId: null }] };
    const inUse = { status: 'active' as const, deletedAt: null };
    const banks = await tx.questionBank.findMany({
      where: { ...inUse, ...owner },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, academyId: true },
    });
    const bankErrors = bankIds?.some((id) => !banks.some((b) => b.id === id))
      ? ['A chosen question bank does not exist or is not in use.']
      : [];
    const questions = await tx.question.findMany({
      where: {
        status: 'published',
        deletedAt: null,
        ...owner,
        bank: inUse,
        domainTag: { in: domains },
        ...(bankIds ? { bankId: { in: bankIds } } : {}),
        ...(types.length ? { type: { in: types } } : {}),
      },
      select: { domainTag: true },
    });
    const eligible = new Map<string, number>();
    for (const { domainTag } of questions) {
      eligible.set(domainTag!, (eligible.get(domainTag!) ?? 0) + 1);
    }
    return { eligible, bankErrors, banks };
  }

  private async addDrawRules(
    tx: Tx,
    examinationVersionId: string,
    rows: DomainRow[],
    bankIds: string[],
  ): Promise<void> {
    const sections = await tx.examinationSection.findMany({ where: { examinationVersionId } });
    await tx.examinationQuestionPool.createMany({
      data: rows.map((row) => ({
        examinationVersionId,
        sectionId: sections.find((s) => s.domainTag === row.domain)!.id,
        label: row.domain.slice(0, 100),
        bankIds: [...new Set(bankIds)],
        domainTags: [row.domain],
        difficulties: [],
        types: [],
        tags: [],
        drawCount: row.questions,
        marksPerQuestion: Math.round((row.marks * 100) / row.questions) / 100,
      })),
    });
  }

  /** An official template the platform has archived can no longer be named as a source. */
  private async stillInLibrary(tx: Tx, versionId: string | null): Promise<string | null> {
    if (!versionId) return null;
    const version = await tx.certificationTemplateVersion.findFirst({ where: { id: versionId } });
    if (!version) throw new NotFoundException('Certification template version not found.');
    const template = await tx.certificationTemplate.findFirst({
      where: { id: version.templateId, kind: 'official', status: 'active' },
    });
    return template ? versionId : null;
  }
}

function refuseIf(errors: string[]): void {
  if (errors.length) throw new BadRequestException({ message: errors.join(' '), errors });
}

const shortages = (rows: DomainRow[], eligible: Map<string, number>) =>
  rows.flatMap(({ domain, questions }) => {
    const available = eligible.get(domain) ?? 0;
    return available < questions
      ? [
          `“${domain}” needs ${questions} questions, but only ${available} can be used. ${questions - available} are missing.`,
        ]
      : [];
  });

/** The rules every examination follows, and that weights only name domains with questions. */
function settingErrors(settings: TemplateSettings, domains: string[] | null): string[] {
  const s = settings as CreateBlueprintDto;
  const weighted = s.evaluationMethod === 'weighted_domain';
  const outside = Object.keys(weighted ? (s.domainWeights ?? {}) : {}).filter(
    (name) => domains && !domains.includes(name),
  );
  const unweighted = weighted && domains ? domains.filter((d) => !s.domainWeights?.[d]) : [];
  return [
    ...configErrors({
      totalMarks: s.totalMarks,
      passingThreshold: s.passingThreshold,
      passingThresholdType: s.passingThresholdType,
      negativeMarkingEnabled: s.negativeMarkingEnabled ?? false,
      negativeMarkingFraction: s.negativeMarkingFraction ?? null,
      availabilityStart: null,
      availabilityEnd: null,
      enrollmentDeadline: null,
      evaluationMethod: s.evaluationMethod ?? 'simple_pass_fail',
      domainWeights: weighted ? (s.domainWeights ?? null) : null,
    }),
    ...outside.map((name) => `“${name}” has a weight but no questions.`),
    ...unweighted.map((name) => `“${name}” has questions but no weight.`),
  ];
}
