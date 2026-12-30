/* Examinations and questions of one Academy: the shapes of the backend's answers, their wording, and the rules for what
   a screen offers. Everything here is real data; the backend decides every action again. */
import type { Tone } from '@/components/ui';

export type { Paginated } from '@/features/organization-members/api';
export type Person = { id: string; name: string } | null;
/** Decimal numbers arrive as text. */
export type Num = number | string;

export type Stage = 'draft' | 'under_review' | 'changes_requested' | 'rejected' | 'approved' | 'published' | 'suspended' | 'archived';
export type VersionStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'published' | 'rejected' | 'superseded' | 'archived';
export type ExamType = 'mock' | 'practice' | 'topic_based' | 'full_length_simulation' | 'assessment_test';
export type Method = 'simple_pass_fail' | 'weighted_domain';
export type QuestionType = 'single_choice' | 'multiple_select' | 'true_false' | 'fill_blank' | 'short_answer' | 'scenario' | 'matching' | 'ordering' | 'case_study';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type QuestionStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'published' | 'rejected' | 'archived';
export type BankStatus = 'active' | 'inactive' | 'archived';

export type Certification = { id: string; name: string; code: string | null; ownerType: 'platform' | 'academy'; authority: { id: string; name: string; code: string | null } | null };
export type VersionSummary = {
  id: string; versionNumber: number; status: VersionStatus; totalQuestions: number; totalMarks: Num; totalDurationMinutes: number; passingThreshold: Num; passingThresholdType: 'marks' | 'percentage';
  availabilityStart: string | null; availabilityEnd: string | null; enrollmentDeadline: string | null; publishedAt: string | null; updatedAt: string;
};
export type Version = VersionSummary & {
  difficulty: string; randomizeQuestionOrder: boolean; randomizeOptionOrder: boolean; maxAttempts: number | null; retakeEligible: boolean; attemptPolicyNote: string | null; allowPartialCredit: boolean;
  instructions: string | null; revisionReason: string | null; negativeMarkingEnabled: boolean; negativeMarkingFraction: Num | null; createdAt: string; authorId: string;
};
export type VersionDetail = Version & { sections: Section[]; evaluationRule: { method: Method; domainWeights: Record<string, number> | null } | null };
export type Section = {
  id: string; name: string; description: string | null; domainTag: string | null; sequence: number; questionCount: number; marks: Num; questionTypeRestrictions: QuestionType[];
  durationMinutes: number | null; mandatory: boolean; passingThreshold: Num | null;
};
export type ExamRow = {
  id: string; name: string; code: string | null; description: string | null; examinationType: ExamType; language: string; status: string; stage: Stage; updatedAt: string; createdAt: string;
  currentVersionId: string | null; currentVersion: VersionSummary | null; publishedVersion: VersionSummary | null; certification: Certification; author: Person;
};
export type Exam = Omit<ExamRow, 'currentVersion'> & { currentVersion: Version | null; reviewer: Person };
export type Summary = { total: number; stages: Record<Stage, number>; awaitingReview: number };
export type Options = { certifications: Certification[]; evaluationMethods: { value: Method; label: string; description: string }[] };
export type Validation = { valid: boolean; errors: string[]; warnings: string[] };
export type Readiness = { independentReviewers: number; publishers: number; actorPreparedThis: boolean; actorMayReview: boolean; blockedReason: string | null };
export type HistoryEntry = { id: string; kind: string; createdAt: string; actor: Person; note: string | null; versionNumberAtAction: number | null; changes: Record<string, { from: string | null; to: string | null }> | null };
export type Chosen = { id: string; sectionId: string; questionId: string; marks: Num; domainTag: string | null; type: QuestionType; versionNumber: number; difficulty: Difficulty | null; text: string; selectionMethod: 'manual' | 'rule_based' };
export type Pool = { id: string; sectionId: string; label: string | null; bankIds: string[]; domainTags: string[]; difficulties: Difficulty[]; types: QuestionType[]; drawCount: number; marksPerQuestion: Num; eligibleCount: number };
export type Allocations = { manual: Chosen[]; pools: Pool[] };
export type Available = { id: string; type: QuestionType; domainTag: string | null; bank: { id: string; name: string }; shared: boolean; text: string; difficulty: Difficulty | null; marks: Num | null };
export type Sources = { banks: { id: string; name: string; shared: boolean; publishedQuestions: number }[]; domains: string[] };

export type Bank = { id: string; name: string; description: string | null; status: BankStatus; certificationId: string | null; certification?: { id: string; name: string } | null; _count?: { questions: number }; createdAt: string };
export type OptionInput = { label: string; isCorrect?: boolean; order?: number; matchKey?: string };
export type QuestionContent = { text?: string; options?: OptionInput[]; correctAnswer?: boolean; acceptedAnswers?: string[]; rubric?: string; scenarioContent?: string; subQuestions?: { text: string; options?: OptionInput[] }[] };
export type QuestionVersion = {
  id: string; versionNumber: number; status: string; authorId: string; title: string | null; content: QuestionContent; scenarioContent: string | null; explanation: string | null; referenceSource: string | null;
  marks: Num | null; difficulty: Difficulty | null; tags: string[]; estimatedTimeSeconds: number | null; revisionReason: string | null; createdAt: string;
};
export type Question = { id: string; bankId: string; type: QuestionType; status: QuestionStatus; domainTag: string | null; authorId: string; createdAt: string; currentVersion: QuestionVersion | null };

/* ---------------- wording ---------------- */
export const STAGE: Record<Stage, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, under_review: { label: 'Under review', tone: 'warning' }, changes_requested: { label: 'Changes requested', tone: 'warning' }, rejected: { label: 'Rejected', tone: 'error' },
  approved: { label: 'Approved', tone: 'info' }, published: { label: 'Published', tone: 'success' }, suspended: { label: 'Suspended', tone: 'warning' }, archived: { label: 'Archived', tone: 'neutral' },
};
export const VERSION_STATUS: Record<VersionStatus, { label: string; tone: Tone }> = {
  draft: STAGE.draft, in_review: STAGE.under_review, changes_requested: STAGE.changes_requested, rejected: STAGE.rejected, approved: STAGE.approved, published: STAGE.published,
  superseded: { label: 'Replaced', tone: 'neutral' }, archived: STAGE.archived,
};
export const QUESTION_STATUS: Record<QuestionStatus, { label: string; tone: Tone }> = {
  draft: STAGE.draft, in_review: STAGE.under_review, changes_requested: STAGE.changes_requested, approved: STAGE.approved, published: STAGE.published, rejected: STAGE.rejected, archived: STAGE.archived,
};
/** Only examinations call `inactive` "Suspended". */
export const BANK_STATUS: Record<BankStatus, { label: string; tone: Tone }> = { active: { label: 'Active', tone: 'success' }, inactive: { label: 'Inactive', tone: 'neutral' }, archived: { label: 'Archived', tone: 'neutral' } };
export const EXAM_TYPE: Record<ExamType, string> = { mock: 'Mock examination', practice: 'Practice', topic_based: 'Topic based', full_length_simulation: 'Full-length simulation', assessment_test: 'Assessment test' };
export const QUESTION_TYPE: Record<QuestionType, string> = {
  single_choice: 'Single choice', multiple_select: 'Multiple select', true_false: 'True or false', fill_blank: 'Fill in the blank', short_answer: 'Short answer', scenario: 'Scenario', matching: 'Matching', ordering: 'Ordering', case_study: 'Case study',
};
export const DIFFICULTY: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
export const HISTORY: Record<string, string> = {
  created: 'Created', details_changed: 'Name or description changed', version_started: 'New version started', submitted: 'Submitted for review', withdrawn: 'Taken back from review', changes_requested: 'Changes requested',
  rejected: 'Rejected', approved: 'Approved', published: 'Published', unpublished: 'Publication withdrawn', suspended: 'Suspended', resumed: 'Resumed', dates_changed: 'Dates changed', archived: 'Archived',
};
export const choices = <K extends string>(labels: Record<K, string | { label: string }>) =>
  (Object.entries(labels) as [K, string | { label: string }][]).map(([value, l]) => ({ value, label: typeof l === 'string' ? l : l.label }));

/* ---------------- numbers and dates ---------------- */
/** The scoring methods, as the backend names them. */
export const EVALUATION: Record<Method, string> = { simple_pass_fail: 'Pass or fail on the total score', weighted_domain: 'Weighted by domain' };
export const num = (n: Num | null | undefined) => (n == null ? '' : String(Number(n)));
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not set');
export const passMark = (v: Pick<VersionSummary, 'passingThreshold' | 'passingThresholdType'>) => `${num(v.passingThreshold)}${v.passingThresholdType === 'percentage' ? '%' : ' marks'}`;
/** For a date and time field, in the reader's own time zone. */
export const toLocal = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromLocal = (local: string) => (local ? new Date(local).toISOString() : null);

/* ---------------- what a screen offers ---------------- */
export type Can = (permission: string) => boolean;
export const isEditable = (e: Pick<Exam, 'status' | 'currentVersion'>, can: Can) =>
  can('exam.manage') && e.status !== 'archived' && (e.currentVersion?.status === 'draft' || e.currentVersion?.status === 'changes_requested');

export type ExamAction = 'submit-review' | 'withdraw-review' | 'approve' | 'request-revision' | 'reject' | 'publish' | 'dates' | 'deactivate' | 'activate' | 'new-version' | 'unpublish' | 'archive';
/** What this person can do with an examination in its present state. */
export function examActions(e: Pick<Exam, 'status' | 'currentVersion' | 'publishedVersion'>, can: Can): ExamAction[] {
  if (e.status === 'archived') return [];
  const v = e.currentVersion?.status;
  const offers: [ExamAction, boolean][] = [
    ['submit-review', can('exam.manage') && (v === 'draft' || v === 'changes_requested')],
    ['withdraw-review', can('exam.manage') && v === 'in_review'],
    ['approve', can('exam.grade') && v === 'in_review'],
    ['request-revision', can('exam.grade') && v === 'in_review'],
    ['reject', can('exam.grade') && v === 'in_review'],
    ['publish', can('examination.publish') && v === 'approved'],
    ['dates', can('examination.publish') && !!e.publishedVersion],
    ['deactivate', can('exam.manage') && e.status === 'active'],
    ['activate', can('exam.manage') && e.status === 'inactive' && !!e.publishedVersion],
    ['new-version', can('exam.manage') && (v === 'published' || v === 'superseded' || v === 'rejected')],
    ['unpublish', can('examination.publish') && !!e.publishedVersion],
    ['archive', can('exam.manage')],
  ];
  return offers.filter(([, on]) => on).map(([action]) => action);
}

export type QuestionAction = 'edit' | 'submit-review' | 'approve' | 'request-revision' | 'reject' | 'publish' | 'unpublish' | 'archive';
export function questionActions(status: QuestionStatus, can: Can): QuestionAction[] {
  const offers: [QuestionAction, boolean][] = [
    ['edit', can('question.update') && status !== 'archived' && status !== 'in_review'],
    ['submit-review', can('question.update') && status === 'draft'],
    ['approve', can('question.review') && status === 'in_review'],
    ['request-revision', can('question.review') && status === 'in_review'],
    ['reject', can('question.review') && status === 'in_review'],
    ['publish', can('question.review') && status === 'approved'],
    ['unpublish', can('question.review') && status === 'published'],
    ['archive', can('question.update') && status !== 'archived'],
  ];
  return offers.filter(([, on]) => on).map(([action]) => action);
}

/* ---------------- settings form ---------------- */
export type SettingsForm = {
  totalQuestions: string; totalMarks: string; totalDurationMinutes: string; passingThreshold: string; passingThresholdType: 'marks' | 'percentage'; evaluationMethod: Method; weights: { domain: string; weight: string }[];
  negativeMarkingEnabled: boolean; negativeMarkingFraction: string; allowPartialCredit: boolean; maxAttempts: string; randomizeQuestionOrder: boolean; randomizeOptionOrder: boolean;
  availabilityStart: string; availabilityEnd: string; enrollmentDeadline: string; instructions: string;
};
export const emptySettings = (): SettingsForm => ({
  totalQuestions: '', totalMarks: '', totalDurationMinutes: '', passingThreshold: '', passingThresholdType: 'percentage', evaluationMethod: 'simple_pass_fail', weights: [{ domain: '', weight: '' }],
  negativeMarkingEnabled: false, negativeMarkingFraction: '', allowPartialCredit: false, maxAttempts: '', randomizeQuestionOrder: false, randomizeOptionOrder: false,
  availabilityStart: '', availabilityEnd: '', enrollmentDeadline: '', instructions: '',
});
export function settingsOf(v: Version, rule: VersionDetail['evaluationRule']): SettingsForm {
  const weights = Object.entries(rule?.domainWeights ?? {}).map(([domain, weight]) => ({ domain, weight: String(weight) }));
  return {
    totalQuestions: num(v.totalQuestions), totalMarks: num(v.totalMarks), totalDurationMinutes: num(v.totalDurationMinutes), passingThreshold: num(v.passingThreshold), passingThresholdType: v.passingThresholdType,
    evaluationMethod: rule?.method ?? 'simple_pass_fail', weights: weights.length ? weights : [{ domain: '', weight: '' }],
    negativeMarkingEnabled: v.negativeMarkingEnabled, negativeMarkingFraction: num(v.negativeMarkingFraction), allowPartialCredit: v.allowPartialCredit, maxAttempts: num(v.maxAttempts),
    randomizeQuestionOrder: v.randomizeQuestionOrder, randomizeOptionOrder: v.randomizeOptionOrder, availabilityStart: toLocal(v.availabilityStart), availabilityEnd: toLocal(v.availabilityEnd),
    enrollmentDeadline: toLocal(v.enrollmentDeadline), instructions: v.instructions ?? '',
  };
}
export type Errors = Record<string, string>;
const positive = (s: string, whole = false) => s.trim() !== '' && Number(s) > 0 && (!whole || Number.isInteger(Number(s)));
/** The same rules as the backend, so that most mistakes are explained next to the field. */
export function settingsErrors(f: SettingsForm): Errors {
  const e: Errors = {};
  if (!positive(f.totalQuestions, true)) e.totalQuestions = 'Enter how many questions the examination has.';
  if (!positive(f.totalMarks)) e.totalMarks = 'Enter the total marks.';
  if (!positive(f.totalDurationMinutes, true)) e.totalDurationMinutes = 'Enter the duration in whole minutes.';
  if (!positive(f.passingThreshold)) e.passingThreshold = 'Enter the pass mark.';
  else if (f.passingThresholdType === 'percentage' && Number(f.passingThreshold) > 100) e.passingThreshold = 'A percentage cannot be more than 100.';
  else if (f.passingThresholdType === 'marks' && Number(f.passingThreshold) > Number(f.totalMarks)) e.passingThreshold = 'This is more than the total marks.';
  if (f.maxAttempts && !positive(f.maxAttempts, true)) e.maxAttempts = 'Enter a whole number, or leave it empty for no limit.';
  if (f.negativeMarkingEnabled && !(positive(f.negativeMarkingFraction) && Number(f.negativeMarkingFraction) <= 1)) e.negativeMarkingFraction = 'Enter a number above 0 and at most 1.';
  if (f.evaluationMethod === 'weighted_domain') {
    if (f.passingThresholdType === 'marks') e.passingThreshold = 'Weighted scoring needs a pass mark in percent.';
    const names = f.weights.map((w) => w.domain.trim());
    if (names.some((n) => !n) || f.weights.some((w) => !positive(w.weight))) e.weights = 'Give every domain a name and a weight above 0.';
    else if (new Set(names).size !== names.length) e.weights = 'Each domain can be listed only once.';
    else if (Math.abs(f.weights.reduce((sum, w) => sum + Number(w.weight), 0) - 100) > 0.001) e.weights = 'The weights must add up to 100.';
  }
  Object.assign(e, dateErrors(f));
  return e;
}
export function dateErrors(f: Pick<SettingsForm, 'availabilityStart' | 'availabilityEnd' | 'enrollmentDeadline'>): Errors {
  const e: Errors = {};
  if (f.availabilityStart && f.availabilityEnd && f.availabilityEnd <= f.availabilityStart) e.availabilityEnd = 'The end must be after the start.';
  if (f.enrollmentDeadline && f.availabilityEnd && f.enrollmentDeadline > f.availabilityEnd) e.enrollmentDeadline = 'The deadline cannot be after the end.';
  return e;
}
export const settingsBody = (f: SettingsForm) => ({
  totalQuestions: Number(f.totalQuestions), totalMarks: Number(f.totalMarks), totalDurationMinutes: Number(f.totalDurationMinutes), passingThreshold: Number(f.passingThreshold), passingThresholdType: f.passingThresholdType,
  evaluationMethod: f.evaluationMethod, ...(f.evaluationMethod === 'weighted_domain' ? { domainWeights: Object.fromEntries(f.weights.map((w) => [w.domain.trim(), Number(w.weight)])) } : {}),
  negativeMarkingEnabled: f.negativeMarkingEnabled, negativeMarkingFraction: f.negativeMarkingEnabled ? Number(f.negativeMarkingFraction) : null, allowPartialCredit: f.allowPartialCredit,
  maxAttempts: f.maxAttempts ? Number(f.maxAttempts) : null, randomizeQuestionOrder: f.randomizeQuestionOrder, randomizeOptionOrder: f.randomizeOptionOrder,
  availabilityStart: fromLocal(f.availabilityStart), availabilityEnd: fromLocal(f.availabilityEnd), enrollmentDeadline: fromLocal(f.enrollmentDeadline), instructions: f.instructions,
});

/* ---------------- question form ---------------- */
export type QuestionForm = {
  type: QuestionType; text: string; scenario: string; options: { label: string; correct: boolean }[]; pairs: { left: string; right: string }[]; correctAnswer: boolean; answers: string; rubric: string; parts: string[];
  explanation: string; reference: string; marks: string; difficulty: Difficulty | ''; domainTag: string; tags: string; reason: string;
};
const two = () => [{ label: '', correct: true }, { label: '', correct: false }];
export const emptyQuestion = (): QuestionForm => ({
  type: 'single_choice', text: '', scenario: '', options: two(), pairs: [{ left: '', right: '' }, { left: '', right: '' }], correctAnswer: true, answers: '', rubric: '', parts: [''],
  explanation: '', reference: '', marks: '1', difficulty: 'medium', domainTag: '', tags: '', reason: '',
});
export function questionFormOf(q: Question): QuestionForm {
  const v = q.currentVersion; const c = v?.content ?? {}; const f = emptyQuestion();
  const options = q.type === 'ordering' ? [...(c.options ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : c.options ?? [];
  const keys = [...new Set(options.flatMap((o) => o.matchKey ?? []))];
  return {
    ...f, type: q.type, text: c.text ?? '', scenario: v?.scenarioContent ?? '', options: options.length ? options.map((o) => ({ label: o.label, correct: !!o.isCorrect })) : q.type === 'scenario' ? [] : f.options,
    pairs: keys.length ? keys.map((k) => { const [l, r] = options.filter((o) => o.matchKey === k); return { left: l?.label ?? '', right: r?.label ?? '' }; }) : f.pairs,
    correctAnswer: c.correctAnswer ?? true, answers: (c.acceptedAnswers ?? []).join('\n'), rubric: c.rubric ?? '', parts: c.subQuestions?.map((s) => s.text) ?? f.parts,
    explanation: v?.explanation ?? '', reference: v?.referenceSource ?? '', marks: num(v?.marks), difficulty: v?.difficulty ?? '', domainTag: q.domainTag ?? '', tags: (v?.tags ?? []).join(', '),
  };
}
const lines = (s: string, by: RegExp | string = '\n') => s.split(by).map((x) => x.trim()).filter(Boolean);
export const usesOptions = (t: QuestionType) => ['single_choice', 'multiple_select', 'scenario', 'ordering'].includes(t);
export function questionErrors(f: QuestionForm): Errors {
  const e: Errors = {};
  if (f.type !== 'case_study' && !f.text.trim()) e.text = 'Enter the question.';
  if ((f.type === 'scenario' || f.type === 'case_study') && !f.scenario.trim()) e.scenario = 'Describe the situation.';
  if (usesOptions(f.type) && !(f.type === 'scenario' && !f.options.length)) {
    if (f.options.length < 2 || f.options.some((o) => !o.label.trim())) e.options = 'Enter at least two options and leave none empty.';
    else if (f.type !== 'ordering') {
      const right = f.options.filter((o) => o.correct).length;
      if (f.type === 'multiple_select' ? right < 1 : right !== 1) e.options = f.type === 'multiple_select' ? 'Mark at least one correct option.' : 'Mark exactly one correct option.';
    }
  }
  if (f.type === 'matching' && (f.pairs.length < 2 || f.pairs.some((p) => !p.left.trim() || !p.right.trim()))) e.options = 'Enter at least two complete pairs.';
  if (f.type === 'fill_blank' && !lines(f.answers).length) e.answers = 'Enter at least one accepted answer.';
  if (f.type === 'case_study' && (!f.parts.length || f.parts.some((p) => !p.trim()))) e.parts = 'Enter at least one part and leave none empty.';
  if (!positive(f.marks)) e.marks = 'Enter the marks for this question.';
  return e;
}
/** Only the fields that belong to this type: the backend refuses any other. */
export function questionBody(f: QuestionForm) {
  const t = f.type;
  const options: OptionInput[] | undefined = t === 'matching'
    ? f.pairs.flatMap((p, i) => [{ label: p.left.trim(), matchKey: `pair-${i + 1}`, order: i * 2 }, { label: p.right.trim(), matchKey: `pair-${i + 1}`, order: i * 2 + 1 }])
    : usesOptions(t) ? f.options.map((o, i) => ({ label: o.label.trim(), order: i, isCorrect: t === 'ordering' ? true : o.correct })) : undefined;
  return {
    ...(t !== 'case_study' ? { text: f.text.trim() } : { subQuestions: f.parts.map((text) => ({ text: text.trim() })) }),
    ...(t === 'scenario' || t === 'case_study' ? { scenarioContent: f.scenario.trim() } : {}),
    ...(options ? { options } : {}), ...(t === 'true_false' ? { correctAnswer: f.correctAnswer } : {}), ...(t === 'fill_blank' ? { acceptedAnswers: lines(f.answers) } : {}), ...(t === 'short_answer' ? { rubric: f.rubric } : {}),
    explanation: f.explanation, referenceSource: f.reference, marks: Number(f.marks), ...(f.difficulty ? { difficulty: f.difficulty } : {}), tags: lines(f.tags, ','), domainTag: f.domainTag.trim(),
  };
}
