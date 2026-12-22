/* Certification Blueprints — shared admin kit: state context, navigation, status vocabulary and the provenance
   indicators (AI-generated · Official source evidence · Human-verified · Unverified). */
import { createContext, useContext, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Tooltip, cx, type Tone } from '@/components/ui';
import { useAdmin } from '@/features/admin/core/kit';
import { ModuleTabs } from '@/features/admin/operations/kit';
import type {
  BlueprintDiscoveryJob, BlueprintField, BlueprintStatus, BlueprintVersion, Certification, CertificationBlueprint, DiscoveryJobStatus, SourceEvidence, VerificationStatus,
} from '@/types/certifications';
import { STATE_LABEL, displayField, provenanceOf, type BlueprintResearchAdapter, type Who } from '@/services/blueprints';

/* ---------------- state ---------------- */
export type BpCtxT = {
  certs: Certification[]; setCerts: (f: (c: Certification[]) => Certification[]) => void;
  blueprints: CertificationBlueprint[]; setBlueprints: (f: (b: CertificationBlueprint[]) => CertificationBlueprint[]) => void;
  evidence: SourceEvidence[]; setEvidence: (f: (e: SourceEvidence[]) => SourceEvidence[]) => void;
  jobs: BlueprintDiscoveryJob[]; setJobs: (f: (j: BlueprintDiscoveryJob[]) => BlueprintDiscoveryJob[]) => void;
  adapter: BlueprintResearchAdapter;
  who: () => Who;
  /** Applies a workflow function to one version; shows its error as a toast instead of changing anything. */
  applyVersion: (versionId: string, f: (v: BlueprintVersion) => BlueprintVersion, ok?: string) => boolean;
  /** Applies a function to a whole blueprint (publish, new version). */
  applyBlueprint: (blueprintId: string, f: (b: CertificationBlueprint) => CertificationBlueprint, ok?: string) => boolean;
};
export const BpCtx = createContext<BpCtxT | null>(null);
export const useBp = () => useContext(BpCtx)!;

export const findVersion = (bps: CertificationBlueprint[], id?: string) => {
  for (const b of bps) { const v = b.versions.find((x) => x.id === id); if (v) return { bp: b, v }; }
  return undefined;
};

/* ---------------- routing ---------------- */
export type BpSection = 'bp-catalog' | 'bp-discovery';
export function useBpNav() {
  const { go, route } = useAdmin();
  const r = route.name === 'ext' ? route : null;
  const goBp = (section: BpSection, view?: string, extra: { id?: string; tab?: string; dialog?: string; filter?: Record<string, string> } = {}) => go({ name: 'ext', section, view, ...extra });
  return { goBp, view: r?.view, rid: r?.id, rtab: r?.tab, rdialog: r?.dialog, rfilter: r?.filter };
}

export function BpTabs({ value }: { value: BpSection }) {
  const { goBp } = useBpNav();
  const { jobs } = useBp();
  return <ModuleTabs label="Certification blueprints" value={value} onChange={(v) => goBp(v)} tabs={[
    { value: 'bp-catalog', label: 'Catalogue', icon: 'book' },
    { value: 'bp-discovery', label: 'Blueprint discovery', icon: 'sparkle', count: jobs.filter((j) => j.status === 'AI Research Completed' || j.status === 'Researching').length },
  ]} />;
}

/* ---------------- status vocabulary ---------------- */
export const STATUS_TONE: Record<BlueprintStatus, Tone> = { Draft: 'neutral', 'AI Research Completed': 'brand', 'Needs Review': 'warning', Verified: 'info', Published: 'success', Rejected: 'error', Superseded: 'neutral' };
export const STATUS_ICON: Record<BlueprintStatus, IconName> = { Draft: 'edit', 'AI Research Completed': 'sparkle', 'Needs Review': 'eye', Verified: 'badge-check', Published: 'globe', Rejected: 'x-circle', Superseded: 'layers' };
export const StatusBadge = ({ s }: { s: BlueprintStatus }) => <Badge tone={STATUS_TONE[s]}><Icon name={STATUS_ICON[s]} size={11} className="me-1 inline" />{s}</Badge>;
export const WORKFLOW: BlueprintStatus[] = ['Draft', 'AI Research Completed', 'Needs Review', 'Verified', 'Published'];

export const JOB_TONE: Record<DiscoveryJobStatus, Tone> = { Queued: 'neutral', Researching: 'info', 'AI Research Completed': 'brand', 'Approved for review': 'success', Rejected: 'error', Failed: 'error' };
export const JobBadge = ({ s }: { s: DiscoveryJobStatus }) => <Badge tone={JOB_TONE[s]} dot>{s}</Badge>;

export const EV_TONE: Record<Exclude<VerificationStatus, 'conflict'>, Tone> = { unverified: 'warning', 'source-matched': 'info', 'human-verified': 'success', rejected: 'error' };
export const EV_LABEL: Record<Exclude<VerificationStatus, 'conflict'>, string> = { unverified: 'Not reviewed', 'source-matched': 'AI matched · not reviewed', 'human-verified': 'Reviewed by admin', rejected: 'Rejected' };

/* ---------------- provenance indicators ---------------- */
type Chip = { key: string; icon: IconName; label: string; cls: string; tip: string };
export const CHIP: Record<'ai' | 'official' | 'human' | 'unverified' | 'conflict' | 'derived', Chip> = {
  ai: { key: 'ai', icon: 'sparkle', label: 'AI-generated', cls: 'border-violet-200 bg-violet-50 text-violet-800', tip: 'Proposed by the AI Blueprint Discovery service.' },
  official: { key: 'official', icon: 'file', label: 'Official source', cls: 'border-sky-200 bg-sky-50 text-sky-800', tip: 'Backed by a statement from an official provider source.' },
  human: { key: 'human', icon: 'badge-check', label: 'Human-verified', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800', tip: 'A Platform Admin verified this against the source.' },
  unverified: { key: 'unverified', icon: 'alert', label: 'Unverified', cls: 'border-amber-200 bg-amber-50 text-amber-800', tip: 'No Platform Admin has verified this yet.' },
  conflict: { key: 'conflict', icon: 'flag', label: 'Sources conflict', cls: 'border-red-200 bg-red-50 text-red-800', tip: 'Official sources disagree. Resolve before verifying.' },
  derived: { key: 'derived', icon: 'calculator', label: 'Platform-derived', cls: 'border-line bg-surface-2 text-ink-2', tip: 'Calculated by the platform. Not an official figure.' },
};
export function ChipView({ c, count, compact }: { c: Chip; count?: number; compact?: boolean }) {
  return (
    <Tooltip label={c.tip}>
      <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[11px] font-medium', c.cls)}>
        <Icon name={c.icon} size={11} aria-hidden="true" />{compact ? <span className="sr-only">{c.label}</span> : c.label}{count != null && count > 1 && <span className="tabular">×{count}</span>}
      </span>
    </Tooltip>
  );
}
export function ProvenanceChips({ field, compact }: { field: BlueprintField<unknown>; compact?: boolean }) {
  const { evidence } = useBp();
  const p = provenanceOf(field, evidence);
  const live = evidence.filter((e) => field.evidenceIds.includes(e.id) && e.verification !== 'rejected').length;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {p.derived && <ChipView c={CHIP.derived} compact={compact} />}
      {p.ai && <ChipView c={CHIP.ai} compact={compact} />}
      {p.official && <ChipView c={CHIP.official} count={live} compact={compact} />}
      {p.conflict && <ChipView c={CHIP.conflict} compact={compact} />}
      {p.human ? <ChipView c={CHIP.human} compact={compact} /> : p.unverified && !p.conflict && <ChipView c={CHIP.unverified} compact={compact} />}
    </span>
  );
}
export function ProvenanceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line bg-surface px-4 py-3 text-[12px] text-ink-2" role="note" aria-label="Legend">
      <span className="font-semibold text-ink">Legend</span>
      {(['ai', 'official', 'human', 'unverified'] as const).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><ChipView c={CHIP[k]} /><span className="hidden lg:inline">{CHIP[k].tip}</span></span>)}
      <span className="inline-flex items-center gap-1.5"><ChipView c={CHIP.conflict} /></span>
      <span className="inline-flex items-center gap-1.5"><ChipView c={CHIP.derived} /></span>
    </div>
  );
}

/** Field value: the value when known, otherwise the distinct state label (and any proposed value). */
export function FieldValue({ field, unit }: { field: BlueprintField<unknown>; unit?: string }) {
  const d = displayField(field);
  if (!d.muted) return <span className="text-[14px] font-medium text-ink">{d.text}{unit && field.value != null ? unit : ''}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cx('rounded-md border border-dashed px-1.5 py-0.5 text-[12px] font-medium', field.state === 'needs-verification' ? 'border-amber-300 text-amber-800' : 'border-line-strong text-ink-2')}>{STATE_LABEL[field.state]}</span>
      {d.proposed && <span className="text-[13px] text-ink-2">Proposed: <span className="font-medium text-ink">{d.proposed}{unit ?? ''}</span></span>}
    </span>
  );
}

export const ProtoNote = ({ children }: { children?: ReactNode }) => (
  <p className="mt-6 flex items-start gap-2 text-[12px] text-ink-3"><Icon name="info" size={14} className="mt-0.5 shrink-0" />
    <span>{children ?? 'Frontend prototype. Research results are simulated from JSON prepared from official provider sources; no AI service is called and no key is held in the browser. Review changes are saved in this browser only — the JSON seed files are never modified. Blueprints never contain exam questions.'}</span></p>
);
