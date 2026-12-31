/* Official Certification Template Library — Phase 2, real backend only.
   Shared navigation helper and status vocabulary for the
   `certification_templates`/`certification_template_versions` family, via
   GET/POST /platform-admin/certification-templates. Distinct from the
   `blueprints` module's "AI Research Requests" (AI research drafts,
   blueprint_draft_versions) — an official template is the governed,
   published artifact; a blueprint draft can inform one but never becomes
   one automatically. */
import { Icon, type IconName } from '@/components/icons';
import { Badge, type Tone } from '@/components/ui';
import { useAdmin } from '@/features/admin/core/kit';
import { ModuleTabs } from '@/features/admin/operations/kit';
import { accessFor } from '@/services/auth/access';
import { useRealAuth } from '@/services/auth/AuthProvider';

export type TplSection = 'tpl-library' | 'tpl-verify' | 'tpl-reviews' | 'tpl-reports' | 'tpl-sources';
export function useTplNav() {
  const { go, route } = useAdmin();
  const r = route.name === 'ext' ? route : null;
  const goTpl = (section: TplSection, view?: string, extra: { id?: string; tab?: string; dialog?: string; filter?: Record<string, string> } = {}) =>
    go({ name: 'ext', section, view, ...extra });
  return { goTpl, view: r?.view, rid: r?.id, rtab: r?.tab, rdialog: r?.dialog, rfilter: r?.filter };
}

export function TplTabs({ value }: { value: TplSection }) {
  const { goTpl } = useTplNav();
  const { contexts } = useRealAuth();
  const canSee = contexts ? accessFor(contexts).canSeeAdminSection : () => false;
  return (
    <ModuleTabs
      label="Official certification templates"
      value={value}
      onChange={(v) => goTpl(v)}
      tabs={([
        { value: 'tpl-library', label: 'Exam blueprints', icon: 'layers' },
        { value: 'tpl-verify', label: 'Verification queue', icon: 'badge-check' },
        { value: 'tpl-reviews', label: 'Template Reviews', icon: 'clock' },
        { value: 'tpl-reports', label: 'Change Reports', icon: 'flag' },
        { value: 'tpl-sources', label: 'Source Monitoring', icon: 'globe' },
      ] as { value: TplSection; label: string; icon: IconName }[]).filter((t) => t.value === value || canSee(t.value))}
    />
  );
}

/* ---------------- version lifecycle (real: draft | in_review | changes_requested |
   rejected | verified | published | superseded | retired | suspended) ---------------- */
export type TplVersionStatus = 'draft' | 'in_review' | 'changes_requested' | 'rejected' | 'verified' | 'published' | 'superseded' | 'retired' | 'suspended';
export const TPL_TONE: Record<TplVersionStatus, Tone> = {
  draft: 'neutral', in_review: 'info', changes_requested: 'warning', rejected: 'error',
  verified: 'brand', published: 'success', superseded: 'neutral', retired: 'neutral', suspended: 'error',
};
export const TPL_ICON: Record<TplVersionStatus, IconName> = {
  draft: 'edit', in_review: 'eye', changes_requested: 'alert', rejected: 'x-circle',
  verified: 'badge-check', published: 'award', superseded: 'folder', retired: 'archive', suspended: 'alert',
};
export const TPL_LABEL: Record<TplVersionStatus, string> = {
  draft: 'Draft', in_review: 'In review', changes_requested: 'Changes requested', rejected: 'Rejected',
  verified: 'Verified', published: 'Published', superseded: 'Superseded', retired: 'Retired', suspended: 'Suspended',
};
export const TplStatusBadge = ({ s }: { s: TplVersionStatus }) => (
  <Badge tone={TPL_TONE[s]}><Icon name={TPL_ICON[s]} size={11} className="me-1 inline" />{TPL_LABEL[s]}</Badge>
);

/* ---------------- field declared state (real: known | unknown | not_disclosed |
   not_applicable | needs_verification) ---------------- */
export type TplFieldState = 'known' | 'unknown' | 'not_disclosed' | 'not_applicable' | 'needs_verification';
export const FIELD_STATE_LABEL: Record<TplFieldState, string> = {
  known: 'Known', unknown: 'Not yet researched', not_disclosed: 'Not disclosed by the authority',
  not_applicable: 'Not applicable', needs_verification: 'Needs verification',
};
export const FIELD_STATES: TplFieldState[] = ['known', 'unknown', 'not_disclosed', 'not_applicable', 'needs_verification'];

export type TplFieldVerification = 'unverified' | 'verified' | 'rejected' | 'conflict';
export const FieldVerificationBadge = ({ v }: { v: TplFieldVerification }) => {
  const tone: Record<TplFieldVerification, Tone> = { unverified: 'neutral', verified: 'success', rejected: 'error', conflict: 'warning' };
  const label: Record<TplFieldVerification, string> = { unverified: 'Unverified', verified: 'Verified', rejected: 'Rejected', conflict: 'Conflict' };
  return <Badge tone={tone[v]}>{label[v]}</Badge>;
};

export type TemplateSummary = {
  id: string; code: string | null; title: string; status: 'active' | 'archived'; createdAt: string; updatedAt: string;
};
export type VersionSummary = { id: string; versionNumber: number; status: TplVersionStatus; submittedAt: string | null };
/** What the latest version's declared fields amount to, counted by the backend. */
export type Information = { verifiedOfficial: number; unverified: number; platformRecommended: number; notDisclosed: number; unknown: number };
export type TemplateRow = TemplateSummary & { versions: VersionSummary[]; authorityName: string | null; certificationName: string | null; examCode: string | null; information: Information };
/** "Published" says who may see a blueprint; this says how far its values can be trusted. */
export function InformationBadges({ i }: { i: Information }) {
  const parts: [number, Tone, string][] = [
    [i.verifiedOfficial, 'success', 'verified official'], [i.unverified, 'warning', 'unverified'], [i.platformRecommended, 'info', 'platform-recommended'],
    [i.notDisclosed, 'neutral', 'not disclosed'], [i.unknown, 'neutral', 'unknown'],
  ];
  const said = parts.filter(([n]) => n > 0);
  return said.length ? <span className="flex flex-wrap gap-1">{said.map(([n, tone, label]) => <Badge key={label} tone={tone}>{n} {label}</Badge>)}</span> : <Badge tone="neutral">Nothing recorded yet</Badge>;
}
export type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };

/** The structure and exam configuration of a version; null means no value was entered. */
export type VersionContent = {
  totalQuestions: number | null; totalMarks: number | null; minQuestions: number | null; maxQuestions: number | null;
  scoredQuestions: number | null; unscoredQuestions: number | null; durationMinutes: number | null; sectionCount: number | null;
  questionTypes: string[]; deliveryMode: string | null; languages: string[]; navigationMode: string | null; allowBreaks: boolean | null;
  scoringMethod: string | null; passingScore: string | null; passingScoreUnit: string | null;
  negativeMarkingEnabled: boolean | null; negativeMarkingFraction: string | null; partialCreditAllowed: boolean | null;
  /** Facts in words, by the names of EXAM_DETAIL_LABEL. */
  examDetails?: Record<string, string> | null;
};
export type TemplateVersion = VersionContent & {
  id: string; templateId: string; versionNumber: number; label: string | null; status: TplVersionStatus;
  revisionCounter: number; changeSummary: string | null;
  effectiveFrom: string | null; effectiveTo: string | null; lastVerifiedOn: string | null; nextReviewOn: string | null;
  submittedAt: string | null; verifiedAt: string | null; verifiedByUserId: string | null;
  publishedAt: string | null; publishedByUserId: string | null; copiedFromVersionId: string | null;
};
export type TemplateDetail = TemplateSummary & {
  authorityName: string | null; certificationName: string | null; examName: string | null; examCode: string | null; versions: TemplateVersion[];
};
export type SubTopic = { id?: string; code: string | null; title: string; description: string | null; order: number };
export type Topic = SubTopic & { children: SubTopic[] };
export type TemplateDomain = {
  id: string; domainKey: string; code: string | null; name: string; description: string | null; order: number;
  weightPct: string | null; weightMinPct: string | null; weightMaxPct: string | null;
  officialQuestionCount: number | null; suggestedMockCount: number | null; topics: Topic[];
};
export type TemplateSection = { id: string; name: string; order: number; durationMinutes: number | null; questionCount: number | null };
export type SourceDocument = {
  id: string; fileName: string; sizeBytes: number; sourceType: string; title: string | null; publisher: string | null;
  webAddress: string | null; revisionLabel: string | null; publishedOn: string | null;
};
export type FieldEvidence = { id: string; pageOrSection: string | null; quotation: string | null; decision: 'accepted' | 'rejected' | null; document: SourceDocument | null };
/** What an imported value cites. No copy of the source is held, so it is not evidence. */
export type Citation = { ref: string; title: string; publisher: string; webAddress: string; revision: string | null; reference: string; statement: string; recordedOn: string };
export type FieldRecord = {
  id: string; fieldPath: string; state: TplFieldState; origin: string; verification: TplFieldVerification;
  verifiedByUserId: string | null; verifiedAt: string | null; note: string | null; citations?: Citation[] | null; evidence: FieldEvidence[];
};
export type TemplateVersionDetail = TemplateVersion & {
  domains: TemplateDomain[]; sections: TemplateSection[]; fieldRecords: FieldRecord[];
  contributors: { id: string; userId: string; role: string | null }[];
  reviews: { id: string; actorUserId: string; decision: string; reason: string | null; createdAt: string }[];
  /** Names for the user ids above. */
  people: Record<string, string>;
};
export type Readiness = {
  blockers: string[];
  governance: { eligibleReviewers: number; eligiblePublishers: number; messages: string[]; youMayReview: boolean; youMayPublish: boolean };
};

/** Facts about the exam in words, by the names of EXAM_DETAILS in the backend's template-fields.ts. */
export const EXAM_DETAIL_LABEL: Record<string, string> = {
  officialExamName: 'Official exam name', documentRevision: 'Source document revision', sourcePublishedOn: 'Source publication date',
  officialEffectiveFrom: 'Exam in effect from', officialEffectiveTo: 'Exam in effect until', questionFormats: 'Official question formats', approachMix: 'Mix of approaches',
  sectionRules: 'Section rules', sectionProgression: 'Moving between sections', breakPolicy: 'Break policy', breakRules: 'Rules during breaks', reviewRules: 'Reviewing answers',
  randomisation: 'Randomisation', formatRules: 'Rules by question format', attemptLimits: 'Attempt limits', otherRules: 'Other rules',
  candidateInstructions: 'Candidate instructions', timeGuidance: 'Time management guidance',
};
/** The declarable fields, by the names of backend/src/modules/certification-templates/template-fields.ts. */
export const FIELD_LABEL: Record<string, string> = {
  totalQuestions: 'Total questions', totalMarks: 'Total marks', minQuestions: 'Minimum questions', maxQuestions: 'Maximum questions',
  scoredQuestions: 'Scored questions', unscoredQuestions: 'Unscored questions', durationMinutes: 'Exam duration', questionTypes: 'Question types',
  deliveryMode: 'Delivery mode', languages: 'Languages', navigationMode: 'Navigation', allowBreaks: 'Breaks', scoringMethod: 'Scoring method',
  passingScore: 'Passing score', negativeMarkingEnabled: 'Negative marking', partialCreditAllowed: 'Partial credit',
  domains: 'Domains, weights and objectives', sections: 'Sections', ...EXAM_DETAIL_LABEL,
};
export const fieldLabel = (path: string) => FIELD_LABEL[path] ?? path;
export const ORIGIN_LABEL: Record<string, string> = {
  official_source: 'Official source', platform_recommendation: 'Platform recommendation, not official', ai_extracted: 'Recorded by AI research, not official', academy_setting: 'Academy setting',
};
export const QUESTION_TYPE_LABEL: Record<string, string> = {
  single_choice: 'Single choice', multiple_select: 'Multiple select', true_false: 'True or false', fill_blank: 'Fill in the blank', short_answer: 'Short answer',
  scenario: 'Scenario', matching: 'Matching', ordering: 'Ordering', case_study: 'Case study',
};
export const when = (iso: string | null | undefined) => (iso ? iso.replace('T', ' ').slice(0, 16) : '—');
