/* Blueprint initiative · Milestone 2 · Standard Certification examination creation.
   Creation path choice (wizard introduction), certification catalogue browser, blueprint preview with mock settings,
   and the "Certification blueprint" wizard sub-step. Drafts are created with createExamFromBlueprint() into the existing
   examination Config; no questions are supplied. Question selection stays in the existing wizard steps and the Academy's
   own Question Management records (integration in Milestone 3). */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, SearchField, TextInput, cx, focusRing, type Tone } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { taxChildren } from '@/data/domain/vendorIdentity';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { ecur, newConfig, type Config, type Exam, type MockFormat, type OfficialBlueprintSnapshot, type SnapshotField } from '@/data/domain/vendorExaminations';
import { EditorFrame, GuardBtn, fmtMin, useEm } from '@/features/vendor/examinations/kit';
import { FSel, useInsertExam } from '@/features/vendor/examinations/home';
import { STATE_LABEL, formatValue } from '@/services/blueprints/model';
import {
  DEMO_PUBLISHABLE, ExamCreationError, MOCK_FORMATS, allocate, applyMockSettings, createExamFromBlueprint, defaultMockSettings, findSelectableVersion,
  includedWeights, mockFormatLabel, mockSettingIssues, officialDeviations, officialNumber, readBlueprintCatalogue, simulatePlatformPublication, snapshotBlueprint,
  type CatalogueEntry, type MockSettings,
} from '@/services/examCreation';
import type { BlueprintStatus } from '@/types/certifications';

const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const BP_TONE: Record<BlueprintStatus | 'No blueprint', Tone> = { Draft: 'neutral', 'AI Research Completed': 'info', 'Needs Review': 'warning', Verified: 'success', Published: 'brand', Rejected: 'error', Superseded: 'neutral', 'No blueprint': 'neutral' };
export const BpStatus = ({ s }: { s: BlueprintStatus | 'No blueprint' }) => <Badge tone={BP_TONE[s]} dot>{s}</Badge>;

/* ======================= Creation path choice (wizard introduction) ======================= */
export type CreationPath = 'standard' | 'custom';
export function CreationPathChoice({ value, onChange }: { value: CreationPath; onChange: (v: CreationPath) => void }) {
  const opts: { id: CreationPath; icon: IconName; title: string; desc: string; bullets: string[] }[] = [
    { id: 'standard', icon: 'award', title: 'Standard Certification', desc: 'Start from a centrally approved certification blueprint, such as an official exam outline.', bullets: ['Official duration, question counts and domain weights where the provider states them', 'Full-length mock, short practice or domain-based practice', 'You still choose every question from your own banks'] },
    { id: 'custom', icon: 'edit', title: 'Custom Certification', desc: 'Configure every setting yourself in the examination wizard, as before.', bullets: ['Your own name, code, type and sections', 'Your own duration, question counts, scoring and rules', 'No blueprint needed'] },
  ];
  return <div role="radiogroup" aria-label="How do you want to create this examination?" className="grid gap-3 md:grid-cols-2">{opts.map((o) => {
    const on = value === o.id;
    return <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.id)} className={cx('flex h-full flex-col gap-2 rounded-card border p-4 text-start cursor-pointer', focusRing, on ? 'border-brand bg-brand-50/50 ring-1 ring-brand' : 'border-line bg-surface hover:border-line-strong')}>
      <span className="flex items-center gap-2"><span className={cx('flex h-9 w-9 items-center justify-center rounded-control', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={o.icon} size={18} /></span><span className="text-[15px] font-semibold">{o.title}</span></span>
      <span className="text-[13px] text-ink-2">{o.desc}</span>
      <ul className="space-y-1 text-[12px] text-ink-2">{o.bullets.map((b) => <li key={b} className="flex gap-1.5"><Icon name="check" size={13} className="mt-0.5 shrink-0 text-brand" />{b}</li>)}</ul>
    </button>; })}</div>;
}

/* ======================= Certification catalogue browser ======================= */
export function StandardCatalogue() {
  const { go, can, toast } = useEm();
  const [tick, setTick] = useState(0);
  const { entries } = useMemo(() => readBlueprintCatalogue(), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(''); const [provider, setProvider] = useState(''); const [category, setCategory] = useState(''); const [only, setOnly] = useState(false);
  const rows = entries.filter((e) => {
    const t = q.trim().toLowerCase();
    return (!t || e.certification.name.toLowerCase().includes(t) || e.certification.code.toLowerCase().includes(t) || (e.published?.identity.examCode.value ?? '').toString().toLowerCase().includes(t))
      && (!provider || e.certification.providerId === provider) && (!category || e.certification.category === category) && (!only || !!e.published);
  });
  const providers = [...new Map(entries.map((e) => [e.certification.providerId, e.provider?.name ?? e.certification.providerId])).entries()].map(([value, label]) => ({ value, label }));
  const categories = [...new Set(entries.map((e) => e.certification.category))].map((c) => ({ value: c, label: c }));
  const anyPublished = entries.some((e) => e.published);
  const demo = () => {
    try { simulatePlatformPublication(DEMO_PUBLISHABLE[0], stamp()); setTick((n) => n + 1); toast({ tone: 'success', title: 'CCNA 200-301 v2.0 blueprint published (simulated)', body: 'Prototype control: a simulated platform reviewer verified and published this version. Platform Admin → Certification Blueprints shows the same record.' }); }
    catch (err) { toast({ tone: 'error', title: 'Could not simulate publication', body: err instanceof Error ? err.message : String(err) }); }
  };
  return (
    <div>
      <PageHead back={{ label: 'Create examination', onClick: () => go({ page: 'em', view: 'new' }) }} title="Choose a certification" description="Certification blueprints are researched and approved centrally by the VCS platform team. Only verified and published blueprint versions can be used. Blueprints never contain questions." />
      {!anyPublished && <div className="mb-4"><Alert tone="info" title="No blueprint is published yet"
        action={can.create ? <Button size="sm" variant="outline" leftIcon="sparkle" onClick={demo}>Simulate platform publication</Button> : undefined}>
        Every blueprint is still in platform review, so none can be selected. <b>Prototype control:</b> simulate Platform Admin verifying and publishing the CCNA 200-301 v2.0 blueprint to try this path. The change history records it as a simulated review.</Alert></div>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={q} onChange={setQ} placeholder="Search by certification name or code" className="w-full sm:w-80" />
        <FSel label="Provider" value={provider} onChange={setProvider} all="All providers" options={providers} />
        <FSel label="Category" value={category} onChange={setCategory} all="All categories" options={categories} />
        <Checkbox checked={only} onChange={setOnly} label="Selectable only" />
        {(q || provider || category || only) && <Button variant="ghost" onClick={() => { setQ(''); setProvider(''); setCategory(''); setOnly(false); }}>Clear filters</Button>}
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {!rows.length ? <EmptyState icon="search" title="No certifications match" body="Try another name, code, provider or category." /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-start text-[14px]">
            <thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr>
              <th className="px-4 py-2.5 text-start">Certification</th><th className="px-3 py-2.5 text-start">Provider</th><th className="px-3 py-2.5 text-start">Category</th>
              <th className="px-3 py-2.5 text-start">Active versions</th><th className="px-3 py-2.5 text-start">Blueprint status</th><th className="px-4 py-2.5 text-end">Action</th></tr></thead>
            <tbody>{rows.map((e) => <CatalogueRow key={e.certification.id} e={e} onOpen={(id) => go({ page: 'em', view: 'blueprint', id })} canCreate={can.create} />)}</tbody>
          </table></div>)}
      </div>
      <p className="mt-3 text-[12px] text-ink-3">Not listed, or need a different structure? <button type="button" className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)} onClick={() => go({ page: 'em', view: 'new' })}>Create a Custom Certification examination</button> instead.</p>
    </div>
  );
}
function CatalogueRow({ e, onOpen, canCreate }: { e: CatalogueEntry; onOpen: (versionId: string) => void; canCreate: boolean }) {
  const c = e.certification;
  return <tr className="border-t border-line align-top hover:bg-surface-2/60">
    <td className="px-4 py-3"><span className="font-medium">{c.name}</span><span className="block font-mono text-[12px] text-ink-3">{c.code}{c.codeVerification !== 'human-verified' && c.codeVerification !== 'source-matched' ? ' · code not yet verified' : ''}</span></td>
    <td className="px-3 py-3 text-[13px] text-ink-2">{e.provider?.name ?? c.providerId}</td>
    <td className="px-3 py-3 text-[13px] text-ink-2">{c.category}</td>
    <td className="px-3 py-3">{e.activeVersions.length ? <ul className="space-y-1">{e.activeVersions.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-1.5 text-[12px]"><span className="text-ink">{v.label}</span><BpStatus s={v.status} /></li>)}</ul> : <span className="text-[12px] text-ink-3">—</span>}</td>
    <td className="px-3 py-3"><BpStatus s={e.blueprintStatus} /></td>
    <td className="px-4 py-3 text-end">{e.published
      ? <GuardBtn reason={canCreate ? null : 'Your role doesn’t include “Create exams”.'} size="sm" rightIcon="arrow-right" onClick={() => onOpen(e.published!.id)}>Preview blueprint</GuardBtn>
      : <span className="inline-block max-w-[220px] text-start text-[12px] text-ink-3">{e.reason}</span>}</td>
  </tr>;
}

/* ======================= Snapshot field display ======================= */
const fieldText = (f: SnapshotField | undefined) => (!f ? '—' : f.state === 'known' ? formatValue(f.value) : STATE_LABEL[f.state]);
function Refs({ ids, s }: { ids: string[]; s: OfficialBlueprintSnapshot }) {
  const n = ids.map((id) => s.sources.findIndex((x) => x.id === id) + 1).filter((x) => x > 0);
  if (!n.length) return null;
  return <span className="ms-1 whitespace-nowrap align-super text-[10px] text-brand-dark">{n.map((x, i) => <a key={x} href={`#src-${x}`} className="hover:underline">{i ? ',' : ''}[{x}]</a>)}</span>;
}
function OfficialRow({ label, f, s, unit }: { label: string; f: SnapshotField | undefined; s: OfficialBlueprintSnapshot; unit?: string }) {
  const known = f?.state === 'known';
  const silent = f && (f.state === 'unknown' || f.state === 'not-disclosed');
  return <div className="grid gap-1 border-b border-line py-2.5 last:border-0 sm:grid-cols-[200px_minmax(0,1fr)]">
    <dt className="text-[13px] text-ink-3">{label}</dt>
    <dd className={cx('text-[14px]', known ? 'text-ink' : 'italic text-ink-3')}>{fieldText(f)}{known && unit ? ` ${unit}` : ''}{f && <Refs ids={f.evidenceIds} s={s} />}
      {silent && <span className="ms-2 not-italic"><Badge tone="neutral">Not stated by the provider</Badge></span>}</dd>
  </div>;
}

/** Official requirements, domains and sources of a snapshot. */
export function OfficialBlueprint({ s }: { s: OfficialBlueprintSnapshot }) {
  const P = s.parameters, R = s.rules, I = s.identity;
  return <div className="space-y-4">
    <Panel title="Certification identity">
      <DL rows={[
        ['Certification', s.certificationName], ['Exam code', <>{fieldText(I.examCode)}<Refs ids={I.examCode?.evidenceIds ?? []} s={s} /></>],
        ['Issuing organization', <>{fieldText(I.issuingOrganization)}<Refs ids={I.issuingOrganization?.evidenceIds ?? []} s={s} /></>], ['Blueprint version', `${s.versionLabel} (v${s.versionNumber})`],
        ['Effective from', fieldText(I.effectiveFrom)], ['Effective to', fieldText(I.effectiveTo)],
        ['Document revision', fieldText(I.documentRevision)], ['Published to Academies', s.publishedAt ? s.publishedAt.replace('T', ' ') : '—'],
      ]} />
    </Panel>
    <Panel title={<span className="flex items-center gap-2"><Icon name="shield" size={16} className="text-brand-dark" />Official examination requirements</span>}>
      <p className="mb-2 text-[13px] text-ink-2">From the provider’s published documents, verified by the platform team. Values the provider doesn’t state are shown as such — they are never estimated.</p>
      <dl>
        <OfficialRow label="Examination duration" f={P.durationMinutes} s={s} unit="minutes" />
        <OfficialRow label="Total questions" f={P.totalQuestions} s={s} />
        <OfficialRow label="Scored questions" f={P.scoredQuestions} s={s} />
        <OfficialRow label="Unscored questions" f={P.unscoredQuestions} s={s} />
        <OfficialRow label="Number of sections" f={P.sectionCount} s={s} />
        <OfficialRow label="Question formats" f={R.questionFormats} s={s} />
        <OfficialRow label="Break policy" f={P.breakPolicy} s={s} />
        <OfficialRow label="Break restrictions" f={R.breakRestrictions} s={s} />
        <OfficialRow label="Navigation" f={R.navigationRules} s={s} />
        <OfficialRow label="Section restrictions" f={R.sectionRestrictions} s={s} />
        <OfficialRow label="Scoring method" f={R.scoringMethod} s={s} />
        <OfficialRow label="Passing score" f={R.passingScore} s={s} />
        <OfficialRow label="Approach mix" f={R.approachMix} s={s} />
        <OfficialRow label="Delivery modes" f={P.deliveryModes} s={s} />
        <OfficialRow label="Languages" f={P.languages} s={s} />
      </dl>
    </Panel>
    <Panel title="Domains and weights" pad={false}>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]">
        <thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-5 py-2 text-start">Domain</th><th className="px-3 py-2 text-end">Official weight</th><th className="px-3 py-2 text-start">Topics</th><th className="px-5 py-2 text-end">Recommended mock questions<span className="block text-[10px] font-normal normal-case tracking-normal">platform suggestion · not official</span></th></tr></thead>
        <tbody>{s.domains.map((d) => <tr key={d.id} className="border-t border-line align-top">
          <td className="px-5 py-2.5"><span className="font-mono text-[12px] text-ink-3">{d.code}</span> <span className="font-medium">{d.name}</span></td>
          <td className="px-3 py-2.5 text-end tabular">{d.weight.state === 'known' ? `${d.weight.value}%` : <span className="italic text-ink-3">{STATE_LABEL[d.weight.state]}</span>}<Refs ids={d.weight.evidenceIds} s={s} /></td>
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
        hint={full ? 'The provider doesn’t state a question count. Set your own; it is recorded as an Academy setting.' : oq !== null ? `Official exam: ${oq} questions.` : 'Your setting.'} />
      <NumberField id={`${idp}-d`} label="Duration" suffix="minutes" value={value.durationMinutes} onChange={(n) => onChange({ ...value, durationMinutes: n })}
        locked={full && om !== null ? `Official: ${fmtMin(om)} (fixed for a full-length mock).` : undefined}
        hint={full ? 'The provider doesn’t state a duration. Set your own.' : om !== null ? `Official exam: ${fmtMin(om)}.` : 'Your setting.'} />
    </div>
    <div>
      <p className="text-[13px] font-medium">Planned questions per domain</p>
      <p className="text-[12px] text-ink-3">From the official weights{value.format === 'domain' ? ', rescaled to the selected domains' : ''}. A planning target for question selection — no questions are added.</p>
      <table className="mt-1.5 w-full text-[13px]"><tbody>{s.domains.filter((d) => ids.includes(d.id)).map((d) => <tr key={d.id} className="border-t border-line"><td className="py-1.5 pe-2">{d.code} {d.name}</td><td className="py-1.5 text-end tabular text-ink-3">{weights[d.id] ?? 0}%</td><td className="w-16 py-1.5 text-end tabular font-medium">{plan[d.id] ?? '—'}</td></tr>)}</tbody></table>
    </div>
    {issues.length > 0 && <Alert tone="warning" title="Check these settings"><ul className="list-disc ps-4">{issues.map((m) => <li key={m}>{m}</li>)}</ul></Alert>}
  </div>;
}

/* ======================= Blueprint preview → create draft ======================= */
export function BlueprintPreviewPage({ id }: { id?: string }) {
  const { go, can, org, allExams, toast } = useEm();
  const insert = useInsertExam();
  const found = useMemo(() => findSelectableVersion(id), [id]);
  const snapshot = useMemo(() => (found ? snapshotBlueprint({ certification: found.entry.certification, provider: found.entry.provider, blueprint: found.blueprint, version: found.version, evidence: found.evidence }, stamp()) : null), [found]);
  const [m, setM] = useState<MockSettings | null>(() => (snapshot ? defaultMockSettings(snapshot, 'full') : null));
  if (!found || !snapshot || !m) return <div><PageHead back={{ label: 'Choose a certification', onClick: () => go({ page: 'em', view: 'standard' }) }} title="Blueprint not available" />
    <Panel><EmptyState icon="lock" title="This blueprint version can’t be selected" body="Only verified and published blueprint versions can be used. It may have been superseded or withdrawn by the platform team." action={<Button onClick={() => go({ page: 'em', view: 'standard' })}>Back to the catalogue</Button>} /></Panel></div>;
  const issues = mockSettingIssues(snapshot, m);
  const create = () => {
    try {
      const sel = { certification: found.entry.certification, provider: found.entry.provider, blueprint: found.blueprint, version: found.version, evidence: found.evidence };
      // Taxonomy stays the Academy's: the category matching the certification's category when one exists, otherwise the organization default.
      const industry = org.industry ?? 'it';
      const match = taxChildren(industry, 'category').find((t) => t.status === 'Active' && t.name.toLowerCase() === found.entry.certification.category.toLowerCase());
      const base = newConfig(m.format === 'full' ? 'timed' : 'fixed', { industry, category: match?.id ?? org.category ?? '', subcategory: '', domain: '' });
      const cfg = createExamFromBlueprint(sel, m, base, { at: stamp(), takenCodes: allExams.map((x) => ecur(x).cfg.basic.code) });
      insert(cfg, { step: 'blueprint', summary: `Created from blueprint ${found.version.label}`, note: 'No questions were added. Select them from your question banks in the Question selection step.' });
    } catch (err) { toast({ tone: 'error', title: 'Draft not created', body: err instanceof ExamCreationError ? err.message : String(err) }); }
  };
  return (
    <div>
      <PageHead back={{ label: 'Choose a certification', onClick: () => go({ page: 'em', view: 'standard' }) }} title={snapshot.certificationName}
        meta={<><BpStatus s="Published" /><span className="font-mono text-[12px] text-ink-3">{snapshot.certificationCode} · {snapshot.versionLabel}</span></>}
        description={`Issued by ${snapshot.provider.replace(/\.$/, '')}. Review the official requirements, then choose the kind of mock examination to create.`} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <OfficialBlueprint s={snapshot} />
        <div className="min-w-0">
          <Panel title={<span className="flex items-center gap-2"><Icon name="sliders" size={16} className="text-brand-dark" />Mock examination settings</span>}>
            <p className="mb-3 text-[13px] text-ink-2">These are your settings for a practice examination. Official values are marked; anything else is recorded as your choice.</p>
            <MockSettingsForm s={snapshot} value={m} onChange={setM} />
            <div className="mt-4 rounded-control bg-surface-2 p-3 text-[12px] text-ink-2"><Icon name="info" size={13} className="me-1 inline" />The draft starts with <b>no questions</b>. You’ll choose approved questions from your own question banks in the existing Question selection step. Scoring, availability, attempts and access start from your usual defaults and stay editable.</div>
            <GuardBtn reason={!can.create ? 'Your role doesn’t include “Create exams”.' : issues.length ? 'Fix the settings above first.' : null} className="mt-4 w-full" rightIcon="arrow-right" onClick={create}>Create draft examination</GuardBtn>
          </Panel>
        </div>
      </div>
    </div>
  );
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
  if (!meta || meta.creationMode !== 'standard' || !s || !m) return <EditorFrame exam={e} sub="basic" title="Certification blueprint"><Alert tone="info" title="Custom Certification">This examination isn’t linked to a certification blueprint.</Alert></EditorFrame>;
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
    <EditorFrame exam={e} sub="blueprint" title="Certification blueprint" description="This examination was created from a published certification blueprint. Change the mock settings here; edit names, rules, scoring and availability in the other steps.">
      <div className="space-y-4">
        <Panel title="Blueprint" actions={<Button size="sm" variant="outline" leftIcon={showOfficial ? 'chevron-up' : 'chevron-down'} onClick={() => setShowOfficial((v) => !v)}>{showOfficial ? 'Hide official requirements' : 'Show official requirements'}</Button>}>
          <DL rows={[['Certification', `${s.certificationName} (${s.certificationCode})`], ['Issuing organization', s.provider], ['Blueprint version', `${s.versionLabel} · ${meta.blueprintVersion}`], ['Snapshot captured', s.capturedAt.replace('T', ' ')],
            ['Mock format', ov ? mockFormatLabel(ov.format) : '—'], ['Planned', ov ? `${ov.questionCount.value} questions (${ov.questionCount.source === 'official' ? 'official' : 'your setting'}) · ${fmtMin(ov.durationMinutes.value)} (${ov.durationMinutes.source === 'official' ? 'official' : 'your setting'})` : '—']]} />
          <p className="mt-3 text-[12px] text-ink-3">The official snapshot is kept with this examination and doesn’t change when the platform updates the blueprint.</p>
        </Panel>
        {newer && <Alert tone="warning" title={`A newer blueprint version is published: ${newer.label}`}>This examination stays on {s.versionLabel}. To use the newer version, create a new Standard Certification examination from the catalogue.</Alert>}
        {deviations.length > 0 && <Alert tone="warning" title="Differs from the mock settings"><ul className="list-disc ps-4">{deviations.map((d) => <li key={d}>{d}</li>)}</ul></Alert>}
        {showOfficial && <OfficialBlueprint s={s} />}
        <Panel title="Mock settings">
          <MockSettingsForm s={s} value={m} onChange={setM} idp="bs" />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button leftIcon="refresh" disabled={!changed || issues.length > 0} onClick={apply}>Apply mock settings</Button>
            {changed && <Button variant="ghost" onClick={() => setM(settingsOf(c, s))}>Discard changes</Button>}
            <span className="text-[12px] text-ink-3">Applying replaces the sections, duration and domain weights{c.items.length ? `; selected questions in removed sections are dropped` : ''}.</span>
          </div>
        </Panel>
        <Alert tone="info" title="No questions yet" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'pool' } })}>Go to question selection</Button>}>Blueprints never include questions. Choose approved questions from your own question banks in the Question selection step.</Alert>
      </div>
    </EditorFrame>
  );
}
