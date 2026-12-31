import type {
  CertificationTemplateVersion,
  TemplateDomain,
  TemplateSection,
  TemplateTopic,
} from '@prisma/client';

/**
 * The parts of a version whose origin is recorded in `template_field_records`,
 * by the name they have in the API. Domains (with their weights and
 * objectives) and sections are declared as a whole. The pass mark's unit and
 * the negative-marking fraction belong to the field they qualify.
 */
/** Facts in words, kept together in `exam_details` and declared one by one like any other field. */
export const EXAM_DETAILS = {
  officialExamName: 'Official exam name',
  documentRevision: 'Source document revision',
  sourcePublishedOn: 'Source publication date',
  officialEffectiveFrom: 'Exam in effect from',
  officialEffectiveTo: 'Exam in effect until',
  questionFormats: 'Official question formats',
  approachMix: 'Mix of approaches',
  sectionRules: 'Section rules',
  sectionProgression: 'Moving between sections',
  breakPolicy: 'Break policy',
  breakRules: 'Rules during breaks',
  reviewRules: 'Reviewing answers',
  randomisation: 'Randomisation',
  formatRules: 'Rules by question format',
  attemptLimits: 'Attempt limits',
  otherRules: 'Other rules',
  candidateInstructions: 'Candidate instructions',
  timeGuidance: 'Time management guidance',
} as const;
export type ExamDetail = keyof typeof EXAM_DETAILS;
export const EXAM_DETAIL_PATHS = Object.keys(EXAM_DETAILS) as ExamDetail[];
export const isExamDetail = (path: string): path is ExamDetail => path in EXAM_DETAILS;
export const examDetailsOf = (version: { examDetails?: unknown }) =>
  (version.examDetails ?? {}) as Partial<Record<ExamDetail, string>>;

export const TEMPLATE_FIELDS = {
  totalQuestions: 'Total questions',
  totalMarks: 'Total marks',
  minQuestions: 'Minimum questions',
  maxQuestions: 'Maximum questions',
  scoredQuestions: 'Scored questions',
  unscoredQuestions: 'Unscored questions',
  durationMinutes: 'Exam duration',
  questionTypes: 'Question types',
  deliveryMode: 'Delivery mode',
  languages: 'Languages',
  navigationMode: 'Navigation',
  allowBreaks: 'Breaks',
  scoringMethod: 'Scoring method',
  passingScore: 'Passing score',
  negativeMarkingEnabled: 'Negative marking',
  partialCreditAllowed: 'Partial credit',
  domains: 'Domains, weights and objectives',
  sections: 'Sections',
  ...EXAM_DETAILS,
} as const;

export type TemplateFieldPath = keyof typeof TEMPLATE_FIELDS;
export const TEMPLATE_FIELD_PATHS = Object.keys(TEMPLATE_FIELDS) as TemplateFieldPath[];

/** Must be declared in every template, even if only as "not disclosed". */
export const CORE_FIELDS: readonly TemplateFieldPath[] = [
  'totalQuestions',
  'totalMarks',
  'durationMinutes',
  'questionTypes',
  'passingScore',
  'domains',
];

export type VersionValues = Partial<CertificationTemplateVersion>;

export function hasValue(
  path: TemplateFieldPath,
  version: VersionValues,
  domains: readonly unknown[],
  sections: readonly unknown[],
): boolean {
  if (path === 'domains') return domains.length > 0;
  if (path === 'sections') return sections.length > 0 || version.sectionCount != null;
  if (isExamDetail(path)) return !!examDetailsOf(version)[path];
  const value = version[path];
  return Array.isArray(value) ? value.length > 0 : value != null;
}

type Topic = Pick<
  TemplateTopic,
  'id' | 'domainId' | 'parentTopicId' | 'code' | 'title' | 'description' | 'order'
>;
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

/** Domains with their objectives, and each objective with its sub-objectives. */
export function structureOf(
  domains: readonly TemplateDomain[],
  topics: readonly Topic[],
  sections: readonly TemplateSection[],
) {
  const view = ({ id, code, title, description, order }: Topic) => ({
    id,
    code: code ?? null,
    title,
    description: description ?? null,
    order,
  });
  const childrenOf = (parent: Topic) =>
    topics
      .filter((t) => t.parentTopicId === parent.id)
      .sort(byOrder)
      .map(view);
  return {
    domains: [...domains].sort(byOrder).map((d) => ({
      id: d.id,
      domainKey: d.domainKey,
      code: d.code ?? null,
      name: d.name,
      description: d.description ?? null,
      order: d.order,
      weightPct: d.weightPct ?? null,
      weightMinPct: d.weightMinPct ?? null,
      weightMaxPct: d.weightMaxPct ?? null,
      officialQuestionCount: d.officialQuestionCount ?? null,
      suggestedMockCount: d.suggestedMockCount ?? null,
      topics: topics
        .filter((t) => t.domainId === d.id && !t.parentTopicId)
        .sort(byOrder)
        .map((t) => ({ ...view(t), children: childrenOf(t) })),
    })),
    sections: [...sections].sort(byOrder).map((s) => ({
      id: s.id,
      name: s.name,
      order: s.order,
      durationMinutes: s.durationMinutes ?? null,
      questionCount: s.questionCount ?? null,
    })),
  };
}
