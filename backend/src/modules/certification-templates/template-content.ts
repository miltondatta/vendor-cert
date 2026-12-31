import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { TemplateDomainInputDto, TemplateSectionInputDto } from './dto/template-structure.dto';
import type { UpdateTemplateVersionDto } from './dto/update-template-version.dto';
import {
  EXAM_DETAIL_PATHS,
  examDetailsOf,
  type structureOf,
  type VersionValues,
} from './template-fields';

/** What official and Academy templates have in common: writing, copying and comparing a version's content. */
export const CONTENT_FIELDS = [
  'totalQuestions',
  'totalMarks',
  'minQuestions',
  'maxQuestions',
  'scoredQuestions',
  'unscoredQuestions',
  'durationMinutes',
  'sectionCount',
  'questionTypes',
  'deliveryMode',
  'languages',
  'navigationMode',
  'allowBreaks',
  'scoringMethod',
  'passingScore',
  'passingScoreUnit',
  'negativeMarkingEnabled',
  'negativeMarkingFraction',
  'partialCreditAllowed',
] as const;
export type ContentField = (typeof CONTENT_FIELDS)[number];

type Tx = Prisma.TransactionClient;
type Weight = number | Prisma.Decimal | null;
type TopicContent = {
  code?: string | null;
  title: string;
  description?: string | null;
  order: number;
};
export type DomainContent = Omit<
  TemplateDomainInputDto,
  'weightPct' | 'weightMinPct' | 'weightMaxPct' | 'topics'
> & {
  weightPct?: Weight;
  weightMinPct?: Weight;
  weightMaxPct?: Weight;
  topics?: (TopicContent & { children?: TopicContent[] })[];
};
export type SectionContent = Omit<TemplateSectionInputDto, 'id'>;

/** The content fields of a version, for a copy of it. */
export const contentOf = (source: VersionValues) =>
  Object.fromEntries(
    [...CONTENT_FIELDS, 'examDetails' as const].map((field) => [field, source[field] ?? undefined]),
  ) as Partial<
    Pick<Prisma.CertificationTemplateVersionUncheckedCreateInput, ContentField | 'examDetails'>
  >;

/** What an edit writes. null clears a value; the two lists are cleared by an empty one. */
export function editOf(dto: UpdateTemplateVersionDto) {
  const { domains, sections, revision, questionTypes, languages, examDetails, ...rest } = dto;
  const keys = (domains ?? []).map((d) => d.domainKey);
  if (new Set(keys).size !== keys.length) {
    throw new BadRequestException('Two domains have the same key.');
  }
  const values = {
    ...rest,
    ...(questionTypes !== undefined && { questionTypes: questionTypes ?? [] }),
    ...(languages !== undefined && { languages: languages ?? [] }),
    // Replaced as a whole, like the lists. Only what is actually said is kept.
    ...(examDetails !== undefined && {
      examDetails: Object.fromEntries(
        EXAM_DETAIL_PATHS.flatMap((path) => {
          const text = examDetails?.[path]?.trim();
          return text ? [[path, text]] : [];
        }),
      ),
    }),
  };
  const changed = Object.entries({ ...values, domains, sections })
    .filter(([, value]) => value !== undefined)
    .map(([name]) => name);
  return { revision, values, domains, sections, changed };
}

export async function writeDomains(
  tx: Tx,
  versionId: string,
  domains: readonly DomainContent[],
): Promise<void> {
  for (const { topics, ...domain } of domains) {
    const created = await tx.templateDomain.create({
      data: {
        templateVersionId: versionId,
        domainKey: domain.domainKey,
        code: domain.code,
        name: domain.name,
        description: domain.description,
        order: domain.order,
        weightPct: domain.weightPct,
        weightMinPct: domain.weightMinPct,
        weightMaxPct: domain.weightMaxPct,
        officialQuestionCount: domain.officialQuestionCount,
        suggestedMockCount: domain.suggestedMockCount,
      },
    });
    const add = (topic: TopicContent, parentTopicId?: string) =>
      tx.templateTopic.create({
        data: {
          domainId: created.id,
          parentTopicId,
          code: topic.code,
          title: topic.title,
          description: topic.description,
          order: topic.order,
        },
      });
    for (const topic of topics ?? []) {
      const parent = await add(topic);
      for (const child of topic.children ?? []) await add(child, parent.id);
    }
  }
}

export async function writeSections(
  tx: Tx,
  versionId: string,
  sections: readonly SectionContent[],
): Promise<void> {
  for (const { name, order, durationMinutes, questionCount } of sections) {
    await tx.templateSection.create({
      data: { templateVersionId: versionId, name, order, durationMinutes, questionCount },
    });
  }
}

/** Replaces the whole set of what is given; leaves the rest. */
export async function replaceStructure(
  tx: Tx,
  versionId: string,
  { domains, sections }: { domains?: DomainContent[]; sections?: SectionContent[] },
): Promise<void> {
  const where = { templateVersionId: versionId };
  if (domains) {
    const existing = await tx.templateDomain.findMany({ where });
    const topics = { domainId: { in: existing.map((d) => d.id) } };
    // Sub-objectives first: they point to their objective.
    await tx.templateTopic.deleteMany({ where: { ...topics, parentTopicId: { not: null } } });
    await tx.templateTopic.deleteMany({ where: topics });
    await tx.templateDomain.deleteMany({ where });
    await writeDomains(tx, versionId, domains);
  }
  if (sections) {
    await tx.templateSection.deleteMany({ where });
    await writeSections(tx, versionId, sections);
  }
}

export interface VersionContent extends ReturnType<typeof structureOf> {
  version: VersionValues;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Ids differ between versions even where the content does not. */
const content = (value: unknown) =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' ? undefined : v))) as unknown;

export function compareContent(from: VersionContent, to: VersionContent) {
  const before = new Map(from.domains.map((d) => [d.domainKey, d]));
  const after = new Map(to.domains.map((d) => [d.domainKey, d]));
  const [detailsBefore, detailsAfter] = [examDetailsOf(from.version), examDetailsOf(to.version)];
  return {
    changedFields: [
      ...CONTENT_FIELDS.filter((f) => !same(from.version[f], to.version[f])).map((field) => ({
        field: field as string,
        from: (from.version[field] ?? null) as unknown,
        to: (to.version[field] ?? null) as unknown,
      })),
      ...EXAM_DETAIL_PATHS.filter((f) => !same(detailsBefore[f], detailsAfter[f])).map((field) => ({
        field: field as string,
        from: (detailsBefore[field] ?? null) as unknown,
        to: (detailsAfter[field] ?? null) as unknown,
      })),
    ],
    domainsAdded: to.domains.filter((d) => !before.has(d.domainKey)).map((d) => d.name),
    domainsRemoved: from.domains.filter((d) => !after.has(d.domainKey)).map((d) => d.name),
    domainsChanged: to.domains
      .filter((d) => {
        const old = before.get(d.domainKey);
        return old && !same(content(old), content(d));
      })
      .map((d) => d.name),
    sectionsChanged: !same(content(from.sections), content(to.sections)),
  };
}

export const sameDomains = (a: VersionContent, b: VersionContent) =>
  same(content(a.domains), content(b.domains));
export const sameSections = (a: VersionContent, b: VersionContent) =>
  same(content(a.sections), content(b.sections)) &&
  same(a.version.sectionCount, b.version.sectionCount);
