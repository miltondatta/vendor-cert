/* Blueprint initiative · Milestone 2 · Certification metadata shown in the examination list and details. */
import { Icon } from '@/components/icons';
import { Badge, cx } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { certificationOf, type Config } from '@/data/domain/vendorExaminations';
import { mockFormatLabel, nameWithCode } from '@/services/examCreation/createExamFromBlueprint';
import { questionSelectionPending } from '@/services/examCreation/standardCreation';

export const creationLabel = (c: Config) => (certificationOf(c).creationMode === 'standard' ? 'Standard Certification' : 'Custom Certification');
export const certName = (c: Config) => certificationOf(c).officialBlueprintSnapshot?.certificationName ?? null;
export const blueprintVersionLabel = (c: Config) => certificationOf(c).officialBlueprintSnapshot?.versionLabel ?? null;
export const mockFormatOf = (c: Config) => { const f = certificationOf(c).mockConfigurationOverrides?.format; return f ? mockFormatLabel(f) : null; };

export function CreationBadge({ c, className }: { c: Config; className?: string }) {
  const std = certificationOf(c).creationMode === 'standard';
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', std ? 'bg-brand-50 text-brand-dark ring-brand/30' : 'bg-surface-2 text-ink-2 ring-line', className)}>
    <Icon name={std ? 'award' : 'edit'} size={11} />{std ? 'Standard Certification' : 'Custom Certification'}</span>;
}

/** List cell: creation mode, certification name and blueprint version. */
export function CertCell({ c }: { c: Config }) {
  const name = certName(c);
  return <div className="min-w-[150px]"><CreationBadge c={c} />
    {name ? <span className="mt-1 block text-[13px] text-ink">{name}</span> : <span className="mt-1 block text-[12px] text-ink-3">No examination template</span>}
    {blueprintVersionLabel(c) && <span className="block text-[11px] text-ink-3">Template {blueprintVersionLabel(c)}</span>}</div>;
}

/** Examination details → Overview: where the examination came from. */
export function CertificationSummary({ c }: { c: Config }) {
  const m = certificationOf(c);
  const s = m.officialBlueprintSnapshot; const ov = m.mockConfigurationOverrides;
  if (m.creationMode !== 'standard' || !s) return <p className="text-[13px] text-ink-2"><Badge>Custom Certification</Badge><span className="mt-2 block">Configured manually in the examination wizard. No examination template is linked.</span></p>;
  return <div>
    <DL cols={1} rows={[
      ['Creation', 'Standard Certification'],
      ...(s.templateTitle ? [['Template', s.templateTitle] as [string, string]] : []),
      ['Certification', nameWithCode(s.certificationName, s.certificationCode)],
      ['Certification authority', s.provider],
      ['Template version', `${s.versionLabel} (v${s.versionNumber}) · ${m.blueprintVersion}`],
      ['Mock format', ov ? mockFormatLabel(ov.format) : '—'],
      ['Planned', ov ? `${ov.questionCount.value} questions (${ov.questionCount.source}) · ${ov.durationMinutes.value} min (${ov.durationMinutes.source})` : '—'],
      ['Question selection', questionSelectionPending(c) ? 'Pending — no questions attached' : 'Started'],
      ...(m.internalDescription ? [['Internal description', m.internalDescription] as [string, string]] : []),
    ]} />
    <p className="mt-3 text-[12px] text-ink-3">The official snapshot was captured {s.capturedAt.replace('T', ' ')} and does not change if Platform Admin publishes a newer template version.</p>
  </div>;
}
