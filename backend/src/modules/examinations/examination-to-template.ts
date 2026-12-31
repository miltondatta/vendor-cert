import type {
  ExaminationQuestion,
  ExaminationQuestionPool,
  ExaminationSection,
  ExaminationVersion,
} from '@prisma/client';
import type { UsableTemplate } from '../certification-templates/template-catalogue.service';
import type { DomainContent, SectionContent } from '../certification-templates/template-content';
import type { VersionValues } from '../certification-templates/template-fields';
import type { CreateBlueprintDto } from './dto/create-blueprint.dto';

interface ExaminationContent {
  version: ExaminationVersion;
  rule: { method: CreateBlueprintDto['evaluationMethod']; domainWeights: unknown } | null;
  sections: Pick<
    ExaminationSection,
    | 'name'
    | 'sequence'
    | 'questionCount'
    | 'durationMinutes'
    | 'domainTag'
    | 'questionTypeRestrictions'
  >[];
  questions: Pick<ExaminationQuestion, 'domainTag'>[];
  pools: Pick<ExaminationQuestionPool, 'domainTags' | 'drawCount'>[];
  /** The snapshot of the template it was made from, if any. */
  template: UsableTemplate | null;
}

/** Said to whoever saves the template, because someone could expect it to be there. */
export const NOT_IN_TEMPLATE = [
  'the questions and the banks they are drawn from',
  'dates, instructions, number of attempts and the order of questions',
  'marks and pass marks of single sections',
  'candidates, attempts and results',
];

const normalised = (text: string | null) =>
  text
    ?.trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/**
 * The structure and settings of an examination as the content of a template.
 * A pure function over the examination's own configuration: nothing about
 * candidates is even read. Where a value still equals the template it came
 * from, that wording is kept, so that its origin stays recognisable.
 */
export function templateContentOf({
  version,
  rule,
  sections: unordered,
  questions,
  pools,
  template,
}: ExaminationContent): {
  values: VersionValues;
  domains: DomainContent[];
  sections: SectionContent[];
} {
  const sections = [...unordered].sort((a, b) => a.sequence - b.sequence);
  const from = template?.version;
  const marks = Number(version.totalMarks);
  const sameSize = from?.totalQuestions === version.totalQuestions;
  const restricted =
    sections.length > 0 && sections.every((s) => s.questionTypeRestrictions.length);
  const types = [...new Set(sections.flatMap((s) => s.questionTypeRestrictions))];
  const fromTypes = from?.questionTypes ?? [];
  const sameTypes = types.length === fromTypes.length && types.every((t) => fromTypes.includes(t));
  const method = rule?.method ?? 'simple_pass_fail';

  const values = {
    totalQuestions: version.totalQuestions,
    totalMarks: Number.isInteger(marks) ? marks : null,
    durationMinutes: version.totalDurationMinutes,
    questionTypes: !restricted ? [] : sameTypes ? fromTypes : types,
    scoringMethod: from && normalised(from.scoringMethod) === method ? from.scoringMethod : method,
    passingScore: version.passingThreshold,
    passingScoreUnit: version.passingThresholdType === 'marks' ? 'marks' : 'percent',
    negativeMarkingEnabled: version.negativeMarkingEnabled,
    negativeMarkingFraction: version.negativeMarkingEnabled
      ? version.negativeMarkingFraction
      : null,
    partialCreditAllowed: version.allowPartialCredit,
    // Facts about the exam that an examination here does not hold.
    languages: from?.languages ?? [],
    deliveryMode: from?.deliveryMode ?? null,
    navigationMode: from?.navigationMode ?? null,
    allowBreaks: from?.allowBreaks ?? null,
    examDetails: from?.examDetails ?? {},
    ...(sameSize && {
      minQuestions: from?.minQuestions,
      maxQuestions: from?.maxQuestions,
      scoredQuestions: from?.scoredQuestions,
      unscoredQuestions: from?.unscoredQuestions,
    }),
  } as VersionValues;

  return {
    values,
    domains: domainsOf({ version, rule, sections, questions, pools, template }),
    sections: sections.map((s, order) => ({
      name: s.name,
      order,
      durationMinutes: s.durationMinutes,
      questionCount: s.questionCount,
    })),
  };
}

function domainsOf({
  version,
  rule,
  sections,
  questions,
  pools,
  template,
}: ExaminationContent): DomainContent[] {
  const known = template?.domains ?? [];
  const weights =
    rule?.method === 'weighted_domain'
      ? (rule.domainWeights as Record<string, number> | null)
      : null;
  const tags = [
    ...Object.keys(weights ?? {}),
    ...sections.map((s) => s.domainTag),
    ...questions.map((q) => q.domainTag),
    ...pools.flatMap((p) => p.domainTags),
  ].flatMap((tag) => tag?.trim() || []);
  const used = new Set(tags);
  // Nothing in the examination names a domain: what the template said still stands.
  if (!used.size) return known;

  const position = new Map(known.map((d, i) => [d.name.trim(), i]));
  const names = [...used].sort(
    (a, b) => (position.get(a) ?? known.length) - (position.get(b) ?? known.length),
  );
  const unchangedSet = names.length === known.length && names.every((n) => position.has(n));

  // How many questions each domain has, if the examination says so for all of them.
  const counted = new Map<string, number>();
  const count = (tag: string | null | undefined, n: number) =>
    tag && counted.set(tag.trim(), (counted.get(tag.trim()) ?? 0) + n);
  if (sections.every((s) => s.domainTag)) {
    for (const s of sections) count(s.domainTag, s.questionCount);
  } else {
    for (const q of questions) count(q.domainTag, 1);
    for (const p of pools) if (p.domainTags.length === 1) count(p.domainTags[0], p.drawCount);
  }
  const complete = [...counted.values()].reduce((sum, n) => sum + n, 0) === version.totalQuestions;

  const taken = new Set(known.map((d) => d.domainKey));
  const keyFor = (name: string) => {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'domain';
    let key = base;
    for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
    taken.add(key);
    return key;
  };
  return names.map((name, order) => {
    const same = known[position.get(name) ?? -1];
    const ownWeight = weights?.[name];
    const keepsWeight =
      ownWeight === undefined ? unchangedSet : ownWeight === Number(same?.weightPct);
    return {
      domainKey: same?.domainKey ?? keyFor(name),
      code: same?.code ?? null,
      name,
      description: same?.description ?? null,
      order: unchangedSet ? same!.order : order,
      weightPct: keepsWeight ? (same?.weightPct ?? null) : (ownWeight ?? null),
      weightMinPct: keepsWeight ? (same?.weightMinPct ?? null) : null,
      weightMaxPct: keepsWeight ? (same?.weightMaxPct ?? null) : null,
      officialQuestionCount: same?.officialQuestionCount ?? null,
      suggestedMockCount: complete
        ? (counted.get(name) ?? 0)
        : unchangedSet
          ? (same?.suggestedMockCount ?? null)
          : null,
      topics: same?.topics,
    };
  });
}
