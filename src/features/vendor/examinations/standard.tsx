/* Standard Certification building blocks: the choice on the "Create examination" screen, the read-only official standard,
   the mock settings form and the "Certification template" step of the examination editor. The creation workflow itself is
   in standardCreate.tsx. Drafts use the existing examination Config; a template never supplies questions. */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, Field, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { Panel } from '@/features/vendor/organization/kit';
import { ecur, type Config, type Exam, type MockFormat, type OfficialBlueprintSnapshot, type SnapshotField } from '@/data/domain/vendorExaminations';
import { EditorFrame, fmtMin, useEm } from '@/features/vendor/examinations/kit';
import { PARAMETER_LABELS, RULE_LABELS, formatValue } from '@/services/blueprints/model';
import {
  MOCK_FORMATS, allocate, applyMockSettings, defaultMockSettings, includedWeights, mockFormatLabel, mockSettingIssues, nameWithCode, officialDeviations, officialNumber, questionSelectionPending,
  readBlueprintCatalogue, type MockSettings,
} from '@/services/examCreation';

export const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/* ======================= Creation path choice (wizard introduction) ======================= */
export type CreationPath = 'standard' | 'custom';
export function CreationPathChoice({ value, onChange }: { value: CreationPath; onChange: (v: CreationPath) => void }) {
  const opts: { id: CreationPath; icon: IconName; title: string; desc: string; bullets: string[] }[] = [
    { id: 'standard', icon: 'award', title: 'Standard Certification', desc: 'Create a mock examination based on an officially published certification examination template maintained by the platform.', bullets: ['Official duration, question counts and domain weights where the authority publishes them', 'Full-length mock, short practice or domain-based practice', 'You still choose every question from your own banks'] },
    { id: 'custom', icon: 'edit', title: 'Custom Certification', desc: 'Create a custom examination by defining your own examination structure, duration, sections, domains and rules.', bullets: ['Your own name, code, type and sections', 'Your own duration, question counts, scoring and rules', 'No template needed'] },
  ];
  return <div role="radiogroup" aria-label="How do you want to create this examination?" className="grid gap-3 md:grid-cols-2">{opts.map((o) => {
    const on = value === o.id;
    return <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.id)} className={cx('flex h-full flex-col gap-2 rounded-card border p-4 text-start cursor-pointer', focusRing, on ? 'border-brand bg-brand-50/50 ring-1 ring-brand' : 'border-line bg-surface hover:border-line-strong')}>
      <span className="flex items-center gap-2"><span className={cx('flex h-9 w-9 items-center justify-center rounded-control', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={o.icon} size={18} /></span><span className="text-[15px] font-semibold">{o.title}</span></span>
      <span className="text-[13px] text-ink-2">{o.desc}</span>
      <ul className="space-y-1 text-[12px] text-ink-2">{o.bullets.map((b) => <li key={b} className="flex gap-1.5"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-brand" />{b}</li>)}</ul>
    </button>; })}</div>;
}

/* ======================= Snapshot field display ======================= */
/** A value without official disclosure shows its status, never a substitute. */
export const fieldText = (f: SnapshotField | undefined) => (f?.state === 'known' ? formatValue(f.value) : f?.state === 'not-disclosed' ? 'Not disclosed' : f?.state === 'not-applicable' ? 'Not applicable' : 'Requires verification');
export const CentralStandard = ({ children }: { children?: ReactNode }) => <Alert tone="info" title="Central examination standard — managed by Platform Admin">{children}</Alert>;
function Refs({ ids, s }: { ids: string[]; s: OfficialBlueprintSnapshot }) {
  const n = ids.map((id) => s.sources.findIndex((x) => x.id === id) + 1).filter((x) => x > 0);
  if (!n.length) return null;
  return <span className="ms-1 whitespace-nowrap align-super text-[10px] text-brand-dark">{n.map((x, i) => <a key={x} href={`#src-${x}`} className="hover:underline">{i ? ',' : ''}[{x}]</a>)}</span>;
}
function OfficialRow({ label, f, s, unit }: { label: string; f: SnapshotField | undefined; s: OfficialBlueprintSnapshot; unit?: string }) {
  const known = f?.state === 'known';
  return <div className="grid gap-1 border-b border-line py-2.5 last:border-0 sm:grid-cols-[200px_minmax(0,1fr)]">
    <dt className="text-[13px] text-ink-3">{label}</dt>
    <dd className="text-[14px]">{known ? `${fieldText(f)}${unit ? ` ${unit}` : ''}` : <Badge tone={fieldText(f) === 'Requires verification' ? 'warning' : 'neutral'}>{fieldText(f)}</Badge>}{f && <Refs ids={f.evidenceIds} s={s} />}</dd>
  </div>;
}

/** Official requirements, domains and sources of a snapshot. */
export function OfficialBlueprint({ s }: { s: OfficialBlueprintSnapshot }) {
  const P = s.parameters, R = s.rules, I = s.identity;
  return <div className="space-y-4">
    <Panel title="Certification identity">
      <DL rows={[
        ['Certification', nameWithCode(s.certificationName, s.certificationCode)], ['Exam code', <>{fieldText(I.examCode)}<Refs ids={I.examCode?.evidenceIds ?? []} s={s} /></>],
        ['Certification authority', <>{fieldText(I.issuingOrganization)}<Refs ids={I.issuingOrganization?.evidenceIds ?? []} s={s} /></>], ...(s.templateTitle ? [['Template', s.templateTitle] as [string, ReactNode]] : []), ['Template version', `${s.versionLabel} (v${s.versionNumber})`],
        ['Effective from', fieldText(I.effectiveFrom)], ['Effective to', fieldText(I.effectiveTo)],
        ['Document revision', fieldText(I.documentRevision)], ['Published to Academies', s.publishedAt ? s.publishedAt.replace('T', ' ') : '—'],
      ]} />
    </Panel>
    <Panel title={<span className="flex items-center gap-2"><Icon name="shield" size={16} className="text-brand-dark" />Official examination requirements</span>}>
      <p className="mb-2 text-[13px] text-ink-2">From the authority’s published documents. A value the authority doesn’t publish is shown as such and never estimated.</p>
      <dl>
        {Object.entries(PARAMETER_LABELS).filter(([k]) => P[k]).map(([k, label]) => <OfficialRow key={k} label={label.replace(' (minutes)', '')} f={P[k]} s={s} unit={k === 'durationMinutes' ? 'minutes' : undefined} />)}
      </dl>
    </Panel>
    <Panel title="Examination rules"><dl>{Object.entries(RULE_LABELS).filter(([k]) => R[k]).map(([k, label]) => <OfficialRow key={k} label={label} f={R[k]} s={s} />)}</dl></Panel>
    <Panel title="Sections">{s.sections?.length ? <ul className="divide-y divide-line text-[14px]">{[...s.sections].sort((a, b) => a.order - b.order).map((x) => <li key={x.id} className="flex flex-wrap justify-between gap-2 py-2"><span><span className="font-medium">{x.name}</span><span className="block text-[12px] text-ink-3">{x.domainIds.map((id) => s.domains.find((d) => d.id === id)?.name).filter(Boolean).join(', ') || 'No domains assigned'}</span></span><span className="text-ink-2">{x.durationMinutes.state === 'known' ? fmtMin(Number(x.durationMinutes.value)) : fieldText(x.durationMinutes)}</span></li>)}</ul>
      : <p className="text-[13px] text-ink-2">The template records no separate sections.</p>}</Panel>
    <Panel title="Domains and weights" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]">
        <thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-5 py-2 text-start">Domain</th><th className="px-3 py-2 text-end">Official weight</th><th className="px-3 py-2 text-start">Topics</th><th className="px-5 py-2 text-end">Recommended mock questions<span className="block text-[10px] font-normal normal-case tracking-normal">platform suggestion · not official</span></th></tr></thead>
        <tbody>{s.domains.map((d) => <tr key={d.id} className="border-t border-line align-middle">
          <td className="px-5 py-2.5"><span className="font-mono text-[12px] text-ink-3">{d.code}</span> <span className="font-medium">{d.name}</span></td>
          <td className="px-3 py-2.5 text-end tabular">{d.weight.state === 'known' ? `${d.weight.value}%` : d.weightRange?.state === 'known' ? formatValue(d.weightRange.value) : <span className="italic text-ink-3">{fieldText(d.weight)}</span>}<Refs ids={d.weight.evidenceIds} s={s} /></td>
          <td className="px-3 py-2.5 text-[12px] text-ink-2">{d.topics.length ? <details><summary className="cursor-pointer">{d.topics.length} topics</summary><ul className="mt-1 space-y-0.5">{d.topics.map((t) => <li key={t}>{t}</li>)}</ul></details> : '—'}</td>
          <td className="px-5 py-2.5 text-end tabular text-ink-2">{officialNumber(d.recommendedMockQuestionCount) ?? '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </Panel>
    <Panel title="Source references">
      <ol className="space-y-2 text-[13px]">{s.sources.map((x, i) => <li key={x.id} id={`src-${i + 1}`} className="flex gap-2"><span className="w-7 shrink-0 text-ink-3">[{i + 1}]</span><span className="min-w-0">
        <a href={x.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-dark hover:underline">{x.title}<Icon name="external" size={12} /></a>
        <span className="block text-[12px] text-ink-3">{x.organization} · {x.reference}</span></span></li>)}</ol>
      {!s.sources.length && <p className="text-[13px] text-ink-3">No sources recorded.</p>}
    </Panel>
  </div>;
}

/* ======================= Mock settings ======================= */
const toNum = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v.replace(/[^\d]/g, '')) || 0)));
function NumberField({ id, label, value, onChange, suffix, locked, hint }: { id: string; label: string; value: number | null; onChange: (n: number | null) => void; suffix: string; locked?: string; hint: ReactNode }) {
  return <div><label htmlFor={id} className="text-[13px] font-medium">{label}</label>
    <div className="relative mt-1 w-40"><TextInput id={id} inputMode="numeric" value={value === null ? '' : String(value)} disabled={!!locked} onChange={(x) => onChange(toNum(x.target.value))} className="pe-16" /><span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[12px] text-ink-3">{suffix}</span></div>
    <p className="mt-1 text-[12px] text-ink-3">{locked ?? hint}</p></div>;
}

export function MockSettingsForm({ s, value, onChange, idp = 'ms' }: { s: OfficialBlueprintSnapshot; value: MockSettings; onChange: (m: MockSettings) => void; idp?: string }) {
  const oq = officialNumber(s.parameters.totalQuestions); const om = officialNumber(s.parameters.durationMinutes);
  const full = value.format === 'full';
  const setFormat = (f: MockFormat) => onChange(defaultMockSettings(s, f));
  const ids = value.format === 'domain' ? value.domainIds : s.domains.map((d) => d.id);
  const weights = includedWeights(s, ids);
  const plan = value.questionCount ? allocate(s.domains.filter((d) => ids.includes(d.id)).map((d) => ({ id: d.id, w: officialNumber(d.weight) ?? 0 })), value.questionCount) : {};
  const issues = mockSettingIssues(s, value);
  return <div className="space-y-4">
    <div role="radiogroup" aria-label="Mock examination type" className="space-y-2">{MOCK_FORMATS.map((f) => <label key={f.id} className={cx('flex cursor-pointer gap-3 rounded-control border p-3', value.format === f.id ? 'border-brand bg-brand-50/50' : 'border-line hover:border-line-strong')}>
      <input type="radio" name={`${idp}-format`} className="mt-1 accent-[var(--brand)]" checked={value.format === f.id} onChange={() => setFormat(f.id)} />
      <span><span className="block text-[14px] font-medium">{f.label}</span><span className="block text-[12px] text-ink-3">{f.desc}</span></span></label>)}</div>
    {value.format === 'domain' && <fieldset><legend className="text-[13px] font-medium">Domains to practise</legend><div className="mt-1 space-y-1">{s.domains.map((d) => <Checkbox key={d.id} checked={value.domainIds.includes(d.id)} label={`${d.code} ${d.name}${d.weight.state === 'known' ? ` · ${d.weight.value}%` : ''}`}
      onChange={(on) => onChange({ ...value, domainIds: on ? s.domains.filter((x) => x.id === d.id || value.domainIds.includes(x.id)).map((x) => x.id) : value.domainIds.filter((x) => x !== d.id) })} />)}</div></fieldset>}
    <div className="flex flex-wrap gap-4">
      <NumberField id={`${idp}-q`} label="Question count" suffix="questions" value={value.questionCount} onChange={(n) => onChange({ ...value, questionCount: n })}
        locked={full && oq !== null ? `Official: ${oq} questions (fixed for a full-length mock).` : undefined}
        hint={full ? 'The authority doesn’t publish a question count. Set your own; it is recorded as an Academy setting.' : oq !== null ? `Official exam: ${oq} questions.` : 'Your setting.'} />
      <NumberField id={`${idp}-d`} label="Duration" suffix="minutes" value={value.durationMinutes} onChange={(n) => onChange({ ...value, durationMinutes: n })}
        locked={full && om !== null ? `Official: ${fmtMin(om)} (fixed for a full-length mock).` : undefined}
        hint={full ? 'The authority doesn’t publish a duration. Set your own.' : om !== null ? `Official exam: ${fmtMin(om)}.` : 'Your setting.'} />
    </div>
    <div>
      <p className="text-[13px] font-medium">Planned questions per domain</p>
      <p className="text-[12px] text-ink-3">From the official weights{value.format === 'domain' ? ', rescaled to the selected domains' : ''}. A planning target for question selection — no questions are added.</p>
      <table className="mt-1.5 w-full text-[13px]"><tbody>{s.domains.filter((d) => ids.includes(d.id)).map((d) => <tr key={d.id} className="border-t border-line"><td className="py-1.5 pe-2">{d.code} {d.name}</td><td className="py-1.5 text-end tabular text-ink-3">{weights[d.id] ?? 0}%</td><td className="w-16 py-1.5 text-end tabular font-medium">{plan[d.id] ?? '—'}</td></tr>)}</tbody></table>
    </div>
    {issues.length > 0 && <Alert tone="warning" title="Check these settings"><ul className="list-disc ps-4">{issues.map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
  </div>;
}

/* ======================= Wizard sub-step: Certification blueprint ======================= */
const settingsOf = (c: Config, s: OfficialBlueprintSnapshot): MockSettings => {
  const ov = c.certification?.mockConfigurationOverrides;
  return ov ? { format: ov.format, questionCount: ov.questionCount.value, durationMinutes: ov.durationMinutes.value, domainIds: ov.domainIds } : defaultMockSettings(s, 'full');
};
export function BlueprintStep({ e }: { e: Exam }) {
  const { update, toast, go } = useEm();
  const c = ecur(e).cfg; const meta = c.certification; const s = meta?.officialBlueprintSnapshot;
  const [m, setM] = useState<MockSettings | null>(() => (s ? settingsOf(c, s) : null));
  const [showOfficial, setShowOfficial] = useState(false);
  const live = useMemo(() => { if (!meta?.blueprintId) return null; return readBlueprintCatalogue().blueprints.find((b) => b.id === meta.blueprintId) ?? null; }, [meta?.blueprintId]);
  if (!meta || meta.creationMode !== 'standard' || !s || !m) return <EditorFrame exam={e} sub="basic" title="Certification template"><Alert tone="info" title="Custom Certification">This examination isn’t linked to an examination template.</Alert></EditorFrame>;
  const ov = meta.mockConfigurationOverrides;
  const newer = live?.publishedVersionId && live.publishedVersionId !== meta.blueprintVersion ? live.versions.find((v) => v.id === live.publishedVersionId) : null;
  const deviations = officialDeviations(c);
  const issues = mockSettingIssues(s, m);
  const changed = !ov || ov.format !== m.format || ov.questionCount.value !== m.questionCount || ov.durationMinutes.value !== m.durationMinutes || ov.domainIds.join() !== (m.format === 'domain' ? m.domainIds : s.domains.map((d) => d.id)).join();
  const apply = () => {
    try { update(e.id, (x) => applyMockSettings(x, m, stamp())); toast({ tone: 'success', title: 'Mock settings applied', body: 'Sections, duration and domain weights were updated. Your other settings were kept.' }); }
    catch (err) { toast({ tone: 'error', title: 'Not applied', body: err instanceof Error ? err.message : String(err) }); }
  };
  return (
    <EditorFrame exam={e} sub="blueprint" title="Certification template" description="This examination was created from a published examination template. Change the mock settings here; edit names, rules, scoring and availability in the other steps.">
      <div className="space-y-4">
        <CentralStandard>The official values below are read-only and stay as they were when this examination was created.</CentralStandard>
        <Panel title="Template" actions={<Button size="sm" variant="outline" leftIcon={showOfficial ? 'chevron-up' : 'chevron-down'} onClick={() => setShowOfficial((v) => !v)}>{showOfficial ? 'Hide official requirements' : 'Show official requirements'}</Button>}>
          <DL rows={[['Certification', nameWithCode(s.certificationName, s.certificationCode)], ['Certification authority', s.provider], ...(s.templateTitle ? [['Template', s.templateTitle] as [string, ReactNode]] : []), ['Template version', `${s.versionLabel} (v${s.versionNumber}) · ${meta.blueprintVersion}`], ['Snapshot captured', s.capturedAt.replace('T', ' ')],
            ['Mock format', ov ? mockFormatLabel(ov.format) : '—'], ['Planned', ov ? `${ov.questionCount.value} questions (${ov.questionCount.source === 'official' ? 'official' : 'mock configuration'}) · ${fmtMin(ov.durationMinutes.value)} (${ov.durationMinutes.source === 'official' ? 'official' : 'mock configuration'})` : '—']]} />
        </Panel>
        {newer && <Alert tone="warning" title={`A newer template version is published: ${newer.label}`}>This examination stays on {s.versionLabel}. To use the newer version, create a new Standard Certification examination.</Alert>}
        {deviations.length > 0 && <Alert tone="warning" title="Differs from the mock settings"><ul className="list-disc ps-4">{deviations.map((d) => <li key={d}>{d}</li>)}</ul></Alert>}
        {showOfficial && <OfficialBlueprint s={s} />}
        <Panel title="Mock settings">
          <MockSettingsForm s={s} value={m} onChange={setM} idp="bs" />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button leftIcon="refresh" disabled={(!changed && !deviations.length) || issues.length > 0} onClick={apply}>Apply mock settings</Button>
            {changed && <Button variant="ghost" onClick={() => setM(settingsOf(c, s))}>Discard changes</Button>}
            <span className="text-[12px] text-ink-3">Applying replaces the sections, duration and domain weights{c.items.length ? `; selected questions in removed sections are dropped` : ''}.</span>
          </div>
        </Panel>
        <Panel title="Internal description"><Field label="Notes for your Academy" htmlFor="bs-int" optional hint="Candidates never see this."><Textarea id="bs-int" rows={2} value={meta.internalDescription ?? ''} onChange={(x) => { const v = x.target.value; update(e.id, (y) => ({ ...y, certification: { ...y.certification!, internalDescription: v || undefined } })); }} /></Field></Panel>
        <Alert tone="info" title={questionSelectionPending(c) ? 'Question selection is pending' : 'Question selection has started'} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'pool' } })}>Go to question selection</Button>}>Templates never include questions. Choose approved questions from your own question banks in the Question selection step.</Alert>
      </div>
    </EditorFrame>
  );
}
