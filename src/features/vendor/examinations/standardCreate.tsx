/* Academy initiative · Milestone 5 · Create a Standard Certification mock examination:
   authority → certification → template version → examination standard → mock details → review → draft.
   The selection is in the page address; what the Academy typed is kept in the browser until the draft is created. */
import { useMemo, useState, type ReactNode } from 'react';
import { useKeep } from '@/app/unified/embed';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, SearchField, Select, Stepper, TextInput, Textarea, RadioGroup, cx, focusRing } from '@/components/ui';
import { DL } from '@/features/admin/core/kit';
import { taxChildren } from '@/data/domain/vendorIdentity';
import { PageHead, Panel, fmtDT } from '@/features/vendor/organization/kit';
import { ecur, newConfig, type Eligibility } from '@/data/domain/vendorExaminations';
import { ACCESS_CONDITIONS, DT, TZ } from '@/features/vendor/examinations/availability';
import { useInsertExam } from '@/features/vendor/examinations/home';
import { GuardBtn, fmtMin, useEm } from '@/features/vendor/examinations/kit';
import { CentralStandard, MockSettingsForm, OfficialBlueprint, fieldText, stamp } from '@/features/vendor/examinations/standard';
import {
  DEMO_PUBLISHABLE, ExamCreationError, authorityChoices, certificationChoices, checkSelection, contentKey, createStandardExam, defaultMockSettings, eligibleVersion, findSelectableVersion,
  mockFormatLabel, mockInfoIssues, nameWithCode, mockSettingIssues, reviewWasSimulated, selectionOf, simulatePlatformPublication, type CatalogueEntry, type MockExamInfo, type MockSettings,
} from '@/services/examCreation';
import type { TemplateSelection } from '@/services/examTemplates';

const STEPS = [['authority', 'Authority'], ['certification', 'Certification'], ['template', 'Template'], ['standard', 'Standard'], ['details', 'Mock details'], ['review', 'Review']] as const;
type StepId = (typeof STEPS)[number][0];
/** The unfinished examination of one Academy. */
type Pending = { selection: TemplateSelection; reviewedKey: string; mock: MockSettings; info: MockExamInfo };
const ELIGIBILITY: { value: Eligibility['mode']; label: string }[] = [
  { value: 'purchase', label: 'Purchase required' }, { value: 'free', label: 'Free' }, { value: 'all', label: 'All eligible candidates' }, { value: 'invite', label: 'Invitation only' }, { value: 'restricted', label: 'Restricted to an allow list' },
];

export function StandardCreate() {
  const { route, go, org } = useEm();
  const [pending, setPending] = useKeep<Pending | null>(`standardSetup:${org.id}`, null);
  // Links to one published version (the former preview page) continue at the template step.
  const linked = useMemo(() => (route.view === 'blueprint' ? findSelectableVersion(route.id) : null), [route.view, route.id]);
  const f = linked ? { step: 'template', authority: linked.entry.certification.providerId, certification: linked.entry.certification.id } : (route.filter ?? {}) as Record<string, string | undefined>;
  const authorities = authorityChoices();
  const authority = authorities.find((a) => a.authority.id === f.authority && a.active)?.authority;
  const entry = authority ? certificationChoices(authority.id).find((e) => e.certification.id === f.certification && e.certification.status === 'Active') : undefined;
  const mine = pending && entry && pending.selection.certificationId === entry.certification.id ? pending : null;
  // An address can't skip a step whose choice is missing.
  const asked = Math.max(0, STEPS.findIndex(([id]) => id === f.step));
  const at = Math.min(asked, !authority ? 0 : !entry ? 1 : !mine ? 2 : 5);
  const step: StepId = STEPS[at][0];
  const open = (s: StepId, x: { authority?: string; certification?: string } = {}) => {
    const filter: Record<string, string> = { step: s }; const a = x.authority ?? authority?.id, c = x.authority ? x.certification : x.certification ?? entry?.certification.id;
    if (a && s !== 'authority') filter.authority = a;
    if (c && s !== 'authority' && s !== 'certification') filter.certification = c;
    go({ page: 'em', view: 'standard', filter });
  };
  const back = at === 0 ? { label: 'Create examination', onClick: () => go({ page: 'em', view: 'new', filter: { path: 'standard' } }) } : { label: STEPS[at - 1][1], onClick: () => open(STEPS[at - 1][0]) };
  return <div>
    <PageHead back={back} title="Create a Standard Certification examination" description="Base a mock examination on a published template. The template defines the official structure; you add the mock details and, later, your own questions." />
    <p className="mb-4 text-[13px] font-medium text-ink-2 md:hidden">Step {at + 1} of {STEPS.length}: {STEPS[at][1]}</p>
    <div className="mb-5 hidden md:block"><Stepper steps={STEPS.map(([, label]) => ({ label }))} current={at} onStep={(i) => i !== at && open(STEPS[i][0])} /></div>
    {route.view === 'blueprint' && !linked && <div className="mb-4"><Alert tone="warning" title="This template version can’t be selected">It isn’t the published version of an available template. Choose a certification to see what is available.</Alert></div>}
    {step === 'authority' && <AuthorityStep choices={authorities} onPick={(id) => open('certification', { authority: id })} />}
    {step === 'certification' && <CertificationStep name={authority!.name} entries={certificationChoices(authority!.id)} onPick={(id) => open('template', { certification: id })} onBack={() => open('authority')} />}
    {step === 'template' && <TemplateStep entry={entry!} onBack={() => open('certification')} onPick={(selection, reviewedKey, mock) => {
      // Choosing the same version again keeps what was typed; another version starts fresh.
      const keep = mine?.selection.templateVersionId === selection.templateVersionId && mine.reviewedKey === reviewedKey ? mine : null;
      setPending(keep ?? { selection, reviewedKey, mock, info: { name: '', internal: '', desc: '', instructions: '', availability: structuredClone(newConfig('timed').availability), eligibility: 'purchase' } });
      open('standard');
    }} />}
    {at >= 3 && mine && <Configure step={step} pending={mine} setPending={setPending} open={open} />}
  </div>;
}

/* ======================= 1 · Authority ======================= */
const Card = ({ onClick, disabled, children, label }: { onClick: () => void; disabled?: boolean; children: ReactNode; label: string }) => (
  <button type="button" disabled={disabled} aria-label={label} onClick={onClick} className={cx('flex h-full w-full items-start gap-3 rounded-card border border-line bg-surface p-4 text-start shadow-card enabled:cursor-pointer enabled:hover:border-brand disabled:cursor-not-allowed disabled:opacity-60', focusRing)}>{children}</button>);

function AuthorityStep({ choices, onPick }: { choices: ReturnType<typeof authorityChoices>; onPick: (id: string) => void }) {
  const [q, setQ] = useState(''); const t = q.trim().toLowerCase();
  const rows = choices.filter(({ authority: a }) => !t || [a.name, a.shortName, a.code].some((x) => x.toLowerCase().includes(t)));
  if (!choices.some((c) => c.active)) return <Panel><EmptyState icon="award" title="No certification authority is available" body="Platform Admin has not activated any certification authority yet. You can still create a Custom Certification examination." /></Panel>;
  return <section aria-labelledby="sc-a"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="sc-a" className="text-h3 font-semibold">Select a certification authority</h2><SearchField value={q} onChange={setQ} placeholder="Search authorities" className="w-full sm:w-72" /></div>
    {!rows.length ? <Panel><EmptyState icon="search" title="No authority matches your search" body="Try another name or abbreviation." /></Panel> :
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map(({ authority: a, active, certifications, withTemplate }) => <li key={a.id}><Card label={`${a.name}${active ? '' : ' (inactive)'}`} disabled={!active} onClick={() => onPick(a.id)}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-control bg-brand-50 text-[11px] font-semibold text-brand-dark">{a.logo ? <img src={a.logo} alt="" className="h-full w-full object-contain" /> : a.shortName.length <= 4 ? a.shortName : <Icon name="building" size={18} />}</span>
        <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{a.name}</span>{a.shortName !== a.name && <span className="block text-[12px] text-ink-3">{a.shortName}</span>}
          <span className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-2"><Badge tone={active ? 'success' : 'neutral'} dot>{active ? 'Active' : 'Inactive'}</Badge>{certifications} certification{certifications === 1 ? '' : 's'} · {withTemplate} with a published template</span></span>
      </Card></li>)}</ul>}
  </section>;
}

/* ======================= 2 · Certification ======================= */
function CertificationStep({ name, entries, onPick, onBack }: { name: string; entries: CatalogueEntry[]; onPick: (id: string) => void; onBack: () => void }) {
  const [q, setQ] = useState(''); const t = q.trim().toLowerCase();
  const rows = entries.filter(({ certification: c }) => !t || c.name.toLowerCase().includes(t) || c.code.toLowerCase().includes(t));
  if (!entries.length) return <Panel><EmptyState icon="award" title="No certifications yet" body={`${name} has no certifications in the catalogue.`} action={<Button onClick={onBack}>Choose another authority</Button>} /></Panel>;
  return <section aria-labelledby="sc-c"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="sc-c" className="text-h3 font-semibold">Select a certification from {name}</h2><SearchField value={q} onChange={setQ} placeholder="Search by name or code" className="w-full sm:w-72" /></div>
    {!rows.length ? <Panel><EmptyState icon="search" title="No certification matches your search" body="Try another name or code." /></Panel> :
      <ul className="grid gap-3 md:grid-cols-2">{rows.map((e) => { const c = e.certification, active = c.status === 'Active', ok = eligibleVersion(e); return <li key={c.id}><Card label={`${c.name}${active ? '' : ' (inactive)'}`} disabled={!active} onClick={() => onPick(c.id)}>
        <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{c.name}</span>
          <span className="block text-[12px] text-ink-3"><span className="font-mono">{c.code || 'Code not recorded'}</span>{c.level && c.level !== 'Not recorded' ? ` · ${c.level}` : ''} · {c.category}</span>
          <span className="mt-2 block">{!active ? <Badge>Inactive</Badge> : ok ? <Badge tone="success" dot>Template available</Badge> : <Badge>No published template</Badge>}</span></span>
        {active && <Icon name="arrow-right" size={16} className="mt-1 shrink-0 text-ink-3" />}
      </Card></li>; })}</ul>}
  </section>;
}

/* ======================= 3 · Template version ======================= */
function TemplateStep({ entry, onPick, onBack }: { entry: CatalogueEntry; onPick: (s: TemplateSelection, key: string, mock: MockSettings) => void; onBack: () => void }) {
  const { can, toast } = useEm(); const [, redraw] = useState(0);
  const e = certificationChoices(entry.certification.providerId).find((x) => x.certification.id === entry.certification.id) ?? entry;
  const v = eligibleVersion(e), c = e.certification;
  const demo = !v && e.certification.status === 'Active' && !e.blueprint?.archivedAt ? e.blueprint?.versions.find((x) => DEMO_PUBLISHABLE.includes(x.id) && x.status !== 'Published' && x.status !== 'Superseded' && x.status !== 'Rejected') : undefined;
  if (!v) return <div className="space-y-4">
    <Panel><EmptyState icon="layers" title="No published examination template is currently available for this certification." body={e.published ? 'The published version can’t be used for new examinations right now.' : e.reason?.includes('inactive') ? e.reason : `Platform Admin publishes templates for ${c.name} after verifying them.`} action={<Button onClick={onBack}>Back to certification selection</Button>} /></Panel>
    {demo && !e.blueprint?.publishedVersionId && can.create && <Alert tone="info" title="Prototype control" action={<Button size="sm" variant="outline" leftIcon="sparkle" onClick={() => {
      try { simulatePlatformPublication(demo.id, stamp()); redraw((n) => n + 1); toast({ tone: 'success', title: 'Template published (simulated)', body: 'The version history shows that no person reviewed it.' }); }
      catch (err) { toast({ tone: 'error', title: 'Could not simulate publication', body: err instanceof Error ? err.message : String(err) }); }
    }}>Simulate platform publication</Button>}>To try this workflow, simulate Platform Admin reviewing and publishing “{demo.label}”. Unconfirmed and disputed values stay without an official value.</Alert>}
  </div>;
  const selection = selectionOf(e, v.id); const { snapshot } = checkSelection(selection, stamp()); if (!snapshot) return null;
  const P = snapshot.parameters, sim = reviewWasSimulated(v);
  return <section aria-labelledby="sc-t"><h2 id="sc-t" className="mb-3 text-h3 font-semibold">Select an examination template</h2>
    <Panel title={e.blueprint!.title} actions={<Badge tone="success" dot>Published</Badge>}>
      <DL rows={[['Certification', nameWithCode(c.name, c.code)], ['Version', `${v.versionNumber} · ${v.label}`], ['Effective from', fieldText(snapshot.identity.effectiveFrom)],
        ['Total questions', fieldText(P.totalQuestions)], ['Duration', P.durationMinutes?.state === 'known' ? fmtMin(Number(P.durationMinutes.value)) : fieldText(P.durationMinutes)],
        ['Verification', sim ? 'Simulated review (prototype control), not checked by a person' : `Verified by Platform Admin${v.verification.verifiedAt ? ` on ${v.verification.verifiedAt.slice(0, 10)}` : ''}`]]} />
      <div className="mt-5 flex flex-wrap gap-2"><Button rightIcon="arrow-right" onClick={() => onPick(selection, contentKey(snapshot), defaultMockSettings(snapshot, 'full'))}>Use this template version</Button><Button variant="ghost" onClick={onBack}>Choose another certification</Button></div>
    </Panel>
    <p className="mt-3 text-[12px] text-ink-3">Only the published version can be used. Your examination keeps this version even if a newer one is published later.</p>
  </section>;
}

/* ======================= 4–6 · Standard, mock details, review ======================= */
function Configure({ step, pending, setPending, open }: { step: StepId; pending: Pending; setPending: (p: Pending | null) => void; open: (s: StepId) => void }) {
  const { can, org, allExams, toast, go } = useEm(); const insert = useInsertExam();
  const { selection, reviewedKey, mock, info } = pending;
  const [tried, setTried] = useState(false); const [failed, setFailed] = useState<string | null>(null);
  const check = checkSelection(selection, stamp(), reviewedKey), s = check.snapshot;
  if (check.problems.length || !s) return <Panel><Alert tone="error" title="This template version can no longer be used"><ul className="list-disc ps-4">{check.problems.map((m) => <li key={m}>{m}</li>)}</ul></Alert>
    <p className="mt-3 text-[14px] text-ink-2">No draft was created, and no other version was selected for you.</p><Button className="mt-4" onClick={() => open('template')}>Review available templates</Button></Panel>;
  const setInfo = (x: Partial<MockExamInfo>) => setPending({ ...pending, info: { ...info, ...x } });
  const setAv = (x: Partial<MockExamInfo['availability']>) => setInfo({ availability: { ...info.availability, ...x } });
  const issues = mockInfoIssues(info), mockIssues = mockSettingIssues(s, mock), bad = Object.keys(issues).length > 0 || mockIssues.length > 0;
  const show = (k: keyof typeof issues) => (tried ? issues[k] : undefined);
  const build = () => {
    // The Academy's own taxonomy: the category that matches the certification's when there is one, otherwise the organization default.
    const industry = org.industry ?? 'it', cat = check.sel!.certification.category.toLowerCase();
    const match = taxChildren(industry, 'category').find((t) => t.status === 'Active' && t.name.toLowerCase() === cat);
    return createStandardExam({ selection, reviewedKey, mock, info, at: stamp(), takenCodes: allExams.map((x) => ecur(x).cfg.basic.code), base: newConfig(mock.format === 'full' ? 'timed' : 'fixed', { industry, category: match?.id ?? org.category ?? '' }) });
  };
  const nav = (prev: StepId, next: ReactNode) => <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4"><Button variant="outline" leftIcon="arrow-left" onClick={() => open(prev)}>Back</Button>{next}</div>;

  if (step === 'standard') return <div>
    <CentralStandard>These values come from {s.templateTitle}, version {s.versionNumber}. Academies can’t change them.</CentralStandard>
    <div className="mt-4"><OfficialBlueprint s={s} /></div>
    {nav('template', <Button rightIcon="arrow-right" onClick={() => open('details')}>Continue to mock details</Button>)}
  </div>;

  if (step === 'details') return <div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-4">
        <Panel title="Mock examination information"><div className="space-y-4">
          <Field label="Mock examination name" htmlFor="sc-name" required error={show('name')}><TextInput id="sc-name" invalid={!!show('name')} value={info.name} onChange={(x) => setInfo({ name: x.target.value })} placeholder={`e.g. ${s.certificationName} – Mock 1`} /></Field>
          <Field label="Internal description" htmlFor="sc-int" optional hint="Only your Academy sees this."><Textarea id="sc-int" rows={2} value={info.internal} onChange={(x) => setInfo({ internal: x.target.value })} /></Field>
          <Field label="Description for candidates" htmlFor="sc-desc" optional hint="Leave empty for a standard description. A note that this is not the official examination is always included."><Textarea id="sc-desc" rows={3} value={info.desc} onChange={(x) => setInfo({ desc: x.target.value })} /></Field>
          <Field label="Candidate instructions" htmlFor="sc-ins" optional hint="Leave empty for the standard instructions."><Textarea id="sc-ins" rows={3} value={info.instructions} onChange={(x) => setInfo({ instructions: x.target.value })} /></Field>
        </div></Panel>
        <Panel title="Availability and access"><div className="space-y-4">
          <RadioGroup name="sc-av" value={info.availability.mode} onChange={(m) => setAv({ mode: m as 'immediate' | 'scheduled' })} options={[{ value: 'immediate', label: 'Available immediately after publishing' }, { value: 'scheduled', label: 'Scheduled availability window' }]} />
          {info.availability.mode === 'scheduled' && <div className="grid gap-4 md:grid-cols-2">
            <DT id="sc-s" label="Start date and time" value={info.availability.start} onChange={(x) => setAv({ start: x })} invalid={!!show('start')} hint={show('start')} />
            <DT id="sc-e" label="End date and time (optional)" value={info.availability.end} onChange={(x) => setAv({ end: x })} invalid={!!issues.end} hint={issues.end} />
            <Field label="Timezone" htmlFor="sc-tz"><Select id="sc-tz" value={info.availability.tz} onChange={(x) => setAv({ tz: x })} options={TZ} /></Field></div>}
          <Field label="Candidate visibility" htmlFor="sc-el"><Select id="sc-el" value={info.eligibility} onChange={(x) => setInfo({ eligibility: x as Eligibility['mode'] })} options={ELIGIBILITY} /></Field>
          <fieldset><legend className="mb-2 text-[13px] font-medium">Access conditions</legend><div className="flex flex-col items-start gap-2">{ACCESS_CONDITIONS.map((x) => <Checkbox key={x} label={x} checked={info.availability.conditions.includes(x)} onChange={(on) => setAv({ conditions: on ? [...info.availability.conditions, x] : info.availability.conditions.filter((y) => y !== x) })} />)}</div></fieldset>
        </div></Panel>
      </div>
      <Panel title="Mock configuration" className="xl:self-start"><p className="mb-3 text-[13px] text-ink-2">A full-length mock follows the official figures. Shorter formats are your own configuration, not an official examination rule.</p><MockSettingsForm s={s} value={mock} onChange={(m) => setPending({ ...pending, mock: m })} idp="sc" /></Panel>
    </div>
    {tried && bad && <div className="mt-4"><Alert tone="error" title="Complete the highlighted information">{[...Object.values(issues), ...mockIssues].join(' ')}</Alert></div>}
    {nav('standard', <Button rightIcon="arrow-right" onClick={() => (bad ? setTried(true) : open('review'))}>Continue to review</Button>)}
  </div>;

  let cfg: ReturnType<typeof build> | null = null, problem = '';
  try { cfg = build(); } catch (err) { problem = err instanceof ExamCreationError ? err.message : 'The examination could not be prepared.'; }
  if (!cfg) return <Panel><Alert tone="error" title="Some information is missing or invalid">{problem}</Alert><Button className="mt-4" onClick={() => open('details')}>Go to mock details</Button></Panel>;
  const ov = cfg.certification!.mockConfigurationOverrides!, src = (x: 'official' | 'academy') => (x === 'official' ? 'official' : 'mock configuration');
  const create = () => {
    let next: ReturnType<typeof build>;
    try { next = build(); } catch (err) { setFailed(err instanceof ExamCreationError ? err.message : String(err)); toast({ tone: 'error', title: 'Draft not created' }); return; }
    setPending(null);
    insert(next, { step: 'blueprint', summary: `Created from ${s.templateTitle}, version ${s.versionNumber}`, message: 'Saved in this browser. Question selection is pending.' });
  };
  return <div className="space-y-5">
    <section aria-labelledby="sc-r1"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="sc-r1" className="text-h3 font-semibold">Your mock examination</h2><Button size="sm" variant="outline" leftIcon="edit" onClick={() => open('details')}>Edit mock details</Button></div>
      <Panel><DL rows={[['Name', cfg.basic.name], ['Examination code', cfg.basic.code], ['Academy', org.name], ['Internal description', info.internal.trim() || '—'],
        ['Description for candidates', cfg.basic.desc], ['Candidate instructions', cfg.basic.instructions],
        ['Availability', cfg.availability.mode === 'immediate' ? 'Immediately after publishing' : `${fmtDT(cfg.availability.start)}${cfg.availability.end ? ` to ${fmtDT(cfg.availability.end)}` : ''} · ${cfg.availability.tz}`],
        ['Candidate visibility', ELIGIBILITY.find((x) => x.value === cfg!.eligibility.mode)!.label], ['Access conditions', cfg.availability.conditions.join(', ') || 'None'],
        ['Mock format', mockFormatLabel(ov.format)], ['Mock questions', `${ov.questionCount.value} (${src(ov.questionCount.source)})`], ['Mock duration', `${fmtMin(ov.durationMinutes.value)} (${src(ov.durationMinutes.source)})`]]} /></Panel></section>
    <section aria-labelledby="sc-r2"><h2 id="sc-r2" className="mb-3 text-h3 font-semibold">Examination standard</h2><CentralStandard>Template “{s.templateTitle}”, version {s.versionNumber}, published. A copy is saved with your examination and never changes.</CentralStandard><div className="mt-4"><OfficialBlueprint s={s} /></div></section>
    {failed && <Alert tone="error" title="Draft not created">{failed}</Alert>}
    <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4"><Button variant="outline" leftIcon="arrow-left" onClick={() => open('details')}>Back</Button>
      <span className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => { setPending(null); go({ page: 'em', view: 'home' }); }}>Discard</Button><GuardBtn reason={can.create ? null : 'Your role doesn’t include “Create exams”.'} leftIcon="check" onClick={create}>Create draft examination</GuardBtn></span></div>
  </div>;
}
