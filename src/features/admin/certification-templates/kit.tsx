/* Official Certification Template Library — Phase 2, real backend only.
   Shared navigation helper and status vocabulary for the
   `certification_templates`/`certification_template_versions` family, via
   GET/POST /platform-admin/certification-templates. Distinct from the
   `blueprints` module's "Examination Templates" (AI research drafts,
   blueprint_draft_versions) — an official template is the governed,
   published artifact; a blueprint draft can inform one but never becomes
   one automatically. */
import { Icon, type IconName } from '@/components/icons';
import { Badge, type Tone } from '@/components/ui';
import { useAdmin } from '@/features/admin/core/kit';
import { ModuleTabs } from '@/features/admin/operations/kit';
import { accessFor } from '@/services/auth/access';
import { useRealAuth } from '@/services/auth/AuthProvider';

export type TplSection = 'tpl-library' | 'tpl-verify';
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
        { value: 'tpl-library', label: 'Template Library', icon: 'layers' },
        { value: 'tpl-verify', label: 'Verification queue', icon: 'badge-check' },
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
  id: string; kind: string; title: string; status: 'active' | 'archived';
  academyId: string | null; certificationId: string | null; certificationExamId: string | null; authorityId: string | null;
  createdAt: string; updatedAt: string;
};
export type TemplateVersion = {
  id: string; templateId: string; versionNumber: number; label: string | null; status: TplVersionStatus;
  revisionCounter: number; changeSummary: string | null;
  effectiveFrom: string | null; effectiveTo: string | null; lastVerifiedOn: string | null; nextReviewOn: string | null;
  submittedAt: string | null; verifiedAt: string | null; verifiedByUserId: string | null;
  publishedAt: string | null; publishedByUserId: string | null;
  totalQuestions: number | null; minQuestions: number | null; maxQuestions: number | null;
  scoredQuestions: number | null; unscoredQuestions: number | null; durationMinutes: number | null; sectionCount: number | null;
  questionTypes: string[]; deliveryMode: string | null; languages: string[]; navigationMode: string | null; allowBreaks: boolean;
  scoringMethod: string | null; passingScore: string | null; passingScoreUnit: string | null;
  negativeMarkingEnabled: boolean; negativeMarkingFraction: string | null; partialCreditAllowed: boolean;
  supersedesVersionId: string | null; copiedFromVersionId: string | null; createdByUserId: string;
};
export type TemplateDomain = {
  id: string; domainKey: string; code: string | null; name: string; description: string | null; order: number;
  weightPct: string | null; weightMinPct: string | null; weightMaxPct: string | null;
  officialQuestionCount: number | null; suggestedMockCount: number | null;
  topics: { id: string; code: string | null; title: string; description: string | null; order: number }[];
};
export type TemplateSection = { id: string; name: string; order: number; durationMinutes: number | null; questionCount: number | null };
export type TemplateFieldEvidence = { id: string; sourceDocumentId: string; pageOrSection: string | null; quotation: string | null; quotationFound: boolean; decision: string | null };
export type TemplateFieldRecord = {
  id: string; fieldPath: string; state: TplFieldState; origin: string; verification: TplFieldVerification;
  verifiedByUserId: string | null; verifiedAt: string | null; note: string | null; evidence: TemplateFieldEvidence[];
};
export type TemplateReview = { id: string; actorUserId: string; decision: string; reason: string | null; createdAt: string };
export type TemplateContributor = { id: string; userId: string; role: string | null };
export type TemplateVersionDetail = TemplateVersion & {
  domains: TemplateDomain[]; sections: TemplateSection[]; fieldRecords: TemplateFieldRecord[];
  contributors: TemplateContributor[]; reviews: TemplateReview[];
};
export type SourceDocument = { id: string; fileName: string; mimeType: string; sizeBytes: number; sourceType: string; title: string | null };
