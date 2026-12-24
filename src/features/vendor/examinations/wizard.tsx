/* VCS · M9 · Exam creation wizard: introduction (4), basic information (5), structure (6), rules (7), question pool (8), selection workspace (9),
   randomized pool (10), section distribution (11), eligibility & version snapshot (12). Edits are held in prototype state only. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, RadioGroup, SearchField, Select, TextInput, Textarea, Toggle, Tooltip, cx, focusRing } from '@/components/ui';
import { PageHead, Panel } from '@/features/vendor/organization/kit';
import { TAX, taxChildren, taxName, taxDomainsUnder } from '@/data/domain/vendorIdentity';
import { liveVersion, qtype, QTYPES, type Difficulty, type QType, type Question } from '@/data/domain/vendorQuestions';
import { DiffTag, QBadge, QuestionView, TypeTag } from '@/features/vendor/questions/kit';
import { EXAM_TYPES, ecur, examType, sec, type Config, type Exam, type ExamType, type Item, type Section } from '@/data/domain/vendorExaminations';
import { EditorFrame, PROTO_E, STEPS, TAX_SUBJ, eligible, fmtMin, poolByDiff, poolCandidates, subjectHit, totals, useEm, verOf, versionOk, vtext } from '@/features/vendor/examinations/kit';
import { useCreateExam } from '@/features/vendor/examinations/home';
import { CreationPathChoice, type CreationPath } from '@/features/vendor/examinations/standard';
import { RandomSelect } from '@/features/vendor/examinations/randomSelect';
import { FormatNote, PoolVersions, QuestionFilters } from '@/features/vendor/examinations/questionIntegration';
import { attachMapped, attachProblems, attachQuestion, attachTarget, domainLabel, filterQuestions, isEligibleFor, questionProblems, reassignItem, type QuestionFilter, domainPoolCandidates, domainRows, emptyPool, formatAllowed, includedDomains, isBlueprintExam, itemDomain, methodOf, templateLocks, planOf, questionDomain, setMethod, setPool } from '@/services/examCreation';

const DIFFS: Difficulty[] = ['Easy', 'Medium', 'Hard'];
const LANGS = ['English', 'French', 'Spanish', 'German', 'Arabic', 'Hindi', 'Japanese'].map((l) => ({ value: l, label: l }));
export const useSet = (e: Exam) => { const { update } = useEm(); return (f: (c: Config) => Config) => update(e.id, f); };
const num = (v: string) => Math.max(0, Number(v.replace(/[^\d.]/g, '')) || 0);
export function NumIn({ id, value, onChange, suffix, invalid, w = 'w-28', step, label, disabled }: { disabled?: boolean; id?: string; label?: string; value: number; onChange: (n: number) => void; suffix?: string; invalid?: boolean; w?: string; step?: number }) {
  return <div className={cx('relative', w)}><TextInput id={id} disabled={disabled} aria-label={label} inputMode="decimal" type="number" step={step} min={0} invalid={invalid} value={String(value)} onChange={(e) => onChange(num(e.target.value))} className={suffix ? 'pe-12' : ''} />{suffix && <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[13px] text-ink-3">{suffix}</span>}</div>;
}
/** Standard Certification: which settings come from the central template, and where the Academy changes its mock settings. */
export function TemplateNote({ e, children }: { e: Exam; children: ReactNode }) {
  const { go } = useEm();
  return <div className="mb-4"><Alert tone="info" title="Central examination standard — managed by Platform Admin" action={<Button size="sm" variant="outline" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'blueprint' } })}>Mock settings</Button>}>{children}</Alert></div>;
}
export const Opt = ({ title, desc, children }: { title: string; desc: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2 border-b border-line py-3.5 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"><div className="min-w-0"><p className="text-[14px] font-medium">{title}</p><p className="text-[13px] text-ink-3">{desc}</p></div><div className="shrink-0">{children}</div></div>
);

/* ======================= 4 · Introduction ======================= */
export function WizardIntro() {
  const { can, go, route } = useEm();
  const create = useCreateExam();
  const [type, setType] = useState<ExamType>('section');
  const [name, setName] = useState('');
  const [path, setPath] = useState<CreationPath>(route.filter?.path === 'standard' ? 'standard' : 'custom');
  if (!can.create) return null;
  return (
    <div>
      <PageHead back={{ label: 'Examinations', onClick: () => go({ page: 'em', view: 'home' }) }} title="Create examination" description="Build a mock certification examination from approved questions. The wizard saves a draft as you go, and nothing is published until it has been validated, reviewed and approved." />
      <section aria-labelledby="wi-path" className="mb-5"><h2 id="wi-path" className="mb-2 text-h3 font-semibold">How do you want to create it?</h2><CreationPathChoice value={path} onChange={setPath} /></section>
      {path === 'standard' ? (
        <Panel title="Standard Certification">
          <p className="text-[14px] text-ink-2">Choose a certification authority, a certification and its published template. The official structure is filled in for you; you add the mock details. The draft then opens in the examination editor, where you choose your own questions.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Button rightIcon="arrow-right" onClick={() => go({ page: 'em', view: 'standard' })}>Select a certification authority</Button></div>
        </Panel>
      ) : (
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="How it works">
          <ol className="grid gap-3 sm:grid-cols-2">{STEPS.map((s, i) => <li key={s.id} className="flex gap-3 rounded-control border border-line p-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-dark">{i + 1}</span>
            <div><p className="text-[14px] font-medium">{s.label}</p><p className="text-[12px] text-ink-3">{['Name, code, taxonomy, type and instructions.', 'Sections, timing and candidate rules.', 'Pick approved questions or configure a randomized pool, with pinned versions.', 'Choose one of eight evaluation methods and marking rules.', 'Schedule, attempts, access and eligibility.', 'Preview as a candidate and clear blocking issues.', 'Submit for review; approved exams can be published.'][i]}</p></div></li>)}</ol>
          <Alert tone="info" title="Question versions are pinned">Each examination version records the exact question versions it uses. Later edits to a question never change an exam that’s already published.</Alert>
        </Panel>
        <Panel title="Start a draft">
          <Field label="Examination name" htmlFor="wi-name" optional hint="You can change it in the next step."><TextInput id="wi-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cloud Security Associate – Mock 3" /></Field>
          <p className="mb-2 mt-4 text-[14px] font-medium">Examination type</p>
          <div className="space-y-2">{EXAM_TYPES.map((t) => <label key={t.id} className={cx('flex cursor-pointer gap-3 rounded-control border p-3', type === t.id ? 'border-brand bg-brand-50/50' : 'border-line hover:border-line-strong')}>
            <input type="radio" name="wi-type" className="mt-1 accent-[var(--brand)]" checked={type === t.id} onChange={() => setType(t.id)} />
            <span><span className="flex items-center gap-1.5 text-[14px] font-medium"><Icon name={t.icon as IconName} size={15} />{t.label}</span><span className="block text-[12px] text-ink-3">{t.desc}</span></span></label>)}</div>
          <Button className="mt-4 w-full" rightIcon="arrow-right" onClick={() => create(type, name)}>Start with basic information</Button>
          <Button className="mt-2 w-full" variant="ghost" onClick={() => go({ page: 'em', view: 'templates' })}>Use a template instead</Button>
        </Panel>
      </div>
      )}
    </div>
  );
}

/* ======================= 5 · Basic information ======================= */
export function BasicStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const { allExams } = useEm();
  const c = ecur(e).cfg; const b = c.basic;
  const [touched, setTouched] = useState(false);
  const [tag, setTag] = useState('');
  const B = (k: keyof typeof b, v: unknown) => set((x) => ({ ...x, basic: { ...x.basic, [k]: v } }));
  const dupCode = b.code && allExams.some((x) => x.id !== e.id && ecur(x).cfg.basic.code.toLowerCase() === b.code.toLowerCase());
  const err = { name: !b.name.trim() ? 'Enter an examination name.' : '', code: !b.code.trim() ? 'Enter an exam code.' : dupCode ? 'Another examination already uses this code.' : !/^[A-Z0-9-]+$/.test(b.code) ? 'Use capital letters, numbers and hyphens.' : '', short: !b.short.trim() ? 'Enter a short description.' : b.short.length > 160 ? 'Keep it under 160 characters.' : '', industry: !b.industry ? 'Choose an industry.' : '', category: !b.category ? 'Choose a category.' : '' };
  const E = (k: keyof typeof err) => (touched || (b as Record<string, unknown>)[k] ? err[k] : '') || undefined;
  const inds = taxChildren(null, 'industry').filter((t) => t.status === 'Active'), cats = taxChildren(b.industry || null, 'category').filter((t) => t.status === 'Active'), subs = taxChildren(b.category || null, 'subcategory');
  const doms = taxDomainsUnder([b.category, b.subcategory].filter(Boolean));
  return (
    <EditorFrame exam={e} sub="basic" title="Basic examination information" description="What candidates see in the catalogue and on the exam introduction.">
      <Panel>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Examination name" htmlFor="eb-name" required error={E('name')} className="md:col-span-2"><TextInput id="eb-name" invalid={!!E('name')} value={b.name} onChange={(x) => B('name', x.target.value)} onBlur={() => setTouched(true)} /></Field>
          <Field label="Exam code" htmlFor="eb-code" required error={E('code')} hint="Unique within your organization, e.g. CSA-MOCK-03."><TextInput id="eb-code" invalid={!!E('code')} value={b.code} onChange={(x) => B('code', x.target.value.toUpperCase())} /></Field>
          <Field label="Exam language" htmlFor="eb-lang" required><Select id="eb-lang" value={b.lang} onChange={(v) => B('lang', v)} options={LANGS} /></Field>
          <Field label="Short description" htmlFor="eb-short" required error={E('short')} hint={`${b.short.length}/160 · shown on cards and search results`} className="md:col-span-2"><TextInput id="eb-short" invalid={!!E('short')} value={b.short} onChange={(x) => B('short', x.target.value)} /></Field>
          <Field label="Detailed description" htmlFor="eb-desc" optional className="md:col-span-2"><Textarea id="eb-desc" rows={4} value={b.desc} onChange={(x) => B('desc', x.target.value)} placeholder="Who the exam is for, what it covers and how it relates to the official certification." /></Field>
        </div>
      </Panel>
      <Panel title="Classification" className="mt-4">
        <p className="mb-3 text-[13px] text-ink-3">Taxonomy values come from the VCS platform hierarchy managed by Platform Admin. Inactive items can’t be chosen.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Industry" htmlFor="eb-ind" required error={E('industry')}><Select id="eb-ind" invalid={!!E('industry')} value={b.industry} onChange={(v) => set((x) => ({ ...x, basic: { ...x.basic, industry: v, category: '', subcategory: '', domain: '' } }))} options={inds.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Category" htmlFor="eb-cat" required error={E('category')}><Select id="eb-cat" invalid={!!E('category')} disabled={!b.industry} value={b.category} onChange={(v) => set((x) => ({ ...x, basic: { ...x.basic, category: v, subcategory: '', domain: '' } }))} options={cats.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Subcategory" htmlFor="eb-sub" optional><Select id="eb-sub" disabled={!subs.length} value={b.subcategory} onChange={(v) => set((x) => ({ ...x, basic: { ...x.basic, subcategory: v, domain: '' } }))} options={subs.map((t) => ({ value: t.id, label: t.name }))} placeholder={subs.length ? 'Select…' : 'None for this category'} /></Field>
          <Field label="Certification domain" htmlFor="eb-dom" optional><Select id="eb-dom" disabled={!doms.length} value={b.domain} onChange={(v) => B('domain', v)} options={doms.map((t) => ({ value: t.id, label: t.name }))} placeholder={doms.length ? 'Select…' : 'No domains defined'} /></Field>
          <Field label="Difficulty level" htmlFor="eb-diff" required><Select id="eb-diff" value={b.difficulty} onChange={(v) => B('difficulty', v)} options={['Easy', 'Medium', 'Hard', 'Mixed'].map((d) => ({ value: d, label: d }))} /></Field>
          <Field label="Tags" htmlFor="eb-tag" optional hint="Press Enter to add.">
            <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-line bg-surface p-1.5">{b.tags.map((t) => <span key={t} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[12px]">#{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => B('tags', b.tags.filter((x) => x !== t))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-line hover:text-ink cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></span>)}
              <input id="eb-tag" value={tag} onChange={(x) => setTag(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && tag.trim()) { x.preventDefault(); B('tags', [...new Set([...b.tags, tag.trim().toLowerCase().replace(/\s+/g, '-')])]); setTag(''); } }} className="min-w-[80px] flex-1 bg-transparent px-1 text-[14px] outline-none" placeholder="Add tag" /></div></Field>
        </div>
        {b.industry && <p className="mt-3 text-[13px] text-ink-2">Path: {taxName(b.industry)}{b.category && ` › ${taxName(b.category)}`}{b.subcategory && ` › ${taxName(b.subcategory)}`}{b.domain && ` › ${taxName(b.domain)}`}</p>}
      </Panel>
      <Panel title="Exam type" className="mt-4">
        {templateLocks(c).structure && <TemplateNote e={e}>The type follows the mock format you chose for this template.</TemplateNote>}
        <fieldset disabled={templateLocks(c).structure} className="min-w-0 disabled:opacity-60"><div role="radiogroup" aria-label="Exam type" className="grid gap-2 md:grid-cols-2">{EXAM_TYPES.map((t) => <button type="button" role="radio" aria-checked={b.type === t.id} key={t.id} onClick={() => set((x) => ({ ...x, basic: { ...x.basic, type: t.id }, multi: t.id === 'section' ? true : x.multi, sections: t.id === 'section' && x.sections.length < 2 ? [...x.sections, sec(x.sections.length + 1, `Section ${x.sections.length + 1}`)] : x.sections }))}
          className={cx('flex gap-3 rounded-control border p-3 text-start cursor-pointer', focusRing, b.type === t.id ? 'border-brand bg-brand-50/50 ring-1 ring-brand' : 'border-line hover:border-line-strong')}>
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control', b.type === t.id ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={t.icon as IconName} size={17} /></span>
          <span><span className="block text-[14px] font-medium">{t.label}</span><span className="block text-[12px] text-ink-2">{t.desc}</span><span className="mt-1 block text-[12px] text-ink-3">Example: {t.example}</span></span></button>)}</div></fieldset>
        {b.type === 'random' && c.items.length > 0 && <div className="mt-3"><Alert tone="info" title="Randomized exams draw from a pool">The {c.items.length} questions you selected stay in the draft but aren’t used while the type is Randomized.</Alert></div>}
      </Panel>
      <Panel title="Exam instructions" className="mt-4">
        <Field label="Candidate instructions" htmlFor="eb-ins" required hint="Shown before the exam starts."><Textarea id="eb-ins" rows={4} invalid={touched && !b.instructions.trim()} value={b.instructions} onChange={(x) => B('instructions', x.target.value)} /></Field>
      </Panel>
    </EditorFrame>
  );
}

/* ======================= 6 · Structure ======================= */
export function StructureStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const t = totals(c); const locked = templateLocks(c).structure;
  const [edit, setEdit] = useState<Section | null>(null);
  const [remove, setRemove] = useState<Section | null>(null);
  /** Section minutes define the exam duration: when any section has a duration, the exam duration follows their sum. */
  const fit = <X extends { sections: Section[]; rules: typeof c.rules }>(x: X): X => { const d = x.sections.reduce((a, s) => a + (s.duration ?? 0), 0); return d > 0 && d !== x.rules.duration ? { ...x, rules: { ...x.rules, duration: d } } : x; };
  const S = (id: string, p: Partial<Section>) => set((x) => fit({ ...x, sections: x.sections.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const move = (i: number, d: -1 | 1) => set((x) => { const s = [...x.sections]; const [m] = s.splice(i, 1); s.splice(i + d, 0, m); return { ...x, sections: s }; });
  const add = () => set((x) => { const n = Math.max(0, ...x.sections.map((s) => Number(s.id.slice(1)) || 0)) + 1; return { ...x, multi: true, sections: [...x.sections, sec(n, `Section ${x.sections.length + 1}`)] }; });
  const secDur = c.sections.reduce((a, s) => a + (s.duration ?? 0), 0);
  const plannedQ = c.sections.reduce((a, s) => a + s.count, 0);
  return (
    <EditorFrame exam={e} sub="structure" title="Examination structure" description="Organize questions into one or more sections. Question counts and marks are filled in from your selection; here you set the plan.">
      {locked && <TemplateNote e={e}>Sections, planned questions and timing come from the template and your mock settings. You can still edit section names, instructions, marks and navigation.</TemplateNote>}
      <Panel>
        <RadioGroup name="es-multi" inline disabled={locked} value={c.multi ? 'multi' : 'single'} onChange={(v) => set((x) => (v === 'single' ? { ...x, multi: false, sections: [x.sections[0] ?? sec(1, 'All questions')], items: x.items.map((i) => ({ ...i, sectionId: (x.sections[0] ?? { id: 's1' }).id })) } : { ...x, multi: true, sections: x.sections.length > 1 ? x.sections : [...x.sections, sec(2, 'Section 2')] }))}
          options={[{ value: 'single', label: 'Single-section examination' }, { value: 'multi', label: 'Multiple-section examination' }]} />
        {!c.multi && c.sections.length === 1 && <p className="mt-2 text-[13px] text-ink-3">All questions appear in one section. Switch to multiple sections to split timing, instructions or navigation.</p>}
      </Panel>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          {c.sections.map((s, i) => { const n = c.items.filter((x) => x.sectionId === s.id).length; return (
            <section key={s.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Section {i + 1}</p><h3 className="text-h3 font-semibold">{s.name || <span className="text-error">Unnamed section</span>}</h3>{s.desc && <p className="text-[13px] text-ink-2">{s.desc}</p>}</div>
                <div className="flex gap-1">
                  <Tooltip label="Move up"><button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${s.name} up`} className={cx('rounded p-1.5 text-ink-3 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-up" size={15} /></button></Tooltip>
                  <Tooltip label="Move down"><button type="button" disabled={i === c.sections.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${s.name} down`} className={cx('rounded p-1.5 text-ink-3 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-down" size={15} /></button></Tooltip>
                  <Button size="sm" variant="ghost" leftIcon="edit" onClick={() => setEdit(s)}>Edit</Button>
                  {c.sections.length > 1 && !locked && <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setRemove(s)}>Remove</Button>}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
                <Field label="Planned questions" htmlFor={`sq-${s.id}`}><NumIn disabled={locked} id={`sq-${s.id}`} value={s.count} onChange={(v) => S(s.id, { count: v })} w="w-full" /></Field>
                <Field label="Total marks" htmlFor={`sm-${s.id}`}><NumIn id={`sm-${s.id}`} value={s.marks} onChange={(v) => S(s.id, { marks: v })} w="w-full" /></Field>
                <Field label="Duration" htmlFor={`sd-${s.id}`} optional><NumIn disabled={locked} id={`sd-${s.id}`} value={s.duration ?? 0} onChange={(v) => S(s.id, { duration: v || null })} suffix="min" w="w-full" /></Field>
                <Field label="Required" htmlFor={`sr-${s.id}`}><Select id={`sr-${s.id}`} value={s.mandatory ? 'm' : 'o'} onChange={(v) => S(s.id, { mandatory: v === 'm' })} options={[{ value: 'm', label: 'Mandatory' }, { value: 'o', label: 'Optional' }]} /></Field>
                <Field label="Navigation" htmlFor={`sn-${s.id}`}><Select id={`sn-${s.id}`} value={s.nav} onChange={(v) => S(s.id, { nav: v as Section['nav'] })} options={[{ value: 'free', label: 'Free' }, { value: 'linear', label: 'Forward only' }]} /></Field>
              </div>
              {c.basic.type !== 'random' && <p className={cx('mt-2 text-[12px]', s.count && n !== s.count ? 'text-warning-700' : 'text-ink-3')}>{n} question{n === 1 ? '' : 's'} selected{s.count ? ` of ${s.count} planned` : ''}.</p>}
            </section>); })}
          {c.multi && !locked && <Button variant="outline" leftIcon="plus" onClick={add}>Add section</Button>}
        </div>
        <Panel title="Live summary" className="xl:sticky xl:top-4 xl:self-start">
          <dl className="space-y-2 text-[14px]">{([['Sections', c.sections.length], ['Questions', `${t.questions}${plannedQ ? ` (planned ${plannedQ})` : ''}`], ['Total marks', t.marks], ['Exam duration', secDur ? fmtMin(secDur) : c.rules.duration ? fmtMin(c.rules.duration) : 'Not set']] as [string, ReactNode][]).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-ink-3">{k}</dt><dd className="font-medium tabular">{v}</dd></div>)}</dl>
          <ul className="mt-3 space-y-1">{c.sections.map((s, i) => <li key={s.id} className="flex items-center gap-2 text-[13px]"><span className="h-2 w-2 rounded-full bg-brand" style={{ opacity: 1 - i * 0.2 }} />{s.name}</li>)}</ul>
        </Panel>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit section" icon="edit" footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button disabled={!edit?.name.trim()} onClick={() => { if (edit) S(edit.id, edit); setEdit(null); }}>Save section</Button></>}>
        {edit && <div className="space-y-3"><Field label="Section name" htmlFor="se-n" required error={!edit.name.trim() ? 'Enter a section name.' : undefined}><TextInput id="se-n" value={edit.name} onChange={(x) => setEdit({ ...edit, name: x.target.value })} /></Field><Field label="Description" htmlFor="se-d" optional><TextInput id="se-d" value={edit.desc} onChange={(x) => setEdit({ ...edit, desc: x.target.value })} /></Field><Field label="Section instructions" htmlFor="se-i" optional><Textarea id="se-i" rows={3} value={edit.instructions} onChange={(x) => setEdit({ ...edit, instructions: x.target.value })} /></Field></div>}
      </Modal>
      <Modal open={!!remove} onClose={() => setRemove(null)} title={`Remove ${remove?.name}?`} icon="trash" tone="error" description={`${c.items.filter((x) => x.sectionId === remove?.id).length} selected questions will move to ${c.sections.find((s) => s.id !== remove?.id)?.name}.`}
        footer={<><Button variant="outline" onClick={() => setRemove(null)}>Cancel</Button><Button variant="destructive" onClick={() => { const to = c.sections.find((s) => s.id !== remove!.id)!.id; set((x) => { const sections = x.sections.filter((s) => s.id !== remove!.id); return fit({ ...x, sections, multi: sections.length > 1, items: x.items.map((i) => (i.sectionId === remove!.id ? { ...i, sectionId: to } : i)) }); }); setRemove(null); }}>Remove section</Button></>} />
    </EditorFrame>
  );
}

/* ======================= 7 · Rules & instructions ======================= */
export function RulesStep({ e }: { e: Exam }) {
  const set = useSet(e);
  const c = ecur(e).cfg; const r = c.rules; const officialTime = templateLocks(c).duration;
  const R = (k: keyof typeof r, v: unknown) => set((x) => ({ ...x, rules: { ...x.rules, [k]: v } }));
  return (
    <EditorFrame exam={e} sub="rules" title="Exam rules and candidate instructions" description="These settings describe how the examination should behave for candidates. Settings the examination environment doesn’t apply are listed as warnings.">
      <Panel title="Timing">
        <Opt title="Total exam duration" desc={officialTime ? 'Official duration from the central examination standard. A full-length mock always uses it.' : 'Time allowed for the whole examination, including all sections.'}><NumIn disabled={officialTime} label="Total exam duration in minutes" value={r.duration} onChange={(v) => R('duration', v)} suffix="min" invalid={r.timer && !r.duration} /></Opt>
        <Opt title="Display timer" desc="Show the remaining time to candidates at all times."><Toggle checked={r.timer} onChange={(v) => R('timer', v)} ariaLabel={`Display timer`} /></Opt>
        <Opt title="Auto-submit on timeout" desc="When time runs out, answers so far are submitted automatically. Without it, candidates see a prompt to submit."><Toggle checked={r.autoSubmit} disabled={!r.timer} onChange={(v) => R('autoSubmit', v)} ariaLabel={`Auto-submit on timeout`} /></Opt>
      </Panel>
      <Panel title="Navigation" className="mt-4">
        <Opt title="Question navigation" desc="Free lets candidates jump to any question. Forward only locks each answer once they move on. Within section keeps candidates inside the current section.">
          <Select value={r.navigation} onChange={(v) => R('navigation', v)} options={[{ value: 'free', label: 'Free navigation' }, { value: 'linear', label: 'Forward only' }, { value: 'section', label: 'Free within a section' }]} /></Opt>
        <Opt title="Previous / next buttons" desc="Show buttons to move between questions in order."><Toggle checked={r.prevNext} onChange={(v) => R('prevNext', v)} ariaLabel={`Previous and next`} /></Opt>
        <Opt title="Allow marking questions for review" desc="Candidates can flag questions to revisit before submitting."><Toggle checked={r.markReview} onChange={(v) => R('markReview', v)} ariaLabel={`Mark for review`} /></Opt>
        <Opt title="Allow changing previous answers" desc={r.navigation === 'linear' ? 'Not available with forward-only navigation.' : 'Candidates can change an answer until they submit.'}><Toggle checked={r.changeAnswers && r.navigation !== 'linear'} disabled={r.navigation === 'linear'} onChange={(v) => R('changeAnswers', v)} ariaLabel={`Change answers`} /></Opt>
      </Panel>
      <Panel title="Presentation" className="mt-4">
        <Opt title="Randomize question order" desc="Each candidate sees questions in a different order (within each section)."><Toggle checked={r.randQ} onChange={(v) => R('randQ', v)} ariaLabel={`Randomize questions`} /></Opt>
        <Opt title="Randomize answer options" desc="Shuffle options for multiple-choice questions. Options marked “keep order” in the question bank stay fixed."><Toggle checked={r.randOpts} onChange={(v) => R('randOpts', v)} ariaLabel={`Randomize options`} /></Opt>
        <Opt title="Show section instructions" desc="Display each section’s instructions when candidates enter it."><Toggle checked={r.sectionInstr} onChange={(v) => R('sectionInstr', v)} ariaLabel={`Section instructions`} /></Opt>
        <Opt title="Show question marks" desc="Display how many marks each question is worth."><Toggle checked={r.showMarks} onChange={(v) => R('showMarks', v)} ariaLabel={`Show marks`} /></Opt>
      </Panel>
      <Panel title="Candidate instructions" className="mt-4">
        <Textarea aria-label="Candidate instructions" rows={5} value={c.basic.instructions} invalid={!c.basic.instructions.trim()} onChange={(x) => set((y) => ({ ...y, basic: { ...y.basic, instructions: x.target.value } }))} />
        {!c.basic.instructions.trim() && <p className="mt-1 text-[13px] text-error">Add candidate instructions before submitting.</p>}
        <div className="mt-3 rounded-control bg-surface-2 p-3 text-[13px] text-ink-2"><p className="font-medium text-ink">Generated summary candidates also see</p><ul className="mt-1 list-disc ps-5">
          <li>{totals(c).questions} questions · {totals(c).marks} marks · {r.duration ? fmtMin(r.duration) : 'untimed'}{r.timer ? '' : ' (no timer shown)'}</li>
          <li>{r.navigation === 'linear' ? 'You can’t return to a question once you move on.' : r.navigation === 'section' ? 'You can move freely within each section.' : 'You can move freely between questions.'}{r.markReview ? ' You can flag questions for review.' : ''}</li>
          {r.autoSubmit && r.timer && <li>Your answers are submitted automatically when time runs out.</li>}</ul></div>
      </Panel>
    </EditorFrame>
  );
}

/* ======================= 8 · Question pool ======================= */
const orgQs = (qs: Question[], orgId: string) => qs.filter((q) => q.orgId === orgId);
export function PoolStep({ e }: { e: Exam }) {
  const { questions, banks, go } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg; const p = c.pool;
  const mine = orgQs(questions, e.orgId);
  const myBanks = banks.filter((b) => b.orgId === e.orgId);
  const scope = mine.filter((q) => (!p.banks.length || p.banks.includes(q.bankId)) && (!p.types.length || p.types.includes(q.type)) && (!p.subjects.length || p.subjects.some((s) => subjectHit(q, s))) && (!p.tags.length || (liveVersion(q) ?? q.versions[q.versions.length - 1]).meta.tags.some((t) => p.tags.includes(t))));
  const avail = scope.filter(eligible);
  const needReview = scope.filter((q) => !liveVersion(q) && ['Draft', 'In Review', 'Changes Requested'].includes(q.status));
  const inel = scope.filter((q) => q.status === 'Archived' || q.status === 'Rejected');
  const selected = c.items.filter((i) => scope.some((q) => q.id === i.qid)).length;
  const P = (k: keyof typeof p, v: unknown) => set((x) => ({ ...x, pool: { ...x.pool, [k]: v } }));
  const toggle = (k: 'banks' | 'types' | 'subjects' | 'tags', v: string) => P(k, (p[k] as string[]).includes(v) ? (p[k] as string[]).filter((x) => x !== v) : [...(p[k] as string[]), v]);
  const subjects = [...new Set(mine.map((q) => (liveVersion(q) ?? q.versions[0]).meta.subject))].sort();
  const tags = [...new Set([...mine.flatMap((q) => (liveVersion(q) ?? q.versions[0]).meta.tags), ...p.tags])].sort();
  /* Subject picker: industry → category → subcategory → certification domain, from the platform taxonomy. */
  const [ti, setTi] = useState(''); const [tc, setTc] = useState(''); const [ts, setTs] = useState(''); const [td, setTd] = useState('');
  const [newTag, setNewTag] = useState('');
  const act = (xs: typeof TAX) => xs.filter((t) => t.status === 'Active').map((t) => ({ value: t.id, label: t.name }));
  const tInd = act(taxChildren(null, 'industry')); const tCat = ti ? act(taxChildren(ti, 'category')) : []; const tSub = tc ? act(taxChildren(tc, 'subcategory')) : [];
  const tDom = tc ? act(taxDomainsUnder(ts ? [ts] : [tc, ...tSub.map((o) => o.value)])) : [];
  const pick = td || ts || tc || ti;
  const taxPath = (id: string) => { const out: string[] = []; let n = TAX.find((t) => t.id === id); while (n) { out.unshift(n.name); n = n.parentId ? TAX.find((t) => t.id === n!.parentId) : undefined; } return out.join(' › ') || id; };
  const addSubject = () => { if (!pick) return; const v = `${TAX_SUBJ}${pick}`; if (!p.subjects.includes(v)) P('subjects', [...p.subjects, v]); setTi(''); setTc(''); setTs(''); setTd(''); };
  const addTag = () => { const t = newTag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-'); if (!t) return; if (!p.tags.includes(t)) P('tags', [...p.tags, t]); setNewTag(''); };
  const subjOpts = [...p.subjects.filter((s) => s.startsWith(TAX_SUBJ)).map((s) => ({ value: s, label: taxPath(s.slice(TAX_SUBJ.length)) })), ...[...new Set([...subjects, ...p.subjects.filter((s) => !s.startsWith(TAX_SUBJ))])].sort().map((s) => ({ value: s, label: s }))];
  const Chips = ({ label, k, opts }: { label: string; k: 'banks' | 'types' | 'subjects' | 'tags'; opts: { value: string; label: string }[] }) => <div className="mb-4"><p className="mb-1.5 text-[13px] font-medium">{label} <span className="font-normal text-ink-3">{(p[k] as string[]).length ? `${(p[k] as string[]).length} chosen` : 'Any'}</span></p><div className="flex flex-wrap gap-1.5">{opts.map((o) => { const on = (p[k] as string[]).includes(o.value); return <button type="button" key={o.value} aria-pressed={on} onClick={() => toggle(k, o.value)} className={cx('rounded-full border px-2.5 py-1 text-[12px] cursor-pointer', focusRing, on ? 'border-brand-dark bg-brand-dark text-white' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}>{o.label}</button>; })}</div></div>;
  const next = c.basic.type === 'random' ? 'random' : 'select';
  return (
    <EditorFrame exam={e} sub="pool" title="Question pool selection" description="Narrow down where questions can come from. Only approved question versions can be used in a published examination.">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel>
          <Chips label="Question banks" k="banks" opts={myBanks.map((b) => ({ value: b.id, label: `${b.name}${b.status === 'Archived' ? ' (archived)' : ''}` }))} />
          <Chips label="Question types" k="types" opts={QTYPES.map((t) => ({ value: t.id, label: t.label }))} />
          <div className="mb-2 rounded-control border border-line bg-surface-2/40 p-3">
            <p className="mb-2 text-[13px] font-medium">Add a subject from the taxonomy <span className="font-normal text-ink-3">industry, category, subcategory or certification domain</span></p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Select id="pl-ind" value={ti || null} placeholder="Industry" options={tInd} onChange={(v) => { setTi(v); setTc(''); setTs(''); setTd(''); }} />
              <Select id="pl-cat" value={tc || null} placeholder="Category" disabled={!ti} options={tCat} onChange={(v) => { setTc(v); setTs(''); setTd(''); }} />
              <Select id="pl-sub" value={ts || null} placeholder={tc && !tSub.length ? 'No subcategories' : 'Subcategory (optional)'} disabled={!tSub.length} options={tSub} onChange={(v) => { setTs(v); setTd(''); }} />
              <Select id="pl-dom" value={td || null} placeholder={tc && !tDom.length ? 'No certification domains' : 'Certification domain (optional)'} disabled={!tDom.length} options={tDom} onChange={setTd} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" leftIcon="plus" disabled={!pick} onClick={addSubject}>Add subject</Button>{pick && <span className="text-[12px] text-ink-3">{taxPath(pick)}</span>}</div>
          </div>
          <Chips label="Subjects" k="subjects" opts={subjOpts} />
          <Chips label="Tags" k="tags" opts={tags.map((s) => ({ value: s, label: `#${s}` }))} />
          <div className="-mt-2 mb-4 flex max-w-md items-center gap-2"><TextInput aria-label="New tag" placeholder="Add a tag, e.g. agile" value={newTag} onChange={(x) => setNewTag(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); addTag(); } }} /><Button size="sm" variant="outline" leftIcon="plus" disabled={!newTag.trim()} onClick={addTag}>Add tag</Button></div>
          <p className="text-[12px] text-ink-3">Certification domain: {c.basic.domain ? taxName(c.basic.domain) : 'not set'} · difficulty is set per question or in the randomized distribution.</p>
        </Panel>
        <Panel title="Pool summary" className="xl:sticky xl:top-4 xl:self-start">
          {([['check-circle', 'Available (approved)', avail.length, 'text-success'], ['list', 'Selected for this exam', c.basic.type === 'random' ? p.draw : selected, 'text-brand-dark'], ['clock', 'Awaiting review', needReview.length, 'text-warning-700'], ['x-circle', 'Ineligible (archived or rejected)', inel.length, 'text-error']] as [IconName, string, number, string][]).map(([i, l, n, cls]) => <div key={l} className="flex items-center gap-2 border-b border-line py-2 last:border-0"><Icon name={i} size={16} className={cls} /><span className="text-[14px]">{l}</span><span className="ms-auto text-[18px] font-semibold tabular">{n}</span></div>)}
          <p className="mt-3 text-[12px] text-ink-3">Questions awaiting review become selectable once approved in Question Management.</p>
          <Button className="mt-3 w-full" onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: next } })}>{c.basic.type === 'random' ? 'Configure randomized pool' : 'Open selection workspace'}</Button>
        </Panel>
      </div>
      <Panel title="Not selectable yet" className="mt-4" pad={false}>
        {needReview.length + inel.length ? <ul>{[...needReview, ...inel].slice(0, 8).map((q) => <li key={q.id} className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-2.5 first:border-0"><span className="font-mono text-[12px] text-ink-3">{q.id}</span><span className="min-w-0 flex-1 truncate text-[13px]">{vtext(q, q.versions[q.versions.length - 1].v, 80)}</span><QBadge s={q.status} /><span className="text-[12px] text-ink-3">{q.status === 'Archived' || q.status === 'Rejected' ? 'Ineligible' : 'Needs an approved version'}</span></li>)}</ul> : <p className="p-5 text-[13px] text-ink-3">Every question in this scope has an approved version.</p>}
      </Panel>
    </EditorFrame>
  );
}

/* ======================= 9 · Selection workspace ======================= */
export function SelectStep({ e }: { e: Exam }) {
  const { questions, banks, route, toast } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg;
  /* Standard Certification (Blueprint M3): questions are attached to a blueprint domain chosen here. */
  const std = isBlueprintExam(c);
  const manualDoms = std ? includedDomains(c).filter((d) => methodOf(c, d.id) === 'manual') : [];
  const [dom, setDom] = useState(route.filter?.domain && manualDoms.some((d) => d.id === route.filter!.domain) ? route.filter.domain
    // Open on a domain that has questions ready to attach, so that a chosen bank doesn't look empty.
    : (std && manualDoms.find((d) => filterQuestions(c, questions, e.orgId, { banks: c.pool.banks }).some((x) => questionDomain(c, x).domainId === d.id && !attachProblems(c, x, d.id, e.orgId).length)) || manualDoms[0])?.id ?? '');
  const [onlyDom, setOnlyDom] = useState(() => Object.values(planOf(c).mapping).some((r) => r.length));
  const [f, setF] = useState<QuestionFilter>({});
  const domName = (id: string | null | undefined) => { const d = includedDomains(c).find((x) => x.id === id); return d ? domainLabel(d) : '—'; };
  const [q, setQ] = useState(''); const [bank, setBank] = useState(c.pool.banks[0] ?? ''); const [type, setType] = useState(''); const [diff, setDiff] = useState(''); const [subj, setSubj] = useState(''); const [tag, setTag] = useState('');
  const [preview, setPreview] = useState<{ q: Question; v: number } | null>(null);
  const [target, setTarget] = useState(c.sections[0]?.id ?? 's1');
  const mine = orgQs(questions, e.orgId);
  const lv = (x: Question) => liveVersion(x) ?? x.versions[x.versions.length - 1];
  const inDom = (x: Question) => !onlyDom || !dom || questionDomain(c, x).domainId === dom;
  const stdList = std ? filterQuestions(c, questions, e.orgId, { ...f, banks: c.pool.banks }) : [];
  const list = std ? stdList.filter(inDom) : mine.filter((x) => x.status !== 'Archived' && (!bank || x.bankId === bank) && (!type || x.type === type) && (!diff || lv(x).meta.difficulty === diff) && (!subj || lv(x).meta.subject === subj) && (!tag || lv(x).meta.tags.includes(tag)) && (!q || `${x.id} ${vtext(x, lv(x).v, 400)}`.toLowerCase().includes(q.toLowerCase())));
  const ready = std ? attachMapped(c, list, e.orgId).items.length - c.items.length : 0;
  const addReady = () => { set((y) => attachMapped(y, list, e.orgId)); toast({ tone: 'success', title: `${ready} question${ready === 1 ? '' : 's'} attached`, body: 'Each one was added to the template domain it is mapped to.' }); };
  const inExam = (id: string) => c.items.some((i) => i.qid === id);
  const add = (x: Question) => {
    if (std) {
      const to = attachTarget(c, x, dom);
      try { attachQuestion(c, x, to, e.orgId); } catch (err) { toast({ tone: 'error', title: 'Not attached', body: err instanceof Error ? err.message : String(err) }); return; }
      set((y) => { try { return attachQuestion(y, x, to, e.orgId); } catch { return y; } }); return;
    }
    const v = liveVersion(x); if (!v) return; set((y) => ({ ...y, items: [...y.items, { qid: x.id, v: v.v, sectionId: target, marks: v.meta.marks }] })); };
  const rm = (id: string) => set((y) => ({ ...y, items: y.items.filter((i) => i.qid !== id) }));
  const mv = (idx: number, d: -1 | 1) => set((y) => { const it = [...y.items]; const [m] = it.splice(idx, 1); it.splice(idx + d, 0, m); return { ...y, items: it }; });
  const I = (id: string, p: Partial<Item>) => set((y) => ({ ...y, items: y.items.map((i) => (i.qid === id ? { ...i, ...p } : i)) }));
  const subjects = [...new Set(mine.map((x) => lv(x).meta.subject))].sort();
  const tags = [...new Set(mine.flatMap((x) => lv(x).meta.tags))].sort();
  const t = totals(c);
  return (
    <EditorFrame exam={e} sub="select" title="Question selection workspace" description="Add approved questions, assign them to sections and set their order. The version shown is pinned to this examination version.">
      {std && <div className="mb-4 flex flex-wrap items-end gap-3 rounded-card border border-brand-200 bg-brand-50/40 p-3">
        {manualDoms.length ? <><label className="text-[13px] font-medium">Template domain<select aria-label="Template domain" value={dom} onChange={(x) => setDom(x.target.value)} className={cx('mt-1 block h-9 min-w-[280px] rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}>{manualDoms.map((d) => { const r = domainRows(c, questions, e.orgId).find((y) => y.domain.id === d.id); return <option key={d.id} value={d.id}>{domainLabel(d)} — {r?.attached ?? 0}/{r?.required ?? 0}</option>; })}</select></label>
          <Checkbox checked={onlyDom} onChange={setOnlyDom} label="Only questions mapped to this domain" /></>
          : <p className="text-[13px] text-ink-2">Every domain uses a randomized pool. Switch a domain to manual selection in Template domains to attach questions here.</p>}
        <span className="text-[12px] text-ink-3 md:ms-auto">Mapped questions are attached to their own domain; others to the domain chosen here. Mapping rules are set in Template domains.</span>
      </div>}
      {std && <div className="mb-4"><FormatNote c={c} /></div>}
      {(!std || manualDoms.length > 0) && <div className="mb-4"><RandomSelect e={e} /></div>}
      <div className="grid gap-4 xl:grid-cols-2">
        <section aria-label="Available questions" className="flex min-w-0 flex-col rounded-card border border-line bg-surface shadow-card">
          <header className="border-b border-line p-4"><h3 className="text-h3 font-semibold">Available questions <span className="text-[13px] font-normal text-ink-3">{list.length}</span></h3>
            {ready > 0 && <Button size="sm" className="mt-3" leftIcon="plus" onClick={addReady}>{`Attach ${ready} mapped question${ready === 1 ? '' : 's'}`}</Button>}
            {std ? <div className="mt-3"><QuestionFilters c={c} orgId={e.orgId} value={{ ...f, banks: c.pool.banks }} onChange={setF} /></div> : <div className="mt-3 grid gap-2 sm:grid-cols-2"><SearchField value={q} onChange={setQ} placeholder="Search text or ID" className="sm:col-span-2" />
              {([['Question bank', bank, setBank, banks.filter((b) => b.orgId === e.orgId).map((b) => [b.id, b.name]), 'All banks'], ['Question type', type, setType, QTYPES.map((x) => [x.id, x.label]), 'All types'], ['Difficulty', diff, setDiff, DIFFS.map((d) => [d, d]), 'Any difficulty'], ['Subject', subj, setSubj, subjects.map((s) => [s, s]), 'All subjects'], ['Tag', tag, setTag, tags.map((s) => [s, `#${s}`]), 'All tags']] as [string, string, (v: string) => void, [string, string][], string][]).map(([l, v, f, o, all]) => <select key={l} aria-label={l} value={v} onChange={(x) => f(x.target.value)} className={cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}><option value="">{all}</option>{o.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select>)}</div>}</header>
          <ul className="max-h-[560px] flex-1 overflow-y-auto p-3">{list.length ? list.map((x) => { const v = lv(x); const ok = std ? isEligibleFor(c, x, e.orgId) : !!liveVersion(x); const added = inExam(x.id); const why = std && !added ? attachProblems(c, x, attachTarget(c, x, dom), e.orgId) : []; return (
            <li key={x.id} className={cx('mb-2 rounded-control border p-3', added ? 'border-brand-200 bg-brand-50/40' : 'border-line')}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]"><span className="font-mono text-ink-3">{x.id}</span><TypeTag t={x.type} /><DiffTag d={v.meta.difficulty} /><span className="tabular text-ink-2">{v.meta.marks} mark{v.meta.marks === 1 ? '' : 's'}</span><span className="font-mono">v{v.v}</span>{ok ? <Badge tone="success">{std ? 'Eligible' : 'Approved'}</Badge> : <QBadge s={x.status} />}</div>
              <p className="mt-1.5 line-clamp-2 text-[13px]">{vtext(x, v.v, 200)}</p>
              <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="ghost" leftIcon="eye" onClick={() => setPreview({ q: x, v: v.v })}>Preview</Button>
                {std && !added && <span className="self-center text-[12px] text-ink-3">{(() => { const qd = questionDomain(c, x); return qd.domainId ? `Mapped: ${domName(qd.domainId)}` : qd.via === 'ambiguous' ? 'Matches several domains' : 'Not mapped'; })()}</span>}
                {added ? <Button size="sm" variant="outline" leftIcon="minus" onClick={() => rm(x.id)}>Remove</Button> : why.length ? <Button size="sm" disabled leftIcon="lock" aria-describedby={`why-${x.id}`}>Can’t attach here</Button> : ok ? <Button size="sm" leftIcon="plus" onClick={() => add(x)}>{std ? `Attach to ${domName(attachTarget(c, x, dom))}` : `Add${c.multi ? ` to ${c.sections.find((s) => s.id === target)?.name}` : ''}`}</Button> : <Tooltip label="Only approved question versions can be added."><span tabIndex={0}><Button size="sm" disabled leftIcon="lock">Not approved</Button></span></Tooltip>}</div>
              {why.length > 0 && <p id={`why-${x.id}`} className="mt-1.5 text-[12px] text-error-700">{why.map((w) => w.text).join(' ')}</p>}
            </li>); }) : std && onlyDom && stdList.length > 0 ? <EmptyState compact icon="search" title="No questions are mapped to this domain" body={`${stdList.length} other questions match your filters. Show them to pick one yourself, or add a mapping rule in Template domains.`} action={<Button size="sm" variant="outline" onClick={() => setOnlyDom(false)}>Show all questions</Button>} /> : <EmptyState compact icon="search" title="No questions match" body="Try another bank or clear a filter." />}</ul>
        </section>
        <section aria-label="Selected questions" className="flex min-w-0 flex-col rounded-card border border-line bg-surface shadow-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4"><h3 className="text-h3 font-semibold">Selected questions <span className="text-[13px] font-normal text-ink-3">{t.questions} · {t.marks} marks</span></h3>
            {c.multi && !std && <label className="flex items-center gap-2 text-[13px]">Add to<select value={target} onChange={(x) => setTarget(x.target.value)} className={cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}>{c.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}</header>
          {c.items.length ? <ol className="max-h-[620px] flex-1 overflow-y-auto p-3">{c.sections.map((s) => { const its = c.items.map((it, idx) => ({ it, idx })).filter(({ it }) => it.sectionId === s.id); return (
            <li key={s.id} className="mb-3"><p className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-wide text-ink-3"><span>{s.name}</span><span className="tabular">{its.length} · {its.reduce((a, b) => a + b.it.marks, 0)} marks</span></p>
              {its.length ? <ol className="space-y-1.5">{its.map(({ it, idx }, n) => { const qq = questions.find((x) => x.id === it.qid); const ok = std ? !questionProblems(c, qq, e.orgId, it.v).length : versionOk(qq, it.v); return (
                <li key={it.qid} className={cx('flex flex-wrap items-center gap-2 rounded-control border p-2', ok ? 'border-line' : 'border-error/40 bg-error-50/40')}>
                  <span className="w-6 text-center text-[12px] tabular text-ink-3">{n + 1}</span>
                  <div className={cx('min-w-0 flex-1', std && 'basis-[80%]')}><p className="flex flex-wrap items-center gap-2 text-[12px]"><span className="whitespace-nowrap font-mono text-ink-3">{it.qid}</span><span className="font-mono">v{it.v}</span>{qq && <TypeTag t={qq.type} />}{!ok && <Badge tone="error">{std ? questionProblems(c, qq, e.orgId, it.v)[0].text : `${verOf(qq, it.v)?.status ?? 'Missing'} — not approved`}</Badge>}{std && (() => { const d = itemDomain(c, it, qq); return d.domainId ? null : <Badge tone="warning">No domain</Badge>; })()}</p><p className="truncate text-[13px]">{vtext(qq, it.v, 120)}</p></div>
                  <label className="flex items-center gap-1 text-[12px] text-ink-3">Marks<input type="number" min={0} aria-label={`Marks for ${it.qid}`} value={it.marks} onChange={(x) => I(it.qid, { marks: num(x.target.value) })} className={cx('h-8 w-14 rounded border border-line bg-surface px-1.5 text-[13px] tabular', focusRing)} /></label>
                  {std && qq && <select aria-label={`Template domain for ${it.qid}`} value={itemDomain(c, it, qq).domainId ?? ''} onChange={(x) => { const to = x.target.value; if (to) set((y) => reassignItem(y, qq, to)); }} className={cx('h-8 min-w-0 max-w-[220px] flex-1 rounded border border-line bg-surface px-1 text-[12px] cursor-pointer', focusRing)}><option value="" disabled>Choose a domain</option>{includedDomains(c).map((d) => <option key={d.id} value={d.id} disabled={methodOf(c, d.id) === 'random'}>{domainLabel(d)}{methodOf(c, d.id) === 'random' ? ' (randomized)' : ''}</option>)}</select>}
                  {c.multi && !std && <select aria-label={`Section for ${it.qid}`} value={it.sectionId} onChange={(x) => I(it.qid, { sectionId: x.target.value })} className={cx('h-8 max-w-[140px] rounded border border-line bg-surface px-1 text-[12px] cursor-pointer', focusRing)}>{c.sections.map((s2) => <option key={s2.id} value={s2.id}>{s2.name}</option>)}</select>}
                  <div className="flex">
                    <button type="button" aria-label={`Move ${it.qid} up`} disabled={idx === 0} onClick={() => mv(idx, -1)} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-up" size={14} /></button>
                    <button type="button" aria-label={`Move ${it.qid} down`} disabled={idx === c.items.length - 1} onClick={() => mv(idx, 1)} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-down" size={14} /></button>
                    {qq && <button type="button" aria-label={`Preview ${it.qid}`} onClick={() => setPreview({ q: qq, v: it.v })} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="eye" size={14} /></button>}
                    <button type="button" aria-label={`Remove ${it.qid}`} onClick={() => rm(it.qid)} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-error-50 hover:text-error cursor-pointer', focusRing)}><Icon name="trash" size={14} /></button></div>
                </li>); })}</ol> : <p className="rounded-control border border-dashed border-line p-3 text-center text-[13px] text-ink-3">No questions in this section yet.</p>}</li>); })}</ol>
            : <div className="p-6"><EmptyState compact icon="list" title="No questions selected" body={std ? 'Choosing a question bank only makes its questions available. Attach the ones you want from the list.' : 'Add approved questions from the list.'} /></div>}
        </section>
      </div>
      <Modal size="lg" open={!!preview} onClose={() => setPreview(null)} title={preview ? `${preview.q.id} · v${preview.v}` : ''} description={preview ? `${qtype(preview.q.type).label} · as candidates will see it` : undefined} footer={<Button variant="outline" onClick={() => setPreview(null)}>Close</Button>}>
        {preview && (() => { const v = verOf(preview.q, preview.v)!; return <QuestionView type={preview.q.type} content={v.content} meta={v.meta} show={false} />; })()}
      </Modal>
    </EditorFrame>
  );
}

/* ======================= 10 · Randomized pool ======================= */
export function RandomStep({ e }: { e: Exam }) {
  const { questions, banks, route } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg;
  /* Standard Certification (Blueprint M3): the same pool settings and rules, one pool per blueprint domain. Candidates are
     the Academy's approved questions in the chosen banks that are mapped to that domain. */
  const std = isBlueprintExam(c);
  const doms = std ? includedDomains(c) : [];
  const [dom, setDom] = useState(route.filter?.domain ?? doms.find((d) => methodOf(c, d.id) === 'random')?.id ?? doms[0]?.id ?? '');
  const row = std ? domainRows(c, questions, e.orgId).find((x) => x.domain.id === dom) : undefined;
  const domRandom = std && !!dom && methodOf(c, dom) === 'random';
  const p = std ? planOf(c).pools[dom] ?? emptyPool(row?.required ?? 0) : c.pool;
  const P = (patch: Partial<typeof p>) => (std ? set((x) => setPool(x, dom, { ...(planOf(x).pools[dom] ?? emptyPool(row?.required ?? 0)), ...patch })) : set((x) => ({ ...x, pool: { ...x.pool, ...patch } })));
  const cand = std ? domainPoolCandidates(c, questions, e.orgId, dom) : poolCandidates(c, questions);
  const byD = std ? DIFFS.reduce((a, d) => ({ ...a, [d]: cand.filter((q) => liveVersion(q)!.meta.difficulty === d).length }), {} as Record<Difficulty, number>) : poolByDiff(c, questions);
  const req = DIFFS.reduce((a, d) => a + p.diff[d], 0);
  const subjects = [...new Set(cand.map((q) => liveVersion(q)!.meta.subject))];
  const bySubj = (s: string) => cand.filter((q) => liveVersion(q)!.meta.subject === s).length;
  const types = [...new Set(cand.map((q) => q.type))];
  const subjTotal = Object.values(p.subjectDist).reduce((a, b) => a + b, 0);
  const short = DIFFS.filter((d) => byD[d] < p.diff[d]);
  return (
    <EditorFrame exam={e} sub="random" title="Question pool configuration" description="For randomized examinations, each attempt draws questions from approved versions following this distribution.">
      {!std && c.basic.type !== 'random' && <div className="mb-4"><Alert tone="info" title="This examination isn’t randomized">Change the exam type to Randomized in Basic information to use a pool.</Alert></div>}
      {std && <div className="mb-4 flex flex-wrap items-end gap-3 rounded-card border border-brand-200 bg-brand-50/40 p-3">
        <label className="text-[13px] font-medium">Template domain<select aria-label="Template domain" value={dom} onChange={(x) => setDom(x.target.value)} className={cx('mt-1 block h-9 min-w-[280px] rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}>{doms.map((d) => <option key={d.id} value={d.id}>{domainLabel(d)} — {methodOf(c, d.id) === 'random' ? 'randomized' : 'manual'}</option>)}</select></label>
        {row && <span className="text-[13px] text-ink-2">Your target for this domain: <b className="tabular">{row.required}</b>{p.draw !== row.required && domRandom && <Button size="sm" variant="ghost" className="ms-2" onClick={() => P({ draw: row.required })}>Draw {row.required}</Button>}</span>}
      </div>}
      {std && !domRandom && <Alert tone="info" title="This domain uses manual selection" action={dom ? <Button size="sm" variant="outline" onClick={() => set((x) => setMethod(x, dom, 'random'))}>Use a randomized pool</Button> : undefined}>Questions for this domain are attached in the selection workspace. Switch to a randomized pool to draw them from your question banks instead.</Alert>}
      {(!std || domRandom) && <>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Source and draw">
          <p className="mb-1.5 text-[13px] font-medium">Source question banks</p>
          <div className="mb-4 space-y-1.5">{banks.filter((b) => b.orgId === e.orgId && b.status === 'Active').map((b) => <Checkbox key={b.id} checked={p.banks.includes(b.id)} onChange={(v) => P({ banks: v ? [...p.banks, b.id] : p.banks.filter((x) => x !== b.id) })} label={b.name} description={std ? `${questions.filter((q) => q.bankId === b.id && isEligibleFor(c, q, e.orgId) && questionDomain(c, q).domainId === dom).length} eligible questions mapped to this domain` : `${questions.filter((q) => q.bankId === b.id && eligible(q)).length} approved questions`} />)}</div>
          <Field label="Number of questions to draw" htmlFor="rp-draw" required><NumIn id="rp-draw" value={p.draw} onChange={(v) => P({ draw: v })} invalid={p.draw <= 0 || cand.length < p.draw} /></Field>
          <Field label="Randomization method" htmlFor="rp-m" className="mt-3"><Select id="rp-m" value={p.method} onChange={(v) => P({ method: v as typeof p.method })} options={[{ value: 'per-attempt', label: 'New draw for every attempt' }, { value: 'per-candidate', label: 'One draw per candidate (retakes see the same set)' }, { value: 'fixed-form', label: 'Generate one fixed form at publishing' }]} /></Field>
        </Panel>
        <Panel title="Difficulty distribution">
          <table className="w-full text-[14px]"><thead className="text-[12px] uppercase tracking-wide text-ink-3"><tr className="border-b border-line"><th className="py-2 text-start">Difficulty</th><th className="py-2 text-end">Required</th><th className="py-2 text-end">Eligible</th><th className="py-2 text-start ps-4">Status</th></tr></thead>
            <tbody>{DIFFS.map((d) => <tr key={d} className="border-b border-line"><td className="py-2"><DiffTag d={d} /></td><td className="py-2 text-end"><NumIn label={`${d} questions`} value={p.diff[d]} onChange={(v) => P({ diff: { ...p.diff, [d]: v } })} w="ms-auto w-20" invalid={byD[d] < p.diff[d]} /></td><td className="py-2 text-end tabular">{byD[d]}</td><td className="py-2 ps-4 text-[12px]">{byD[d] < p.diff[d] ? <span className="text-error">Short by {p.diff[d] - byD[d]}</span> : <span className="text-success-700">OK</span>}</td></tr>)}
              <tr className="font-semibold"><td className="py-2">Total</td><td className={cx('py-2 text-end tabular', req !== p.draw && 'text-error')}>{req}</td><td className="py-2 text-end tabular">{cand.length}</td><td className="py-2 ps-4 text-[12px]">{req !== p.draw ? <span className="text-error">Must equal draw ({p.draw})</span> : ''}</td></tr></tbody></table>
        </Panel>
        <Panel title="Subject distribution">
          {subjects.length ? <table className="w-full text-[14px]"><tbody>{subjects.map((s) => <tr key={s} className="border-b border-line last:border-0"><td className="py-2">{s}</td><td className="py-2 text-end"><NumIn label={`${s} questions`} value={p.subjectDist[s] ?? 0} onChange={(v) => P({ subjectDist: { ...p.subjectDist, [s]: v } })} w="ms-auto w-20" invalid={(p.subjectDist[s] ?? 0) > bySubj(s)} /></td><td className="py-2 ps-3 text-end text-[12px] text-ink-3">{bySubj(s)} eligible</td></tr>)}</tbody></table> : <p className="text-[13px] text-ink-3">Choose a source bank first.</p>}
          {subjTotal > 0 && subjTotal !== p.draw && <p className="mt-2 text-[13px] text-warning-700">Subject distribution totals {subjTotal}; the draw is {p.draw}. Unassigned questions are drawn from any subject.</p>}
        </Panel>
        <Panel title="Question types in the pool">
          <ul className="space-y-1.5">{types.map((tp) => <li key={tp} className="flex items-center justify-between text-[14px]"><TypeTag t={tp} /><span className="tabular text-ink-2">{cand.filter((q) => q.type === tp).length}</span></li>)}</ul>
          {std ? <div className="mt-3"><p className="mb-1.5 text-[13px] font-medium">Eligible question types <span className="font-normal text-ink-3">{p.types.length ? `${p.types.length} chosen` : 'Any'}</span></p><div className="flex flex-wrap gap-1.5">{QTYPES.filter((t) => p.types.includes(t.id) || formatAllowed(c, t.id)).map((t) => { const on = p.types.includes(t.id); return <button type="button" key={t.id} aria-pressed={on} onClick={() => P({ types: on ? p.types.filter((x) => x !== t.id) : [...p.types, t.id] })} className={cx('rounded-full border px-2.5 py-1 text-[12px] cursor-pointer', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-2 hover:border-line-strong')}>{t.label}</button>; })}</div></div>
            : <p className="mt-3 text-[12px] text-ink-3">Restrict types in Question pool selection. Each drawn question keeps its own marks.</p>}
        </Panel>
      </div>
      <div className="mt-4 space-y-2" aria-live="polite">
        {cand.length < p.draw && <Alert tone="error" title="Insufficient eligible questions">{cand.length} {std ? 'eligible' : 'approved'} questions are available but {p.draw} are required. Add banks, approve more questions, or reduce the draw. This pool can’t be considered valid.</Alert>}
        {short.length > 0 && <Alert tone="error" title="Shortage by difficulty">{short.map((d) => `${d}: ${p.diff[d]} required, ${byD[d]} eligible`).join(' · ')}</Alert>}
        {req !== p.draw && <Alert tone="warning" title="Distribution mismatch">The difficulty distribution adds up to {req}, but {p.draw} questions are drawn.</Alert>}
        {!short.length && cand.length >= p.draw && req === p.draw && p.draw > 0 && <Alert tone="success" title="Pool is valid">{cand.length} eligible questions for a draw of {p.draw}.{cand.length < p.draw * 2 ? ' Attempts will overlap a lot because the pool is small.' : ''}</Alert>}
      </div>
      </>}
    </EditorFrame>
  );
}

/* ======================= 11 · Section distribution ======================= */
export function SectionsStep({ e }: { e: Exam }) {
  const { questions, banks } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg;
  const S = (id: string, p: Partial<Section>) => set((x) => ({ ...x, sections: x.sections.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const Q = (id: string) => questions.find((x) => x.id === id);
  return (
    <EditorFrame exam={e} sub="sections" title="Section question distribution" description="Plan each section’s mix of question types and difficulty, and where its questions come from. Actual counts come from your selection.">
      {!c.multi && <div className="mb-4"><Alert tone="info" title="Single-section examination">Switch to multiple sections in Exam structure to plan per-section distributions.</Alert></div>}
      <div className="space-y-4">{c.sections.map((s) => { const its = c.items.filter((i) => i.sectionId === s.id); const actualD = (d: Difficulty) => its.filter((i) => verOf(Q(i.qid), i.v)?.meta.difficulty === d).length; const actualT = (t: QType) => its.filter((i) => Q(i.qid)?.type === t).length; const typesUsed = QTYPES.filter((t) => actualT(t.id) || s.types[t.id]);
        return (
          <Panel key={s.id} title={s.name} actions={<span className="text-[13px] text-ink-3">{its.length} questions · {its.reduce((a, b) => a + b.marks, 0)} marks{s.count ? ` · ${s.count} planned` : ''}</span>}>
            <div className="grid gap-5 lg:grid-cols-3">
              <div><p className="mb-2 text-[13px] font-medium">Difficulty</p><table className="w-full text-[13px]"><thead className="text-[11px] uppercase text-ink-3"><tr><th className="text-start">Level</th><th className="text-end">Planned</th><th className="text-end">Selected</th></tr></thead><tbody>{DIFFS.map((d) => <tr key={d}><td className="py-1"><DiffTag d={d} /></td><td className="py-1 text-end"><NumIn label={`${s.name}: ${d} questions`} value={s.diff[d]} onChange={(v) => S(s.id, { diff: { ...s.diff, [d]: v } })} w="ms-auto w-16" /></td><td className={cx('py-1 text-end tabular', s.diff[d] && actualD(d) !== s.diff[d] && 'text-warning-700')}>{actualD(d)}</td></tr>)}</tbody></table></div>
              <div><p className="mb-2 text-[13px] font-medium">Question types</p><table className="w-full text-[13px]"><tbody>{(typesUsed.length ? typesUsed : QTYPES.slice(0, 3)).map((t) => <tr key={t.id}><td className="py-1"><TypeTag t={t.id} /></td><td className="py-1 text-end"><NumIn label={`${s.name}: ${t.id} questions`} value={s.types[t.id] ?? 0} onChange={(v) => S(s.id, { types: { ...s.types, [t.id]: v } })} w="ms-auto w-16" /></td><td className="py-1 text-end tabular">{actualT(t.id)}</td></tr>)}</tbody></table></div>
              <div><p className="mb-2 text-[13px] font-medium">Question selection source</p><div className="flex flex-col items-start gap-1.5">{banks.filter((b) => b.orgId === e.orgId && b.status === 'Active').map((b) => <Checkbox key={b.id} checked={s.source.includes(b.id)} onChange={(v) => S(s.id, { source: v ? [...s.source, b.id] : s.source.filter((x) => x !== b.id) })} label={b.name} />)}</div></div>
            </div>
          </Panel>); })}</div>
      <Panel title="Examination summary" className="mt-4" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]"><thead className="bg-surface-2 text-[12px] uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">Section</th>{DIFFS.map((d) => <th key={d} className="px-3 py-2 text-end">{d}</th>)}<th className="px-3 py-2 text-end">Questions</th><th className="px-3 py-2 text-end">Marks</th></tr></thead>
          <tbody>{c.sections.map((s) => { const its = c.items.filter((i) => i.sectionId === s.id); return <tr key={s.id} className="border-t border-line"><td className="px-4 py-2">{s.name}</td>{DIFFS.map((d) => <td key={d} className="px-3 py-2 text-end tabular">{its.filter((i) => verOf(Q(i.qid), i.v)?.meta.difficulty === d).length}</td>)}<td className="px-3 py-2 text-end tabular">{its.length}</td><td className="px-3 py-2 text-end tabular">{its.reduce((a, b) => a + b.marks, 0)}</td></tr>; })}
            <tr className="border-t border-line font-semibold"><td className="px-4 py-2">Total</td>{DIFFS.map((d) => <td key={d} className="px-3 py-2 text-end tabular">{c.items.filter((i) => verOf(Q(i.qid), i.v)?.meta.difficulty === d).length}</td>)}<td className="px-3 py-2 text-end tabular">{c.items.length}</td><td className="px-3 py-2 text-end tabular">{totals(c).marks}</td></tr></tbody></table></div>
      </Panel>
    </EditorFrame>
  );
}

/* ======================= 12 · Eligibility & version snapshot ======================= */
export function SnapshotStep({ e }: { e: Exam }) {
  const { questions, editBlock, toast } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg;
  const std = isBlueprintExam(c);
  const [decided, setDecided] = useState<Record<string, 'keep' | 'update'>>({});
  const ro = !!editBlock(e);
  const rows = c.items.map((i) => { const q = questions.find((x) => x.id === i.qid); const lv = q ? liveVersion(q) : undefined; const cv = q ? q.versions[q.versions.length - 1] : undefined; return { i, q, pv: verOf(q, i.v), lv, cv, ok: std ? !questionProblems(c, q, e.orgId, i.v).length : versionOk(q, i.v), newer: !!lv && lv.v > i.v }; });
  const newer = rows.filter((r) => r.newer); const bad = rows.filter((r) => !r.ok);
  const update = (qid: string, v: number) => { set((x) => ({ ...x, items: x.items.map((i) => (i.qid === qid ? { ...i, v } : i)) })); setDecided((d) => ({ ...d, [qid]: 'update' })); toast({ tone: 'success', title: `${qid} now uses v${v} in this draft`, body: 'Published versions of this examination keep their original snapshot.' }); };
  return (
    <EditorFrame exam={e} sub="snapshot" title="Question eligibility and version snapshot" description="This examination version records exactly which question version it uses. Publishing freezes the snapshot.">
      <div className="mb-4 space-y-2">
        <Alert tone="info" title="Immutable snapshots">Published examinations always use the question versions pinned here. Editing a question later creates a new question version and never silently changes a published examination.</Alert>
        {newer.length > 0 && <Alert tone="warning" title={`${newer.length} question${newer.length === 1 ? ' has' : 's have'} a newer approved version`}>Nothing is replaced automatically. Decide for each question below whether this draft keeps its pinned version or uses the newer one.</Alert>}
        {bad.length > 0 && <Alert tone="error" title={`${bad.length} pinned version${bad.length === 1 ? ' is' : 's are'} ${std ? 'no longer usable' : 'not approved'}`}>Replace or remove them before submitting: {bad.map((r) => `${r.i.qid} v${r.i.v}`).join(', ')}.</Alert>}
      </div>
      {c.basic.type === 'random' ? <Panel><p className="text-[14px] text-ink-2">Randomized examinations snapshot the whole eligible pool at publishing: {poolCandidates(c, questions).length} approved question versions from {c.pool.banks.join(', ') || 'no banks yet'}.</p></Panel> : (
        <Panel pad={false}>
          {!rows.length ? <div className="p-6"><EmptyState compact icon="list" title="No questions selected" /></div> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[14px]"><thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><th className="px-4 py-2 text-start">Question</th><th className="px-3 py-2 text-start">Selected version</th><th className="px-3 py-2 text-start">Approval status</th><th className="px-3 py-2 text-start">Current question version</th><th className="px-3 py-2 text-start">Last updated</th><th className="px-3 py-2 text-start">Decision</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.i.qid} className={cx('border-t border-line', !r.ok && 'bg-error-50/40', r.newer && r.ok && 'bg-warning-50/40')}>
                <td className="px-4 py-2.5"><span className="font-mono text-[12px] text-ink-3">{r.i.qid}</span><span className="block max-w-[280px] truncate text-[13px]">{vtext(r.q, r.i.v, 90)}</span></td>
                <td className="px-3 py-2.5 font-mono text-[13px]">v{r.i.v}</td>
                <td className="px-3 py-2.5">{r.pv ? <QBadge s={r.pv.status} /> : '—'}{!r.ok && <span className="block text-[11px] text-error">{std ? questionProblems(c, r.q, e.orgId, r.i.v)[0].text : 'Not usable'}</span>}</td>
                <td className="px-3 py-2.5 text-[13px]"><span className="font-mono">v{r.cv?.v}</span> <span className="text-ink-3">{r.cv?.status}</span>{r.lv && r.lv.v !== r.cv?.v && <span className="block text-[11px] text-ink-3">latest approved v{r.lv.v}</span>}</td>
                <td className="px-3 py-2.5 text-[13px] text-ink-2">{r.q ? r.q.updated : '—'}</td>
                <td className="px-3 py-2.5">{r.newer && r.lv ? (decided[r.i.qid] === 'keep' ? <span className="text-[13px] text-ink-2">Keeping v{r.i.v} <button type="button" className={cx('ms-1 text-brand-dark underline cursor-pointer', focusRing)} onClick={() => setDecided((d) => ({ ...d, [r.i.qid]: undefined as never }))}>Undo</button></span>
                  : <div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" disabled={ro} onClick={() => setDecided((d) => ({ ...d, [r.i.qid]: 'keep' }))}>Keep v{r.i.v}</Button><Button size="sm" disabled={ro} onClick={() => update(r.i.qid, r.lv!.v)}>Use v{r.lv.v} in this draft</Button></div>)
                  : decided[r.i.qid] === 'update' ? <span className="text-[13px] text-success-700">Updated in this draft</span> : !r.ok ? <span className="text-[13px] text-error">Replace or remove</span> : <span className="text-[13px] text-ink-3">Up to date</span>}</td>
              </tr>)}</tbody></table></div>)}
        </Panel>)}
      {std && <PoolVersions e={e} c={c} readOnly={ro} />}
    </EditorFrame>
  );
}
export { PROTO_E, examType };
export type { ExamType };
