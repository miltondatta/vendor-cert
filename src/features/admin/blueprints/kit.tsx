/* Certification Management — real backend only. Shared navigation helper
   and status vocabulary for Certification Authorities, Certifications and
   the AI Blueprint Discovery ("Examination Templates") screens. No demo
   context here any more — each page fetches its own data from the real
   API with useRealAuth()'s access token, the same self-contained pattern
   users.tsx/orgs.tsx/dashboard.tsx already use. */
import { Icon, type IconName } from '@/components/icons';
import { Badge, type Tone } from '@/components/ui';
import { useAdmin } from '@/features/admin/core/kit';
import { ModuleTabs } from '@/features/admin/operations/kit';
import { accessFor } from '@/services/auth/access';
import { useRealAuth } from '@/services/auth/AuthProvider';

/* ---------------- routing ---------------- */
export type BpSection = 'bp-authorities' | 'bp-catalog' | 'bp-templates' | 'bp-discovery';
export function useBpNav() {
  const { go, route } = useAdmin();
  const r = route.name === 'ext' ? route : null;
  const goBp = (section: BpSection, view?: string, extra: { id?: string; tab?: string; dialog?: string; filter?: Record<string, string> } = {}) =>
    go({ name: 'ext', section, view, ...extra });
  return { goBp, view: r?.view, rid: r?.id, rtab: r?.tab, rdialog: r?.dialog, rfilter: r?.filter };
}

export function BpTabs({ value }: { value: BpSection }) {
  const { goBp } = useBpNav();
  const { contexts } = useRealAuth();
  const canSee = contexts ? accessFor(contexts).canSeeAdminSection : () => false;
  return (
    <ModuleTabs
      label="Certification management"
      value={value}
      onChange={(v) => goBp(v)}
      tabs={([
        { value: 'bp-authorities', label: 'Authorities', icon: 'landmark' },
        { value: 'bp-catalog', label: 'Certifications', icon: 'award' },
        { value: 'bp-templates', label: 'Examination templates', icon: 'layers' },
        { value: 'bp-discovery', label: 'Research workspace', icon: 'sparkle' },
      ] as { value: BpSection; label: string; icon: IconName }[]).filter((t) => t.value === value || canSee(t.value))}
    />
  );
}

/* ---------------- Certification Authority status (real: active | inactive) ---------------- */
export type AuthorityApiStatus = 'active' | 'inactive';
export const AUTHORITY_TONE: Record<AuthorityApiStatus, Tone> = { active: 'success', inactive: 'neutral' };
export const AuthorityStatusBadge = ({ s }: { s: AuthorityApiStatus }) => (
  <Badge tone={AUTHORITY_TONE[s]} dot>{s === 'active' ? 'Active' : 'Inactive'}</Badge>
);

/* ---------------- Certification status (real: draft | active | inactive | archived) ---------------- */
export type CertApiStatus = 'draft' | 'active' | 'inactive' | 'archived';
export const CERT_TONE: Record<CertApiStatus, Tone> = { draft: 'neutral', active: 'success', inactive: 'warning', archived: 'neutral' };
export const CERT_LABEL: Record<CertApiStatus, string> = { draft: 'Draft', active: 'Active', inactive: 'Inactive', archived: 'Archived' };
export const CertStatusBadge = ({ s }: { s: CertApiStatus }) => <Badge tone={CERT_TONE[s]} dot>{CERT_LABEL[s]}</Badge>;

/* ---------------- Certification exam status (real: planned | active | retiring | retired) ---------------- */
export type ExamApiStatus = 'planned' | 'active' | 'retiring' | 'retired';
export const EXAM_TONE: Record<ExamApiStatus, Tone> = { planned: 'neutral', active: 'success', retiring: 'warning', retired: 'neutral' };
export const EXAM_LABEL: Record<ExamApiStatus, string> = { planned: 'Planned', active: 'Active', retiring: 'Retiring', retired: 'Retired' };
export const ExamStatusBadge = ({ s }: { s: ExamApiStatus }) => <Badge tone={EXAM_TONE[s]} dot>{EXAM_LABEL[s]}</Badge>;

/* ---------------- Blueprint (Examination Template) status ----------------
   Real enum: draft | processing | generated | under_review | approved |
   rejected | failed | archived. */
export type BlueprintApiStatus = 'draft' | 'processing' | 'generated' | 'under_review' | 'approved' | 'rejected' | 'failed' | 'archived';
export const BLUEPRINT_TONE: Record<BlueprintApiStatus, Tone> = {
  draft: 'neutral', processing: 'info', generated: 'brand', under_review: 'warning', approved: 'success', rejected: 'error', failed: 'error', archived: 'neutral',
};
export const BLUEPRINT_ICON: Record<BlueprintApiStatus, IconName> = {
  draft: 'edit', processing: 'sparkle', generated: 'sparkle', under_review: 'eye', approved: 'badge-check', rejected: 'x-circle', failed: 'alert', archived: 'folder',
};
export const BLUEPRINT_LABEL: Record<BlueprintApiStatus, string> = {
  draft: 'Draft', processing: 'Researching', generated: 'Research result', under_review: 'Under review', approved: 'Approved', rejected: 'Rejected', failed: 'Failed', archived: 'Archived',
};
export const BlueprintStatusBadge = ({ s }: { s: BlueprintApiStatus }) => (
  <Badge tone={BLUEPRINT_TONE[s]}><Icon name={BLUEPRINT_ICON[s]} size={11} className="me-1 inline" />{BLUEPRINT_LABEL[s]}</Badge>
);

/* ---------------- field-level provenance (matches the real, restored domains JSON shape) ----------------
   Each domain's description/weight/recommendedMockQuestionCount is stored as
   {state,value,evidenceIds,origin,verification,note} — see
   backend/scripts/restore-certification-reference-data.ts. Rendered here
   read-only; there is no admin UI to hand-edit a field's provenance. */
export type FieldState = 'known' | 'unknown' | 'not-disclosed' | 'not-applicable' | 'needs-verification';
export type RealField<T> = { state: FieldState; value: T | null; evidenceIds?: string[]; origin?: string; verification?: string; note?: string };

const STATE_LABEL: Record<FieldState, string> = {
  known: 'Known', unknown: 'Not researched', 'not-disclosed': 'Not disclosed by the authority', 'not-applicable': 'Not applicable', 'needs-verification': 'Needs verification',
};

export function FieldBadge({ field }: { field: RealField<unknown> }) {
  if (field.state === 'known') {
    if (field.verification === 'human-verified') return <Badge tone="success"><Icon name="badge-check" size={11} className="me-1 inline" />Human-verified</Badge>;
    if (field.verification === 'source-matched') return <Badge tone="info"><Icon name="file" size={11} className="me-1 inline" />AI-matched, not reviewed</Badge>;
    if (field.origin === 'derived') return <Badge tone="neutral"><Icon name="calculator" size={11} className="me-1 inline" />Platform-derived</Badge>;
    return <Badge tone="warning"><Icon name="alert" size={11} className="me-1 inline" />Unverified</Badge>;
  }
  return <Badge tone="neutral">{STATE_LABEL[field.state]}</Badge>;
}

export function FieldValue({ field, unit }: { field: RealField<string | number>; unit?: string }) {
  if (field.state === 'known' && field.value != null) return <span className="text-[14px] font-medium text-ink">{field.value}{unit ?? ''}</span>;
  return <span className="rounded-md border border-dashed border-line-strong px-1.5 py-0.5 text-[12px] font-medium text-ink-2">{STATE_LABEL[field.state]}</span>;
}
