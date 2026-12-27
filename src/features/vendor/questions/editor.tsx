/* VCS · M8 · Question type selection (8), common editor (9), type editors (10–18), candidate preview (19) and edit question (20). */
import { useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Select, TextInput, Textarea, Tooltip, cx, focusRing } from '@/components/ui';
import { PageHead, Panel, fmtD } from '@/features/vendor/organization/kit';
import { TAX, taxName } from '@/data/domain/vendorIdentity';
import { QTYPES, TODAY, cur, liveVersion, personName, qtype, type Content, type Difficulty, type EvalMethod, type Meta, type Opt, type QType, type Question, type Version } from '@/data/domain/vendorQuestions';
import { PROTO_Q, PreviewPanel, QBadge, QGate, QuestionView, TypeTag, UsageWarning, saveEdit, setCurStatus, useQm } from '@/features/vendor/questions/kit';
import { TagInput } from '@/features/vendor/questions/home';
import { nextQId } from '@/features/vendor/questions/questions';

/* ---------------- 8 · type selection ---------------- */
export function TypeSelect() {
  const { go, route, bankById } = useQm();
  const bank = route.filter?.bank ? bankById(route.filter.bank) : undefined;
  return (
    <QGate need="create" what="create questions">
      <PageHead title="Create a question" description={`Choose a question type.${bank ? ` It will be added to ${bank.name}.` : ''} You can change the bank and classification in the editor.`} back={{ label: 'All questions', onClick: () => go({ page: 'qm', view: 'questions' }) }} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {QTYPES.map((t) => (
          <button key={t.id} onClick={() => go({ page: 'qm', view: 'create', filter: { type: t.id, ...(bank ? { bank: bank.id } : {}) } })}
            className={cx('group flex flex-col rounded-card border border-line bg-surface p-5 text-start shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-pop cursor-pointer', focusRing)}>
            <span className="flex items-start justify-between gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={t.icon as IconName} size={20} /></span><Badge tone={t.auto ? 'success' : 'info'}>{t.auto ? 'Auto-marked' : 'Reviewer-marked'}</Badge></span>
            <span className="mt-3 text-[16px] font-semibold">{t.label}</span>
            <span className="mt-1 text-[14px] text-ink-2">{t.desc}</span>
            <span className="mt-3 rounded-control bg-surface-2 px-3 py-2 text-[13px] italic text-ink-2">“{t.example}”</span>
            <span className="mt-auto inline-flex items-center gap-1 pt-4 text-[13px] font-medium text-brand-dark">Use this type<Icon name="arrow-right" size={13} className="transition-transform group-hover:translate-x-0.5" /></span>
          </button>))}
      </div>
      <p className="mt-4 text-[12px] text-ink-3">Automatic marking for short answers and essays may require later integration; the editor only records the evaluation settings.</p>
    </QGate>
  );
}

/* ---------------- defaults ---------------- */
const uid = () => Math.random().toString(36).slice(2, 8);
const emptyOpts = (n: number): Opt[] => Array.from({ length: n }, (_, i) => ({ id: uid() + i, text: '', correct: false }));
export function blankContent(t: QType): Content {
  const base: Content = { text: '', explanation: '', references: [] };
  switch (t) {
    case 'mcq': return { ...base, options: emptyOpts(4) };
    case 'msq': return { ...base, options: emptyOpts(5) };
    case 'tf': return { ...base };
    case 'fib': return { ...base, blanks: [], caseSensitive: false, trimSpaces: true, partial: 'none' };
    case 'short': return { ...base, expected: '', variants: [], keywords: [] };
    case 'essay': return { ...base, guidelines: '', wordLimit: 300, evalMethod: 'rubric', rubric: [{ id: uid(), criterion: '', weight: 100, desc: '' }] };
    case 'scenario': return { ...base, text: 'Answer the questions about the scenario.', scenario: { title: '', body: '', info: '' }, subs: [{ id: uid(), prompt: '', options: emptyOpts(4) }] };
    case 'match': return { ...base, pairs: [{ id: uid(), left: '', right: '' }, { id: uid(), left: '', right: '' }, { id: uid(), left: '', right: '' }] };
    case 'order': return { ...base, order: [{ id: uid(), text: '' }, { id: uid(), text: '' }, { id: uid(), text: '' }] };
  }
}
const blankCount = (text: string) => (text.match(/\[blank\d*\]/g) ?? []).length;

/** Validation per type. `full` = rules for submitting for review; otherwise the minimum to save a draft. */
export function validate(type: QType, c: Content, m: Meta, cls: { bank: string; subject: string; topic: string }, full: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!cls.bank) e.bank = 'Choose a bank.';
  if (type === 'scenario' ? !c.scenario?.title.trim() : !c.text.trim()) e.text = type === 'scenario' ? 'Enter a scenario title.' : 'Enter the question text.';
  if (!full) return e;
  if (!cls.subject.trim()) e.subject = 'Enter a subject.';
  if (!cls.topic.trim()) e.topic = 'Enter a topic.';
  if (!(m.marks > 0)) e.marks = 'Marks must be greater than 0.';
  if (m.negative < 0 || m.negative >= m.marks) e.negative = 'Negative marks must be 0 or more and less than the marks.';
  if (!(m.time > 0)) e.time = 'Enter an estimated time.';
  const o = c.options ?? [];
  if (type === 'mcq') { if (o.filter((x) => x.text.trim()).length < 2 || o.some((x) => !x.text.trim())) e.options = 'Fill in every option (at least 2).'; if (o.filter((x) => x.correct).length !== 1) e.correct = 'Mark exactly one correct answer.'; }
  if (type === 'msq') { if (o.length < 3 || o.some((x) => !x.text.trim())) e.options = 'Fill in every option (at least 3).'; if (o.filter((x) => x.correct).length < 2) e.correct = 'Mark at least two correct answers.'; if (o.filter((x) => x.correct).length === o.length) e.correct = 'At least one option must be incorrect.'; if (!c.partial) e.partial = 'Choose how partial answers are marked.'; }
  if (type === 'tf' && c.tf === undefined) e.correct = 'Choose the correct answer.';
  if (type === 'fib') { const n = blankCount(c.text); if (!n) e.text = 'Insert at least one blank with the “Insert blank” button.'; if ((c.blanks ?? []).slice(0, n).some((b) => !b.answers.length)) e.correct = 'Add at least one accepted answer for every blank.'; }
  if (type === 'short') { if (!c.expected?.trim()) e.correct = 'Enter the expected answer.'; if (!c.evalMethod) e.eval = 'Choose an evaluation method.'; if (c.evalMethod === 'keyword' && !(c.keywords ?? []).length) e.eval = 'Add at least one keyword.'; }
  if (type === 'essay') { if (!(c.wordLimit && c.wordLimit > 0)) e.wordLimit = 'Enter a word limit.'; if (!c.evalMethod) e.eval = 'Choose an evaluation method.'; if (c.evalMethod === 'rubric') { const r = c.rubric ?? []; if (!r.length || r.some((x) => !x.criterion.trim())) e.rubric = 'Name every rubric criterion.'; else if (r.reduce((a, b) => a + b.weight, 0) !== 100) e.rubric = `Weights must total 100% (now ${r.reduce((a, b) => a + b.weight, 0)}%).`; } }
  if (type === 'scenario') { if (!c.scenario?.body.trim()) e.scenario = 'Describe the scenario.'; const s = c.subs ?? []; if (!s.length) e.subs = 'Add at least one sub-question.'; else if (s.some((x) => !x.prompt.trim() || x.options.some((y) => !y.text.trim()) || x.options.filter((y) => y.correct).length !== 1)) e.subs = 'Each sub-question needs a prompt, filled options and exactly one correct answer.'; }
  if (type === 'match') { const p = c.pairs ?? []; if (p.length < 2 || p.some((x) => !x.left.trim() || !x.right.trim())) e.pairs = 'Fill in every pair (at least 2).'; else if (new Set(p.map((x) => x.right.trim().toLowerCase())).size !== p.length) e.pairs = 'Right-hand items must be unique.'; }
  if (type === 'order') { const p = c.order ?? []; if (p.length < 3 || p.some((x) => !x.text.trim())) e.order = 'Fill in every item (at least 3).'; }
  return e;
}

/* ---------------- small editor parts ---------------- */
function RichText({ id, value, onChange, rows = 4, placeholder, invalid, extra }: { id: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; invalid?: boolean; extra?: ReactNode }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [imgs, setImgs] = useState<string[]>([]);
  const wrap = (a: string, b = a) => { const el = ref.current; if (!el) return; const s = el.selectionStart, e = el.selectionEnd; const sel = value.slice(s, e) || 'text'; onChange(value.slice(0, s) + a + sel + b + value.slice(e)); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + a.length, s + a.length + sel.length); }); };
  const T = ({ icon, label, onClick }: { icon: IconName | string; label: string; onClick: () => void }) => <Tooltip label={label}><button type="button" aria-label={label} onClick={onClick} className={cx('flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-[13px] font-semibold text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}>{icon.length <= 2 ? icon : <Icon name={icon as IconName} size={15} />}</button></Tooltip>;
  return (
    <div className={cx('rounded-control border bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20', invalid ? 'border-error' : 'border-line')}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1" role="toolbar" aria-label="Formatting">
        <T icon="B" label="Bold" onClick={() => wrap('**')} /><T icon="I" label="Italic" onClick={() => wrap('_')} /><T icon="code" label="Code" onClick={() => wrap('`')} /><T icon="list" label="Bulleted list" onClick={() => onChange(`${value}${value && !value.endsWith('\n') ? '\n' : ''}- `)} />
        <span className="mx-1 h-5 w-px bg-line" /><T icon="file" label="Insert image placeholder" onClick={() => setImgs((i) => [...i, `diagram-${i.length + 1}.png`])} />{extra}
      </div>
      <textarea ref={ref} id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-invalid={invalid} className="block w-full resize-y rounded-b-control bg-transparent p-3 text-[15px] leading-6 outline-none placeholder:text-ink-3" />
      {imgs.length > 0 && <div className="flex flex-wrap gap-2 border-t border-line p-2">{imgs.map((m) => <span key={m} className="inline-flex items-center gap-2 rounded-control border border-dashed border-line-strong bg-surface-2 px-2 py-1 text-[12px] text-ink-2"><Icon name="file" size={13} />{m}<span className="text-ink-3">· image placeholder (not uploaded)</span><button type="button" aria-label={`Remove ${m}`} onClick={() => setImgs(imgs.filter((x) => x !== m))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-line hover:text-ink cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></span>)}</div>}
    </div>
  );
}
const moveArr = <T,>(a: T[], i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= a.length) return a; const b = [...a]; [b[i], b[j]] = [b[j], b[i]]; return b; };
const RowCtl = ({ i, n, label, onMove, onRemove, min }: { i: number; n: number; label: string; onMove: (d: -1 | 1) => void; onRemove: () => void; min: number }) => (
  <span className="flex shrink-0 items-center">
    <button type="button" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => onMove(-1)} className={cx('rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-up" size={14} /></button>
    <button type="button" aria-label={`Move ${label} down`} disabled={i === n - 1} onClick={() => onMove(1)} className={cx('rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-down" size={14} /></button>
    <button type="button" aria-label={`Remove ${label}`} disabled={n <= min} onClick={onRemove} className={cx('rounded p-1.5 text-ink-3 hover:bg-error-50 hover:text-error-700 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="trash" size={14} /></button>
  </span>
);
function OptionsEditor({ options, onChange, multi, err, min = 2, name }: { options: Opt[]; onChange: (o: Opt[]) => void; multi: boolean; err?: string; min?: number; name: string }) {
  return (
    <div>
      <ul className="space-y-2">{options.map((o, i) => (
        <li key={o.id} className={cx('flex items-center gap-2 rounded-control border p-2', o.correct ? 'border-success bg-success-50/60' : 'border-line')}>
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 ps-1 text-[12px] font-medium text-ink-2" title="Mark as correct">
            <input type={multi ? 'checkbox' : 'radio'} name={name} checked={o.correct} onChange={() => onChange(options.map((x) => (x.id === o.id ? { ...x, correct: multi ? !x.correct : true } : multi ? x : { ...x, correct: false })))} className="h-4 w-4 accent-[var(--color-success)]" aria-label={`Option ${String.fromCharCode(65 + i)} is correct`} />
            <span className="w-4 font-semibold">{String.fromCharCode(65 + i)}</span></label>
          <input value={o.text} onChange={(e) => onChange(options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)))} placeholder={`Option ${String.fromCharCode(65 + i)}`} aria-label={`Option ${String.fromCharCode(65 + i)} text`} className={cx('h-9 min-w-0 flex-1 rounded-control border border-line bg-surface px-2.5 text-[14px]', focusRing)} />
          {o.correct && <span className="hidden items-center gap-1 text-[12px] font-semibold text-success-700 sm:inline-flex"><Icon name="check-circle" size={13} />Correct</span>}
          <RowCtl i={i} n={options.length} label={`option ${String.fromCharCode(65 + i)}`} min={min} onMove={(d) => onChange(moveArr(options, i, d))} onRemove={() => onChange(options.filter((x) => x.id !== o.id))} />
        </li>))}</ul>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><Button size="sm" variant="ghost" leftIcon="plus" disabled={options.length >= 8} onClick={() => onChange([...options, { id: uid(), text: '', correct: false }])}>Add option</Button><span className="text-[12px] text-ink-3">{multi ? 'Tick every correct option.' : 'Select the single correct option.'} Up to 8 options.</span></div>
      {err && <p className="mt-1 text-[13px] text-error-700" role="alert">{err}</p>}
    </div>
  );
}
function ListInput({ id, value, onChange, placeholder }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return <div><div className="flex gap-2"><TextInput id={id} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder={placeholder} /><Button variant="outline" onClick={add} disabled={!t.trim()}>Add</Button></div>
    {value.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{value.map((v) => <li key={v} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[13px]">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className={cx('-my-1 -me-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-line hover:text-ink cursor-pointer', focusRing)}><Icon name="x" size={12} /></button></li>)}</ul>}</div>;
}
const Radio = ({ name, value, onChange, opts }: { name: string; value?: string; onChange: (v: string) => void; opts: { value: string; label: string; desc?: string }[] }) => (
  <div className="grid gap-2 sm:grid-cols-2">{opts.map((o) => <label key={o.value} className={cx('flex cursor-pointer items-start gap-2 rounded-control border p-3 text-[14px]', value === o.value ? 'border-brand bg-brand-50' : 'border-line hover:border-brand-200')}><input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-0.5 accent-[var(--color-brand)]" /><span><span className="font-medium">{o.label}</span>{o.desc && <span className="block text-[12px] text-ink-3">{o.desc}</span>}</span></label>)}</div>
);

/* ---------------- 10–18 · type-specific sections ---------------- */
function TypeSection({ type, c, set, e }: { type: QType; c: Content; set: (p: Partial<Content>) => void; e: Record<string, string> }) {
  switch (type) {
    case 'mcq': return <Panel title="Answer options"><OptionsEditor name="ed-mcq" options={c.options ?? []} onChange={(o) => set({ options: o })} multi={false} err={e.options || e.correct} /></Panel>;
    case 'msq': return <>
      <Panel title="Answer options"><OptionsEditor name="ed-msq" options={c.options ?? []} min={3} onChange={(o) => set({ options: o })} multi err={e.options || e.correct} /></Panel>
      <Panel title="Partial marking"><Radio name="ed-partial" value={c.partial} onChange={(v) => set({ partial: v as Content['partial'] })} opts={[{ value: 'all-or-nothing', label: 'All or nothing', desc: 'Full marks only when every correct option, and nothing else, is selected.' }, { value: 'proportional', label: 'Proportional', desc: 'Marks per correct option selected; wrong selections cancel correct ones.' }, { value: 'none', label: 'No partial marking', desc: 'Same as all or nothing, without negative marks.' }]} />
        <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-2"><Icon name="info" size={14} className="mt-0.5 shrink-0 text-info" />Partial marking must be configured explicitly for each multiple-select question — there is no default.</p>{e.partial && <p className="mt-1 text-[13px] text-error-700" role="alert">{e.partial}</p>}</Panel></>;
    case 'tf': return <Panel title="Correct answer"><div className="grid max-w-md grid-cols-2 gap-2" role="radiogroup" aria-label="Correct answer">{[true, false].map((v) => <label key={String(v)} className={cx('flex cursor-pointer items-center justify-center gap-2 rounded-control border p-3 text-[15px] font-medium', c.tf === v ? 'border-success bg-success-50 text-success-700' : 'border-line hover:border-brand-200')}><input type="radio" name="ed-tf" checked={c.tf === v} onChange={() => set({ tf: v })} className="accent-[var(--color-success)]" />{v ? 'True' : 'False'}</label>)}</div>{e.correct && <p className="mt-2 text-[13px] text-error-700" role="alert">{e.correct}</p>}</Panel>;
    case 'fib': { const n = blankCount(c.text); const blanks = Array.from({ length: n }, (_, i) => c.blanks?.[i] ?? { id: `blank${i + 1}`, answers: [] });
      return <Panel title="Accepted answers">{n === 0 ? <p className="text-[14px] text-ink-3">Use “Insert blank” in the question text toolbar to add a blank, e.g. “The recovery [blank1] objective…”.</p> : <div className="space-y-4">{blanks.map((b, i) => <Field key={i} label={`Blank ${i + 1} · accepted answers`} htmlFor={`ed-blank-${i}`} hint="Add each accepted spelling or variant."><ListInput id={`ed-blank-${i}`} value={b.answers} onChange={(a) => set({ blanks: blanks.map((x, k) => (k === i ? { ...x, answers: a } : x)) })} placeholder="e.g. point" /></Field>)}</div>}
        <div className="mt-4 grid gap-2 sm:grid-cols-2"><Checkbox checked={!!c.caseSensitive} onChange={(v) => set({ caseSensitive: v })} label="Case-sensitive" description="“TLS” and “tls” are treated as different." /><Checkbox checked={c.trimSpaces !== false} onChange={(v) => set({ trimSpaces: v })} label="Ignore extra spaces" description="Leading, trailing and repeated spaces are ignored." /></div>
        <Field label="Partial marking (several blanks)" htmlFor="ed-fib-partial" className="mt-4"><Select id="ed-fib-partial" value={c.partial ?? 'none'} onChange={(v) => set({ partial: v as Content['partial'] })} options={[{ value: 'none', label: 'No partial marks' }, { value: 'proportional', label: 'Proportional — marks per correct blank' }]} /></Field>
        {e.correct && <p className="mt-2 text-[13px] text-error-700" role="alert">{e.correct}</p>}</Panel>; }
    case 'short': return <Panel title="Expected answer and evaluation"><div className="space-y-4">
      <Field label="Expected answer" htmlFor="ed-exp" required error={e.correct}><TextInput id="ed-exp" value={c.expected ?? ''} invalid={!!e.correct} onChange={(ev) => set({ expected: ev.target.value })} /></Field>
      <Field label="Accepted variations" htmlFor="ed-var" optional><ListInput id="ed-var" value={c.variants ?? []} onChange={(v) => set({ variants: v })} placeholder="e.g. Transport Layer Security" /></Field>
      <Field label="Evaluation method" required error={e.eval}><Radio name="ed-eval" value={c.evalMethod} onChange={(v) => set({ evalMethod: v as EvalMethod })} opts={[{ value: 'exact', label: 'Exact match', desc: 'Matches the expected answer or a variation.' }, { value: 'keyword', label: 'Keyword match', desc: 'Looks for required keywords.' }, { value: 'manual', label: 'Manual review', desc: 'A reviewer marks each response.' }, { value: 'rubric', label: 'Rubric', desc: 'A reviewer marks against criteria.' }]} /></Field>
      {c.evalMethod === 'keyword' && <Field label="Keywords" htmlFor="ed-kw"><ListInput id="ed-kw" value={c.keywords ?? []} onChange={(v) => set({ keywords: v })} placeholder="e.g. jurisdiction" /></Field>}
      <Alert tone="info" title="Automated evaluation isn’t assumed">These settings are recorded with the question. Automatic marking of typed answers may require a later integration; until then, plan for reviewer marking.</Alert></div></Panel>;
    case 'essay': { const r = c.rubric ?? []; const total = r.reduce((a, b) => a + b.weight, 0);
      return <><Panel title="Response settings"><div className="grid gap-4 sm:grid-cols-2">
        <Field label="Word limit" htmlFor="ed-wl" required error={e.wordLimit}><TextInput id="ed-wl" type="number" min={50} value={c.wordLimit ?? ''} onChange={(ev) => set({ wordLimit: Number(ev.target.value) })} /></Field>
        <Field label="Evaluation method" htmlFor="ed-ev" required error={e.eval}><Select id="ed-ev" value={c.evalMethod ?? ''} onChange={(v) => set({ evalMethod: v as EvalMethod })} options={[{ value: 'rubric', label: 'Rubric (weighted criteria)' }, { value: 'manual', label: 'Holistic manual marking' }]} /></Field>
        <Field label="Guidelines for markers" htmlFor="ed-gl" optional className="sm:col-span-2"><Textarea id="ed-gl" rows={3} value={c.guidelines ?? ''} onChange={(ev) => set({ guidelines: ev.target.value })} /></Field></div></Panel>
        {c.evalMethod === 'rubric' && <Panel title="Rubric" actions={<span className={cx('text-[13px] font-semibold tabular', total === 100 ? 'text-success-700' : 'text-warning-700')}>Total {total}%</span>}>
          <ul className="space-y-2">{r.map((x, i) => <li key={x.id} className="grid gap-2 rounded-control border border-line p-2 sm:grid-cols-[1fr_90px_1.4fr_auto] sm:items-center">
            <input aria-label={`Criterion ${i + 1}`} value={x.criterion} onChange={(ev) => set({ rubric: r.map((y) => (y.id === x.id ? { ...y, criterion: ev.target.value } : y)) })} placeholder="Criterion" className={cx('h-9 rounded-control border border-line px-2.5 text-[14px]', focusRing)} />
            <span className="flex items-center gap-1"><input aria-label={`Weight of criterion ${i + 1}`} type="number" min={0} max={100} value={x.weight} onChange={(ev) => set({ rubric: r.map((y) => (y.id === x.id ? { ...y, weight: Number(ev.target.value) } : y)) })} className={cx('h-9 w-16 rounded-control border border-line px-2 text-[14px] tabular', focusRing)} />%</span>
            <input aria-label={`Description of criterion ${i + 1}`} value={x.desc} onChange={(ev) => set({ rubric: r.map((y) => (y.id === x.id ? { ...y, desc: ev.target.value } : y)) })} placeholder="What a full-marks answer shows" className={cx('h-9 rounded-control border border-line px-2.5 text-[14px]', focusRing)} />
            <RowCtl i={i} n={r.length} label={`criterion ${i + 1}`} min={1} onMove={(d) => set({ rubric: moveArr(r, i, d) })} onRemove={() => set({ rubric: r.filter((y) => y.id !== x.id) })} /></li>)}</ul>
          <Button size="sm" variant="ghost" leftIcon="plus" className="mt-2" onClick={() => set({ rubric: [...r, { id: uid(), criterion: '', weight: 0, desc: '' }] })}>Add criterion</Button>
          {e.rubric && <p className="mt-1 text-[13px] text-error-700" role="alert">{e.rubric}</p>}</Panel>}</>; }
    case 'scenario': { const s = c.scenario ?? { title: '', body: '', info: '' }; const subs = c.subs ?? [];
      return <><Panel title="Scenario"><div className="space-y-4">
        <Field label="Supporting information" htmlFor="ed-sc-info" optional hint="Data, logs or figures shown in a highlighted box."><Textarea id="ed-sc-info" rows={2} value={s.info} onChange={(ev) => set({ scenario: { ...s, info: ev.target.value } })} /></Field>
        <div><p className="mb-1 text-[13px] font-medium text-ink-2">Attachments</p><div className="flex flex-wrap gap-2"><span className="inline-flex items-center gap-2 rounded-control border border-dashed border-line-strong bg-surface-2 px-3 py-2 text-[13px] text-ink-2"><Icon name="file" size={14} />network-diagram.png · placeholder</span><span className="inline-flex items-center gap-2 rounded-control border border-dashed border-line-strong px-3 py-2 text-[13px] text-ink-3"><Icon name="upload" size={14} />Attach file (not processed in prototype)</span></div></div>
        {e.scenario && <p className="text-[13px] text-error-700" role="alert">{e.scenario}</p>}</div></Panel>
        <Panel title={`Linked sub-questions (${subs.length})`}><ol className="space-y-4">{subs.map((x, i) => <li key={x.id} className="rounded-control border border-line p-3">
          <div className="mb-2 flex items-center gap-2"><span className="text-[13px] font-semibold">Sub-question {i + 1}</span><span className="ms-auto"><RowCtl i={i} n={subs.length} label={`sub-question ${i + 1}`} min={1} onMove={(d) => set({ subs: moveArr(subs, i, d) })} onRemove={() => set({ subs: subs.filter((y) => y.id !== x.id) })} /></span></div>
          <TextInput aria-label={`Sub-question ${i + 1} prompt`} value={x.prompt} onChange={(ev) => set({ subs: subs.map((y) => (y.id === x.id ? { ...y, prompt: ev.target.value } : y)) })} placeholder="Question prompt" />
          <div className="mt-2"><OptionsEditor name={`ed-sub-${x.id}`} options={x.options} onChange={(o) => set({ subs: subs.map((y) => (y.id === x.id ? { ...y, options: o } : y)) })} multi={false} /></div></li>)}</ol>
          <Button size="sm" variant="ghost" leftIcon="plus" className="mt-2" disabled={subs.length >= 6} onClick={() => set({ subs: [...subs, { id: uid(), prompt: '', options: emptyOpts(4) }] })}>Add sub-question</Button>
          <p className="mt-2 text-[12px] text-ink-3">Evaluation: each sub-question is auto-marked; the question’s marks are split evenly across sub-questions.</p>
          {e.subs && <p className="mt-1 text-[13px] text-error-700" role="alert">{e.subs}</p>}</Panel></>; }
    case 'match': { const p = c.pairs ?? [];
      return <Panel title="Pairs" actions={<span className="text-[12px] text-ink-3">Each row is a correct pair. Candidates see the right column shuffled.</span>}>
        <div className="mb-1 hidden grid-cols-[1fr_24px_1fr_auto] gap-2 px-2 text-[12px] font-semibold text-ink-3 sm:grid"><span>Left item</span><span /><span>Matches right item</span><span className="w-[96px]" /></div>
        <ul className="space-y-2">{p.map((x, i) => <li key={x.id} className="grid gap-2 rounded-control border border-line p-2 sm:grid-cols-[1fr_24px_1fr_auto] sm:items-center">
          <input aria-label={`Left item ${i + 1}`} value={x.left} onChange={(ev) => set({ pairs: p.map((y) => (y.id === x.id ? { ...y, left: ev.target.value } : y)) })} placeholder="e.g. Multi-factor authentication" className={cx('h-9 rounded-control border border-line px-2.5 text-[14px]', focusRing)} />
          <Icon name="link" size={14} className="hidden text-ink-3 sm:block" />
          <input aria-label={`Right item ${i + 1}`} value={x.right} onChange={(ev) => set({ pairs: p.map((y) => (y.id === x.id ? { ...y, right: ev.target.value } : y)) })} placeholder="e.g. Credential stuffing" className={cx('h-9 rounded-control border border-line px-2.5 text-[14px]', focusRing)} />
          <RowCtl i={i} n={p.length} label={`pair ${i + 1}`} min={2} onMove={(d) => set({ pairs: moveArr(p, i, d) })} onRemove={() => set({ pairs: p.filter((y) => y.id !== x.id) })} /></li>)}</ul>
        <Button size="sm" variant="ghost" leftIcon="plus" className="mt-2" disabled={p.length >= 10} onClick={() => set({ pairs: [...p, { id: uid(), left: '', right: '' }] })}>Add pair</Button>
        {e.pairs && <p className="mt-1 text-[13px] text-error-700" role="alert">{e.pairs}</p>}</Panel>; }
    case 'order': { const p = c.order ?? [];
      return <Panel title="Items in the correct order" actions={<span className="text-[12px] text-ink-3">Candidates see them shuffled.</span>}>
        <ol className="space-y-2">{p.map((x, i) => <li key={x.id} className="flex items-center gap-2 rounded-control border border-line p-2"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[12px] font-semibold text-brand-dark">{i + 1}</span>
          <input aria-label={`Item ${i + 1}`} value={x.text} onChange={(ev) => set({ order: p.map((y) => (y.id === x.id ? { ...y, text: ev.target.value } : y)) })} placeholder={`Step ${i + 1}`} className={cx('h-9 min-w-0 flex-1 rounded-control border border-line px-2.5 text-[14px]', focusRing)} />
          <RowCtl i={i} n={p.length} label={`item ${i + 1}`} min={3} onMove={(d) => set({ order: moveArr(p, i, d) })} onRemove={() => set({ order: p.filter((y) => y.id !== x.id) })} /></li>)}</ol>
        <Button size="sm" variant="ghost" leftIcon="plus" className="mt-2" disabled={p.length >= 10} onClick={() => set({ order: [...p, { id: uid(), text: '' }] })}>Add item</Button>
        {e.order && <p className="mt-1 text-[13px] text-error-700" role="alert">{e.order}</p>}</Panel>; }
  }
}

/* ---------------- 9 · common editor (create + edit) ---------------- */
export function QuestionEditor({ mode, id }: { mode: 'create' | 'edit'; id?: string }) {
  const { route, questions, banks, bankById, go, can, toast, setQuestions, logQ, meId, allQuestions, org, event } = useQm();
  const ex = mode === 'edit' ? questions.find((q) => q.id === id) : undefined;
  const type: QType = ex?.type ?? (route.filter?.type as QType) ?? 'mcq';
  const exV = ex ? cur(ex) : undefined;
  const firstBank = route.filter?.bank ?? ex?.bankId ?? banks.find((b) => b.status === 'Active')?.id ?? '';
  const [c, setC] = useState<Content>(() => (exV ? JSON.parse(JSON.stringify(exV.content)) : blankContent(type)));
  const [m, setM] = useState<Meta>(() => exV?.meta ?? { difficulty: (bankById(firstBank)?.settings.defaultDifficulty ?? 'Medium') as Difficulty, marks: type === 'essay' ? 10 : type === 'msq' || type === 'match' ? 2 : 1, negative: 0, time: type === 'essay' ? 900 : 60, tags: bankById(firstBank)?.tags ?? [], subject: bankById(firstBank)?.subjects[0] ?? '', topic: '' });
  const [cls, setCls] = useState({ bank: firstBank, title: ex?.title ?? '', lang: ex?.lang ?? 'English', notes: ex?.notes ?? '', domain: ex?.domain ?? bankById(firstBank)?.domains[0] ?? '' });
  const [summary, setSummary] = useState('');
  const [tried, setTried] = useState<'draft' | 'submit' | null>(null);
  const [preview, setPreview] = useState(route.dialog === 'preview');
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const bank = bankById(cls.bank);
  const set = (p: Partial<Content>) => setC((x) => ({ ...x, ...p }));
  const newVersion = !!exV && ['Approved', 'Published', 'Rejected'].includes(exV.status);
  const errsDraft = validate(type, c, m, { bank: cls.bank, subject: m.subject, topic: m.topic }, false);
  const errsFull = { ...validate(type, c, m, { bank: cls.bank, subject: m.subject, topic: m.topic }, true), ...(newVersion && !summary.trim() ? { summary: 'Describe what changed in this version.' } : {}) };
  const e: Record<string, string> = tried === 'submit' ? errsFull : tried === 'draft' ? errsDraft : {};
  const need = mode === 'create' ? 'create' : 'edit';
  if (mode === 'edit' && !ex) return <EmptyState icon="book" title="Question not found" action={<Button onClick={() => go({ page: 'qm', view: 'questions' })}>All questions</Button>} />;
  if (ex && (ex.status === 'In Review' || ex.status === 'Archived')) return <div className="mx-auto max-w-xl"><h1 className="sr-only">Edit question {ex.id}</h1><EmptyState icon="lock" title={ex.status === 'In Review' ? 'This question is locked while in review' : 'Archived questions are read-only'} body={ex.status === 'In Review' ? 'The reviewer can approve it, reject it or request changes. You can edit again after changes are requested.' : 'Restore the bank or duplicate the question to make changes.'} action={<Button onClick={() => go({ page: 'qm', view: 'question', id: ex.id })}>Back to question</Button>} /></div>;
  const build = (status: 'Draft' | 'In Review'): Question => {
    const nid = ex?.id ?? nextQId(allQuestions, org.id);
    const b = bankById(cls.bank)!;
    const meta2 = { ...m };
    if (ex) { let y = saveEdit(ex, c, meta2, meId, summary.trim()); y = { ...y, bankId: cls.bank, title: cls.title || undefined, lang: cls.lang, notes: cls.notes || undefined, domain: cls.domain || null, updated: TODAY }; if (status === 'In Review') y = { ...setCurStatus(y, 'In Review'), review: [event(y, ex.status === 'Changes Requested' ? 'Resubmitted' : 'Submitted'), ...y.review] }; return y; }
    const v: Version = { v: 1, status, authorId: meId, created: TODAY, summary: 'Initial version', content: c, meta: meta2 };
    const q: Question = { id: nid, orgId: org.id, bankId: cls.bank, type, title: cls.title || undefined, lang: cls.lang, industry: b.industry, category: b.category, subcategory: b.subcategory, domain: cls.domain || null, status, authorId: meId, created: TODAY, updated: TODAY, notes: cls.notes || undefined, versions: [v], review: [], usage: [] };
    return status === 'In Review' ? { ...q, review: [event(q, 'Submitted')] } : q;
  };
  const save = (status: 'Draft' | 'In Review') => {
    const q = build(status);
    setQuestions((xs) => (ex ? xs.map((x) => (x.id === ex.id ? q : x)) : [q, ...xs]));
    const nv = cur(q).v;
    logQ({ kind: status === 'In Review' ? 'submitted' : ex ? 'updated' : 'created', text: status === 'In Review' ? `submitted ${q.id} for review` : ex ? `edited ${q.id}${newVersion ? ` (new version ${nv})` : ''}` : `created draft ${q.id}`, ref: q.id });
    toast({ tone: 'success', title: status === 'In Review' ? `${q.id} submitted for review (simulated)` : newVersion ? `Draft version ${nv} of ${q.id} saved (simulated)` : `Draft ${q.id} saved (simulated)`, body: PROTO_Q });
    go({ page: 'qm', view: 'question', id: q.id });
  };
  const onDraft = () => { setTried('draft'); if (Object.keys(errsDraft).length) return; save('Draft'); };
  const onSubmit = () => { setTried('submit'); if (Object.keys(errsFull).length) return; setConfirmSubmit(true); };
  const T = qtype(type);
  const domains = TAX.filter((t) => t.kind === 'domain' && (bank?.domains.includes(t.id) || t.parentId === bank?.subcategory));
  const nErr = Object.keys(e).length;
  return (
    <QGate need={need} what={mode === 'create' ? 'create questions' : 'edit questions'}>
      <div>
        <div className="sticky top-0 z-20 -mx-4 mb-5 border-b border-line bg-app/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 lg:-mx-8 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <button onClick={() => go(ex ? { page: 'qm', view: 'question', id: ex.id } : { page: 'qm', view: 'new', filter: route.filter?.bank ? { bank: route.filter.bank } : undefined })} className={cx('inline-flex items-center gap-1 text-[13px] text-ink-3 hover:text-ink cursor-pointer', focusRing)}><Icon name="arrow-left" size={13} />{ex ? ex.id : 'Change type'}</button>
              <h1 className="flex flex-wrap items-center gap-2 text-h2 font-semibold">{ex ? `Edit ${ex.id}` : `New ${T.short.toLowerCase()} question`}<span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-2"><Icon name={T.icon as IconName} size={12} />{T.short}</span></h1>
            </div>
            <div className="flex flex-wrap gap-2"><Button variant="outline" leftIcon="eye" onClick={() => setPreview(true)}>Preview</Button><Button variant="outline" leftIcon="file" onClick={onDraft}>Save as draft</Button><Button leftIcon="arrow-right" onClick={onSubmit}>Submit for review</Button></div>
          </div>
        </div>
        {ex && exV && <div className="mb-5 space-y-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card border border-line bg-surface px-4 py-3 text-[13px] shadow-card"><span>Current version <b className="font-mono">v{exV.v}</b></span><span className="flex items-center gap-1.5">Status <QBadge s={ex.status} /></span><span>Author <b>{personName(ex.authorId)}</b></span><span>Last modified <b>{fmtD(ex.updated)}</b></span></div>
          {newVersion ? <Alert tone="warning" title={`Saving creates version ${exV.v + 1}`}>Version {exV.v} is {exV.status.toLowerCase()} and stays unchanged in history. Your edits become draft v{exV.v + 1}, which needs review before it can replace v{exV.v} anywhere.</Alert>
            : <Alert tone="info" title={`Editing draft v${exV.v}`}>Drafts are updated in place until they’re submitted. Reviewed versions are never overwritten.</Alert>}
          {ex.status === 'Changes Requested' && <Alert tone="warning" title="Reviewer requested changes">{ex.review.find((r) => r.kind === 'Changes requested')?.note}</Alert>}
          <UsageWarning q={ex} />
        </div>}
        {nErr > 0 && <div className="mb-4"><Alert tone="error" title={tried === 'submit' ? `${nErr} item${nErr > 1 ? 's' : ''} to fix before submitting` : 'Add the essentials to save a draft'}>{Object.values(e).join(' ')}</Alert></div>}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5">
            <Panel title={type === 'scenario' ? 'Scenario' : type === 'essay' ? 'Essay prompt' : type === 'match' || type === 'order' ? 'Instruction' : 'Question'}><div className="space-y-4">
              {type === 'scenario' && <><Field label="Scenario title" htmlFor="ed-sc-title" required error={e.text}><TextInput id="ed-sc-title" value={c.scenario?.title ?? ''} invalid={!!e.text} onChange={(ev) => set({ scenario: { ...(c.scenario ?? { body: '', info: '' }), title: ev.target.value } })} placeholder="e.g. Exposed storage bucket" /></Field>
                <Field label="Scenario description" htmlFor="ed-sc-body" required error={e.scenario}><RichText id="ed-sc-body" rows={5} invalid={!!e.scenario} value={c.scenario?.body ?? ''} onChange={(v) => set({ scenario: { ...(c.scenario ?? { title: '', info: '' }), body: v } })} placeholder="Describe the situation the candidate must analyse." /></Field></>}
              <Field label={type === 'scenario' ? 'Prompt shown above the sub-questions' : type === 'essay' ? 'Prompt' : type === 'match' || type === 'order' ? 'Instruction' : 'Question text'} htmlFor="ed-text" required={type !== 'scenario'} error={type === 'scenario' ? undefined : e.text}>
                <RichText id="ed-text" rows={type === 'essay' ? 5 : 3} invalid={type !== 'scenario' && !!e.text} value={c.text} onChange={(v) => set({ text: v })} placeholder={type === 'fib' ? 'Type the sentence and insert a blank where the answer goes.' : T.example}
                  extra={type === 'fib' ? <button type="button" onClick={() => { const n = blankCount(c.text) + 1; set({ text: `${c.text}${c.text && !c.text.endsWith(' ') ? ' ' : ''}[blank${n}]`, blanks: [...(c.blanks ?? []), { id: `blank${n}`, answers: [] }] }); }} className={cx('ms-1 inline-flex h-8 items-center gap-1 rounded-md bg-brand-50 px-2 text-[12px] font-semibold text-brand-dark hover:bg-brand-100 cursor-pointer', focusRing)}><Icon name="plus" size={13} />Insert blank</button> : undefined} />
              </Field>
              <Field label="Title" htmlFor="ed-title" optional hint="Internal label to find the question quickly. Not shown to candidates."><TextInput id="ed-title" value={cls.title} maxLength={80} onChange={(ev) => setCls({ ...cls, title: ev.target.value })} /></Field>
            </div></Panel>
            <TypeSection type={type} c={c} set={set} e={e} />
            <Panel title="Explanation and references"><div className="space-y-4">
              <Field label="Explanation" htmlFor="ed-expl" optional hint="Shown to candidates after the exam when results are released."><RichText id="ed-expl" rows={3} value={c.explanation} onChange={(v) => set({ explanation: v })} placeholder="Why the correct answer is correct, and why the others aren’t." /></Field>
              <Field label="References" htmlFor="ed-ref" optional><ListInput id="ed-ref" value={c.references} onChange={(v) => set({ references: v })} placeholder="e.g. NIST SP 800-53 Rev. 5, AC-6" /></Field>
            </div></Panel>
            {newVersion && <Panel title="Change summary"><Field label="What changed in this version?" htmlFor="ed-sum" required error={e.summary}><Textarea id="ed-sum" rows={2} value={summary} onChange={(ev) => setSummary(ev.target.value)} placeholder="e.g. Reworded option C and added a reference" /></Field></Panel>}
          </div>
          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            <Panel title="Classification"><div className="space-y-3">
              <Field label="Bank" htmlFor="ed-bank" required error={e.bank}><Select id="ed-bank" value={cls.bank} invalid={!!e.bank} onChange={(v) => { setCls({ ...cls, bank: v, domain: bankById(v)?.domains[0] ?? '' }); if (!m.subject) setM({ ...m, subject: bankById(v)?.subjects[0] ?? '' }); }} options={banks.filter((b) => b.status === 'Active').map((b) => ({ value: b.id, label: b.name }))} /></Field>
              {bank && <dl className="rounded-control bg-surface-2 p-2.5 text-[12px] text-ink-2"><div className="flex justify-between gap-2"><dt className="text-ink-3">Industry</dt><dd className="text-end">{taxName(bank.industry)}</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Category</dt><dd className="text-end">{taxName(bank.category)}</dd></div><div className="flex justify-between gap-2"><dt className="text-ink-3">Subcategory</dt><dd className="text-end">{taxName(bank.subcategory)}</dd></div><p className="mt-1 text-[11px] text-ink-3">Inherited from the bank (VCS taxonomy).</p></dl>}
              <Field label="Certification domain" htmlFor="ed-dom" optional><Select id="ed-dom" value={cls.domain} onChange={(v) => setCls({ ...cls, domain: v })} disabled={!domains.length} placeholder={domains.length ? 'Select…' : 'None for this bank'} options={domains.map((d) => ({ value: d.id, label: d.name }))} /></Field>
              <Field label="Subject" htmlFor="ed-subj" required error={e.subject}><Select id="ed-subj" value={m.subject} invalid={!!e.subject} onChange={(v) => setM({ ...m, subject: v })} options={(bank?.subjects ?? []).map((s) => ({ value: s, label: s }))} /></Field>
              <Field label="Topic" htmlFor="ed-topic" required error={e.topic}><TextInput id="ed-topic" value={m.topic} invalid={!!e.topic} onChange={(ev) => setM({ ...m, topic: ev.target.value })} placeholder="e.g. Least privilege" /></Field>
              <Field label="Language" htmlFor="ed-lang"><Select id="ed-lang" value={cls.lang} onChange={(v) => setCls({ ...cls, lang: v })} options={['English', 'French', 'Spanish', 'German'].map((l) => ({ value: l, label: l }))} /></Field>
            </div></Panel>
            <Panel title="Scoring"><div className="space-y-3">
              <Field label="Difficulty" htmlFor="ed-diff"><div role="radiogroup" aria-label="Difficulty" className="grid grid-cols-3 gap-1 rounded-control border border-line p-0.5">{(['Easy', 'Medium', 'Hard'] as Difficulty[]).map((d) => <button key={d} type="button" role="radio" aria-checked={m.difficulty === d} onClick={() => setM({ ...m, difficulty: d })} className={cx('h-8 rounded-[6px] text-[13px] font-medium cursor-pointer', focusRing, m.difficulty === d ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{d}</button>)}</div></Field>
              <div className="grid grid-cols-2 items-end gap-3"><Field label="Marks" htmlFor="ed-marks" required error={e.marks}><TextInput id="ed-marks" type="number" min={0.5} step={0.5} value={m.marks} onChange={(ev) => setM({ ...m, marks: Number(ev.target.value) })} /></Field>
                <Field label="Negative marks" htmlFor="ed-neg" optional error={e.negative}><TextInput id="ed-neg" type="number" min={0} step={0.25} value={m.negative} disabled={!T.auto} onChange={(ev) => setM({ ...m, negative: Number(ev.target.value) })} /></Field></div>
              <Field label="Estimated time (seconds)" htmlFor="ed-time" required error={e.time}><TextInput id="ed-time" type="number" min={10} step={5} value={m.time} onChange={(ev) => setM({ ...m, time: Number(ev.target.value) })} /></Field>
              <Field label="Tags" htmlFor="ed-tags" optional><TagInput id="ed-tags" value={m.tags} onChange={(v) => setM({ ...m, tags: v })} /></Field>
            </div></Panel>
            <Panel title="Internal notes"><Textarea aria-label="Internal notes" rows={3} value={cls.notes} onChange={(ev) => setCls({ ...cls, notes: ev.target.value })} placeholder="Visible to your team and reviewers only." /></Panel>
          </aside>
        </div>
        <Modal open={preview} onClose={() => setPreview(false)} size="lg" title="Candidate preview" description="How the question looks to a candidate. Preview only — not the exam interface." footer={<Button variant="outline" onClick={() => setPreview(false)}>Back to editing</Button>}>
          <PreviewPanel type={type} content={c} meta={m} title={cls.title || T.label} defaultShow />
        </Modal>
        <Modal open={confirmSubmit} onClose={() => setConfirmSubmit(false)} title="Submit for review?" icon="arrow-right" footer={<><Button variant="outline" onClick={() => setConfirmSubmit(false)}>Keep editing</Button><Button onClick={() => { setConfirmSubmit(false); save('In Review'); }}>Submit</Button></>}>
          <ul className="list-disc space-y-1 ps-5 text-[14px] text-ink-2"><li>The question is locked while a reviewer checks it.</li><li>Another member with “Approve questions” must review it — {can.approve ? 'you can’t approve your own question.' : 'your role can’t approve questions.'}</li>{newVersion && exV && <li>v{exV.v} stays {exV.status.toLowerCase()} until v{exV.v + 1} is approved.</li>}<li>{PROTO_Q}</li></ul>
        </Modal>
      </div>
    </QGate>
  );
}

/* ---------------- 19 · candidate preview page ---------------- */
export function PreviewPage({ id }: { id?: string }) {
  const { questions, allQuestions, go, route } = useQm();
  const x = id ? questions.find((q) => q.id === id) : undefined;
  const samples = QTYPES.map((t) => allQuestions.find((q) => q.type === t.id && q.orgId === 'ORG-2001' && q.status !== 'Archived') ?? allQuestions.find((q) => q.type === t.id)).filter((q) => !!q);
  const [t, setT] = useState<QType>((route.filter?.type as QType) ?? x?.type ?? 'mcq');
  const [vi, setVi] = useState(x ? cur(x).v : 0);
  const [show, setShow] = useState(route.filter?.answers === '1');
  const q = x ?? samples.find((s) => s.type === t) ?? samples[0];
  if (!q) return <div><PageHead title="Question preview" description="Candidate-facing view of a question." back={{ label: 'All questions', onClick: () => go({ page: 'qm', view: 'questions' }) }} /><EmptyState icon="file" title="No questions to preview" body="Create a question first, then preview it here." /></div>;
  const v = (x && x.versions.find((y) => y.v === vi)) || cur(q);
  return (
    <div>
      <PageHead title="Question preview" description="Candidate-facing view of a question. Preview only — this is not the examination interface." back={x ? { label: x.id, onClick: () => go({ page: 'qm', view: 'question', id: x.id }) } : { label: 'All questions', onClick: () => go({ page: 'qm', view: 'questions' }) }} />
      <div className="mb-4 flex flex-col gap-3 rounded-card border border-line bg-surface p-3 shadow-card md:flex-row md:items-center md:justify-between">
        {x ? <div className="flex flex-wrap items-center gap-2 text-[13px]"><span className="font-mono">{x.id}</span><TypeTag t={x.type} /><label className="flex items-center gap-1.5">Version<select aria-label="Version" value={v.v} onChange={(e) => setVi(Number(e.target.value))} className={cx('h-8 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}>{x.versions.map((y) => <option key={y.v} value={y.v}>v{y.v} · {y.status}</option>)}</select></label></div>
          : <div role="tablist" aria-label="Question type" className="flex flex-wrap gap-1">{QTYPES.map((y) => <button key={y.id} role="tab" aria-selected={t === y.id} onClick={() => setT(y.id)} className={cx('inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[12px] font-medium cursor-pointer', focusRing, t === y.id ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}><Icon name={y.icon as IconName} size={13} />{y.short}</button>)}</div>}
        <Checkbox checked={show} onChange={setShow} label="Show answer and explanation" />
      </div>
      <div className="rounded-card border border-line bg-surface shadow-card">
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5 text-[12px] text-ink-3"><span>Question 1 of 1 · sample layout</span><span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />No timer in preview</span></div>
        <div className="p-5 sm:p-8"><QuestionView key={`${q.id}-${v.v}`} type={q.type} content={v.content} meta={v.meta} show={show} /></div>
      </div>
      {!x && <p className="mt-3 text-[13px] text-ink-3">Showing sample question {q.id}. <button onClick={() => go({ page: 'qm', view: 'question', id: q.id })} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Open details</button></p>}
    </div>
  );
}
export { liveVersion };
