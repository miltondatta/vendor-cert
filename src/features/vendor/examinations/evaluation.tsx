/* VCS · M9 · Evaluation and scoring: method overview (13), pass/fail (14), percentage (15), weighted (16), domain-based (17), scaled (18),
   rubric/manual (19), readiness (20), hybrid (21) and negative marking & partial credit (22). Score previews are illustrative calculations only. */
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Field, RadioGroup, Select, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { Panel } from '@/features/vendor/organization/kit';
import { liveVersion } from '@/data/domain/vendorQuestions';
import { EVAL_METHODS, READINESS_DISCLAIMER, ecur, type Config, type Evaluation, type Exam } from '@/data/domain/vendorExaminations';
import { Disclaimer, EditorFrame, evalErrors, totals, useEm, verOf } from '@/features/vendor/examinations/kit';
import { NumIn, Opt, TemplateNote, useSet } from '@/features/vendor/examinations/wizard';
import { templateLocks } from '@/services/examCreation/standardCreation';

const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const Errs = ({ c }: { c: Config }) => { const e = evalErrors(c); return e.length ? <Alert tone="error" title={`${e.length} evaluation issue${e.length === 1 ? '' : 's'}`}><ul className="list-disc ps-5">{e.map((x) => <li key={x}>{x}</li>)}</ul></Alert> : <Alert tone="success" title="Evaluation settings are valid" />; };
const Mini = ({ label, value, tone }: { label: string; value: ReactNode; tone?: 'ok' | 'bad' }) => <div className="rounded-control border border-line p-3"><p className="text-[12px] text-ink-3">{label}</p><p className={cx('text-[20px] font-semibold tabular', tone === 'ok' && 'text-success-700', tone === 'bad' && 'text-error')}>{value}</p></div>;
const SumBar = ({ parts }: { parts: { k: string; v: number }[] }) => { const tot = parts.reduce((a, b) => a + b.v, 0); const C = ['bg-brand', 'bg-info', 'bg-warning', 'bg-[#6A4CE2]', 'bg-ink-3']; return <div><div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`Weights total ${tot}%`}>{parts.map((p, i) => <span key={p.k} className={cx(C[i % C.length], 'h-full border-e-2 border-surface last:border-0')} style={{ width: `${Math.min(p.v, 100)}%` }} />)}</div><p className={cx('mt-1 text-[13px] font-medium tabular', tot === 100 ? 'text-success-700' : 'text-error')}>Total {tot}%{tot !== 100 && ` — must equal 100% (${tot > 100 ? `${tot - 100}% over` : `${100 - tot}% left`})`}</p></div>; };

/* ======================= 13 · Overview + dynamic method configuration (14–21) ======================= */
export function EvalStep({ e }: { e: Exam }) {
  const { can } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg; const ev = c.evaluation;
  const EV = (p: Partial<Evaluation>) => set((x) => ({ ...x, evaluation: { ...x.evaluation, ...p } }));
  const ro = !can.eval;
  return (
    <EditorFrame exam={e} sub="eval" title="Evaluation settings" description="Choose how candidates are scored. The configuration below changes with the method.">
      {ro && <div className="mb-4"><Alert tone="warning" title="View only">Your role doesn’t include “Manage evaluation settings”. An Exam Manager or administrator can change the method and thresholds.</Alert></div>}
      <fieldset disabled={ro} className="min-w-0">
        <div role="radiogroup" aria-label="Evaluation method" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{EVAL_METHODS.map((m) => { const on = ev.method === m.id; return (
          <button type="button" role="radio" aria-checked={on} key={m.id} onClick={() => EV({ method: m.id })} className={cx('flex flex-col rounded-card border p-3 text-start cursor-pointer disabled:cursor-not-allowed', focusRing, on ? 'border-brand bg-brand-50/50 ring-1 ring-brand' : 'border-line bg-surface hover:border-line-strong')}>
            <span className="flex items-center gap-2"><span className={cx('flex h-8 w-8 items-center justify-center rounded-control', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2')}><Icon name={m.icon as IconName} size={16} /></span><span className="text-[14px] font-medium">{m.label}</span>{on && <Icon name="check-circle" size={16} className="ms-auto text-brand" />}</span>
            <span className="mt-1.5 text-[12px] text-ink-2">{m.desc}</span><span className="mt-1 text-[11px] text-ink-3">Best for: {m.best}</span></button>); })}</div>
        <div className="mt-5">
          {templateLocks(c).structure && ['domain', 'weighted'].includes(ev.method) && <TemplateNote e={e}>Domain names and weights come from the template and can’t be edited. Pass thresholds are your own setting.</TemplateNote>}
          {ev.method === 'passfail' && <PassFail c={c} EV={EV} />}
          {ev.method === 'percent' && <Percent c={c} EV={EV} />}
          {ev.method === 'weighted' && <Weighted c={c} EV={EV} />}
          {ev.method === 'domain' && <DomainCfg c={c} EV={EV} />}
          {ev.method === 'scaled' && <Scaled c={c} EV={EV} />}
          {ev.method === 'rubric' && <RubricCfg c={c} EV={EV} />}
          {ev.method === 'readiness' && <Readiness c={c} EV={EV} />}
          {ev.method === 'hybrid' && <Hybrid c={c} EV={EV} />}
        </div>
      </fieldset>
      <div className="mt-4" aria-live="polite"><Errs c={c} /></div>
    </EditorFrame>
  );
}
type P = { c: Config; EV: (p: Partial<Evaluation>) => void };

/* 14 · Pass/Fail */
function PassFail({ c, EV }: P) {
  const ev = c.evaluation; const T = totals(c).marks;
  const [sample, setSample] = useState(Math.round(T * 0.72));
  const passMarks = Math.ceil((T * ev.passPct) / 100);
  const secPct = (id: string) => ev.sectionPass[id] ?? 0;
  const pass = sample >= passMarks && sample >= ev.minScore;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Panel title="Pass/Fail configuration">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Total marks" htmlFor="pf-t" hint="From the selected questions."><TextInput id="pf-t" value={String(T)} disabled readOnly /></Field>
          <Field label="Passing percentage" htmlFor="pf-p" required error={!(ev.passPct > 0 && ev.passPct <= 100) ? 'Enter a value from 1 to 100.' : undefined}><NumIn id="pf-p" value={ev.passPct} onChange={(v) => EV({ passPct: v })} suffix="%" invalid={!(ev.passPct > 0 && ev.passPct <= 100)} w="w-full" /></Field>
          <Field label="Passing marks" htmlFor="pf-m" hint="Linked to the percentage."><NumIn id="pf-m" value={passMarks} onChange={(v) => EV({ passPct: T ? Math.round((v / T) * 100) : 0 })} w="w-full" /></Field>
          <Field label="Minimum required score" htmlFor="pf-min" optional hint="An absolute floor in marks, in addition to the percentage."><NumIn id="pf-min" value={ev.minScore} onChange={(v) => EV({ minScore: v })} w="w-full" /></Field>
        </div>
        {c.sections.length > 1 && <><h3 className="mb-2 mt-5 text-[14px] font-semibold">Section-level pass requirements <span className="font-normal text-ink-3">optional</span></h3>
          <table className="w-full text-[14px]"><tbody>{c.sections.map((s) => <tr key={s.id} className="border-b border-line last:border-0"><td className="py-2">{s.name}</td><td className="py-2 text-end"><NumIn label={`${s.name} pass mark`} value={secPct(s.id)} onChange={(v) => EV({ sectionPass: { ...ev.sectionPass, [s.id]: v } })} suffix="%" w="ms-auto w-24" invalid={secPct(s.id) > 100} /></td><td className="py-2 ps-3 text-[12px] text-ink-3">{secPct(s.id) ? `Candidates must score at least ${secPct(s.id)}% here` : 'No requirement'}</td></tr>)}</tbody></table></>}
      </Panel>
      <Panel title="Score preview">
        <label htmlFor="pf-s" className="text-[13px] font-medium">Sample score: {sample} / {T} ({pctOf(sample, T)}%)</label>
        <input id="pf-s" type="range" min={0} max={T || 1} value={sample} onChange={(x) => setSample(Number(x.target.value))} className="mt-2 w-full accent-[var(--brand)]" />
        <div className="relative mt-1 h-2 rounded-full bg-surface-2"><span className="absolute inset-y-0 start-0 rounded-full bg-brand" style={{ width: `${pctOf(sample, T)}%` }} /><span className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ insetInlineStart: `${Math.min(ev.passPct, 100)}%` }} aria-hidden="true" /></div>
        <p className="mt-1 text-[12px] text-ink-3">Pass line at {passMarks} marks ({ev.passPct}%)</p>
        <div className={cx('mt-4 rounded-control p-4 text-center', pass ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700')}><Icon name={pass ? 'check-circle' : 'x-circle'} size={24} className="mx-auto" /><p className="mt-1 text-[18px] font-semibold">{pass ? 'Pass' : 'Not yet'}</p><p className="text-[12px]">Illustrative calculation</p></div>
      </Panel>
    </div>
  );
}

/* 15 · Percentage-based */
function Percent({ c, EV }: P) {
  const ev = c.evaluation; const T = totals(c).marks;
  const round = (x: number) => { const f = ev.decimals ? 10 : 1; return (ev.rounding === 'up' ? Math.ceil(x * f) : ev.rounding === 'down' ? Math.floor(x * f) : Math.round(x * f)) / f; };
  const grade = (p: number) => [...ev.grades].sort((a, b) => b.min - a.min).find((g) => p >= g.min)?.label ?? '—';
  const G = (id: string, p: Partial<Evaluation['grades'][number]>) => EV({ grades: ev.grades.map((g) => (g.id === id ? { ...g, ...p } : g)) });
  const samples = [...new Set([0.94, 0.81, 0.733, 0.698, 0.52].map((f) => Math.round(T * f * 2) / 2))];
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Panel title="Percentage-based configuration">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Total marks" htmlFor="pc-t"><TextInput id="pc-t" value={String(T)} disabled readOnly /></Field>
          <Field label="Pass threshold" htmlFor="pc-p" required error={!(ev.passPct > 0 && ev.passPct <= 100) ? 'Enter 1–100.' : undefined}><NumIn id="pc-p" value={ev.passPct} onChange={(v) => EV({ passPct: v })} suffix="%" w="w-full" invalid={!(ev.passPct > 0 && ev.passPct <= 100)} /></Field>
          <Field label="Rounding" htmlFor="pc-r"><Select id="pc-r" value={`${ev.rounding}-${ev.decimals}`} onChange={(v) => { const [r, d] = v.split('-'); EV({ rounding: r as Evaluation['rounding'], decimals: Number(d) as 0 | 1 }); }} options={[{ value: 'nearest-0', label: 'Nearest whole %' }, { value: 'nearest-1', label: 'Nearest 0.1%' }, { value: 'down-0', label: 'Round down' }, { value: 'up-0', label: 'Round up' }]} /></Field>
        </div>
        <p className="mt-3 text-[13px] text-ink-2">Percentage = marks scored ÷ {T} total marks × 100, then rounded.</p>
        <h3 className="mb-2 mt-5 text-[14px] font-semibold">Grade ranges</h3>
        <table className="w-full text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr><th className="py-1 text-start">Label</th><th className="py-1 text-end">From</th><th /></tr></thead><tbody>{ev.grades.map((g) => <tr key={g.id} className="border-t border-line"><td className="py-1.5 pe-2"><TextInput aria-label="Grade label" value={g.label} onChange={(x) => G(g.id, { label: x.target.value })} /></td><td className="py-1.5"><NumIn label={`${g.label} minimum score`} value={g.min} onChange={(v) => G(g.id, { min: v })} suffix="%" w="ms-auto w-24" /></td><td className="py-1.5 ps-2 text-end"><button type="button" aria-label={`Remove ${g.label}`} disabled={ev.grades.length < 2} onClick={() => EV({ grades: ev.grades.filter((x) => x.id !== g.id) })} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:text-error disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="trash" size={14} /></button></td></tr>)}</tbody></table>
        <Button className="mt-2" size="sm" variant="outline" leftIcon="plus" onClick={() => EV({ grades: [...ev.grades, { id: `g${Date.now() % 1000}`, label: 'New grade', min: 50 }] })}>Add grade</Button>
      </Panel>
      <Panel title="Sample score outcomes">
        <table className="w-full text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">Raw</th><th className="py-1.5 text-end">%</th><th className="py-1.5 text-start ps-3">Grade</th><th className="py-1.5 text-start">Result</th></tr></thead>
          <tbody>{samples.map((s) => { const p = round(pctOf(s, T)); return <tr key={s} className="border-b border-line last:border-0"><td className="py-2 tabular">{s}/{T}</td><td className="py-2 text-end tabular">{p}%</td><td className="py-2 ps-3">{grade(p)}</td><td className="py-2">{p >= ev.passPct ? <Badge tone="success">Pass</Badge> : <Badge tone="error">Not yet</Badge>}</td></tr>; })}</tbody></table>
        <p className="mt-2 text-[12px] text-ink-3">Illustrative calculations only.</p>
      </Panel>
    </div>
  );
}

/* 16 · Weighted */
function Weighted({ c, EV }: P) {
  const ev = c.evaluation;
  const parts = ev.weightBasis === 'section' ? c.sections.map((s) => ({ id: s.id, k: s.name, v: ev.sectionWeights[s.id] ?? 0 })) : ev.domains.map((d) => ({ id: d.id, k: d.name, v: ev.domainWeights[d.id] ?? 0 }));
  const locked = templateLocks(c).structure && ev.weightBasis === 'domain';
  const setW = (id: string, v: number) => (ev.weightBasis === 'section' ? EV({ sectionWeights: { ...ev.sectionWeights, [id]: v } }) : EV({ domainWeights: { ...ev.domainWeights, [id]: v } }));
  const even = () => { const n = parts.length; const base = Math.floor(100 / n); const w = Object.fromEntries(parts.map((p, i) => [p.id, base + (i < 100 - base * n ? 1 : 0)])); ev.weightBasis === 'section' ? EV({ sectionWeights: w }) : EV({ domainWeights: w }); };
  const sample = parts.map((p, i) => ({ ...p, score: [78, 64, 71, 82, 58][i % 5] }));
  const final = Math.round(sample.reduce((a, p) => a + (p.score * p.v) / 100, 0) * 10) / 10;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Weighted scoring configuration">
        <RadioGroup name="w-basis" inline value={ev.weightBasis} onChange={(v) => EV({ weightBasis: v as 'section' | 'domain' })} options={[{ value: 'section', label: 'Weight by section' }, { value: 'domain', label: 'Weight by domain' }]} />
        {ev.weightBasis === 'section' && c.sections.length < 2 && <p className="mt-2 text-[13px] text-warning-700">This examination has one section. Add sections in Exam structure, or weight by domain.</p>}
        <table className="mt-4 w-full text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">{ev.weightBasis === 'section' ? 'Section' : 'Domain'}</th><th className="py-1.5 text-end">Weight</th><th className="py-1.5 text-end">Section pass rule</th></tr></thead>
          <tbody>{parts.map((p) => <tr key={p.id} className="border-b border-line last:border-0"><td className="py-2">{p.k}</td><td className="py-2 text-end"><NumIn disabled={locked} label={`${p.k} weight`} value={p.v} onChange={(v) => setW(p.id, v)} suffix="%" w="ms-auto w-24" /></td><td className="py-2 text-end">{ev.weightBasis === 'section' ? <NumIn label={`${p.k} pass mark`} value={ev.sectionPass[p.id] ?? 0} onChange={(v) => EV({ sectionPass: { ...ev.sectionPass, [p.id]: v } })} suffix="%" w="ms-auto w-24" /> : <span className="text-[12px] text-ink-3">—</span>}</td></tr>)}</tbody></table>
        <div className="mt-4"><SumBar parts={parts} /></div>
        <div className="mt-3 flex flex-wrap items-end gap-4"><Button size="sm" variant="outline" disabled={locked} onClick={even}>Distribute evenly</Button><Field label="Overall pass threshold" htmlFor="w-pass"><NumIn id="w-pass" value={ev.passPct} onChange={(v) => EV({ passPct: v })} suffix="%" /></Field></div>
      </Panel>
      <Panel title="Sample calculation">
        <ul className="space-y-1.5 text-[13px]">{sample.map((p) => <li key={p.id} className="flex justify-between gap-2"><span>{p.k}: {p.score}% × {p.v}%</span><span className="tabular">{Math.round(p.score * p.v) / 100}</span></li>)}</ul>
        <p className="mt-3 border-t border-line pt-3 text-[14px] font-semibold">Weighted score {final}%</p>
        <p className="text-[12px] text-ink-3">{parts.reduce((a, b) => a + b.v, 0) === 100 ? (final >= ev.passPct ? 'Pass at the current threshold.' : 'Below the current threshold.') : 'Weights must total 100% before this result is meaningful.'}</p>
      </Panel>
    </div>
  );
}

/* 17 · Domain-based */
function DomainCfg({ c, EV }: P) {
  const { questions } = useEm();
  const ev = c.evaluation; const locked = templateLocks(c).structure;
  const subjects = [...new Set(c.items.map((i) => verOf(questions.find((q) => q.id === i.qid), i.v)?.meta.subject).filter(Boolean) as string[])];
  const D = (id: string, p: Partial<Evaluation['domains'][number]>) => EV({ domains: ev.domains.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const itemsOf = (d: Evaluation['domains'][number]) => c.items.filter((i) => d.subjects.includes(verOf(questions.find((q) => q.id === i.qid), i.v)?.meta.subject ?? ''));
  const unassigned = c.items.filter((i) => !ev.domains.some((d) => itemsOf(d).includes(i)));
  return (
    <Panel title="Domain-based scoring" actions={locked ? undefined : <Button size="sm" variant="outline" leftIcon="plus" onClick={() => EV({ domains: [...ev.domains, { id: `d${Date.now() % 1000}`, name: 'New domain', weight: 0, threshold: 60, subjects: [] }] })}>Add domain</Button>}>
      <p className="mb-3 text-[13px] text-ink-2">Each domain is scored separately. Map question subjects to domains; a candidate’s report shows a score per domain against its threshold.</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">Domain</th><th className="py-1.5 text-end">Weight</th><th className="py-1.5 text-end">Threshold</th><th className="py-1.5 text-start ps-4">Associated subjects</th><th className="py-1.5 text-end">Questions</th><th className="py-1.5 text-end">Max marks</th><th /></tr></thead>
        <tbody>{ev.domains.map((d) => { const its = itemsOf(d); return <tr key={d.id} className="border-b border-line align-top"><td className="py-2 pe-2"><TextInput aria-label="Domain name" disabled={locked} value={d.name} onChange={(x) => D(d.id, { name: x.target.value })} /></td><td className="py-2"><NumIn disabled={locked} label={`${d.name} weight`} value={d.weight} onChange={(v) => D(d.id, { weight: v })} suffix="%" w="ms-auto w-24" /></td><td className="py-2"><NumIn label={`${d.name} threshold`} value={d.threshold} onChange={(v) => D(d.id, { threshold: v })} suffix="%" w="ms-auto w-24" invalid={d.threshold > 100} /></td>
          <td className="py-2 ps-4"><div className="flex max-w-[280px] flex-wrap gap-1">{subjects.map((s) => { const on = d.subjects.includes(s); return <button type="button" key={s} aria-pressed={on} onClick={() => EV({ domains: ev.domains.map((x) => (x.id === d.id ? { ...x, subjects: on ? x.subjects.filter((y) => y !== s) : [...x.subjects, s] } : { ...x, subjects: x.subjects.filter((y) => y !== s || on) })) })} className={cx('rounded-full border px-2 py-0.5 text-[11px] cursor-pointer', focusRing, on ? 'border-brand-dark bg-brand-dark text-white' : 'border-line text-ink-2')}>{s}</button>; })}{!subjects.length && <span className="text-[12px] text-ink-3">Select questions first</span>}</div></td>
          <td className="py-2 text-end tabular">{its.length}</td><td className="py-2 text-end tabular">{its.reduce((a, b) => a + b.marks, 0)}</td><td className="py-2 ps-2 text-end"><button type="button" aria-label={`Remove ${d.name}`} disabled={locked || ev.domains.length < 2} onClick={() => EV({ domains: ev.domains.filter((x) => x.id !== d.id) })} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:text-error disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="trash" size={14} /></button></td></tr>; })}</tbody></table></div>
      <div className="mt-4"><SumBar parts={ev.domains.map((d) => ({ k: d.name, v: d.weight }))} /></div>
      {unassigned.length > 0 && <p className="mt-2 text-[13px] text-warning-700">{unassigned.length} selected question{unassigned.length === 1 ? ' isn’t' : 's aren’t'} mapped to a domain and will only count toward the overall score.</p>}
    </Panel>
  );
}

/* 18 · Scaled */
function Scaled({ c, EV }: P) {
  const ev = c.evaluation; const T = totals(c).marks;
  const conv = (raw: number) => { const p = T ? raw / T : 0; if (ev.scaleMethod === 'linear') return Math.round(ev.scaleMin + p * (ev.scaleMax - ev.scaleMin)); const bands = [[0.9, 1], [0.75, 0.85], [0.6, 0.7], [0.4, 0.5], [0, 0.2]]; const b = bands.find(([min]) => p >= min)!; return Math.round(ev.scaleMin + b[1] * (ev.scaleMax - ev.scaleMin)); };
  const raws = [T, Math.round(T * 0.85), Math.round(T * 0.7), Math.round(T * 0.55), Math.round(T * 0.3)];
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Scaled scoring configuration">
        <Alert tone="info" title="Illustrative scale">Scaled scores here are a reporting convention for this practice exam. They are not equivalent to any official certification body’s scoring.</Alert>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Raw score" htmlFor="sc-raw" hint="Marks scored out of the exam total."><TextInput id="sc-raw" value={`0 – ${T}`} disabled readOnly /></Field>
          <Field label="Conversion method" htmlFor="sc-m"><Select id="sc-m" value={ev.scaleMethod} onChange={(v) => EV({ scaleMethod: v as 'linear' | 'banded' })} options={[{ value: 'linear', label: 'Linear (proportional)' }, { value: 'banded', label: 'Banded (fixed points per band)' }]} /></Field>
          <Field label="Scale minimum" htmlFor="sc-min"><NumIn id="sc-min" value={ev.scaleMin} onChange={(v) => EV({ scaleMin: v })} w="w-full" invalid={ev.scaleMin >= ev.scaleMax} /></Field>
          <Field label="Scale maximum" htmlFor="sc-max"><NumIn id="sc-max" value={ev.scaleMax} onChange={(v) => EV({ scaleMax: v })} w="w-full" invalid={ev.scaleMin >= ev.scaleMax} /></Field>
          <Field label="Passing scaled score" htmlFor="sc-p"><NumIn id="sc-p" value={ev.scalePass} onChange={(v) => EV({ scalePass: v })} w="w-full" invalid={!(ev.scalePass > ev.scaleMin && ev.scalePass <= ev.scaleMax)} /></Field>
          <Field label="Score interpretation" htmlFor="sc-n" className="md:col-span-2"><Textarea id="sc-n" rows={2} value={ev.scaleNote} onChange={(x) => EV({ scaleNote: x.target.value })} /></Field>
        </div>
      </Panel>
      <Panel title="Conversion examples">
        <table className="w-full text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">Raw</th><th className="py-1.5 text-end">Scaled</th><th className="py-1.5 text-start ps-3">Result</th></tr></thead><tbody>{raws.map((r) => { const s = conv(r); return <tr key={r} className="border-b border-line last:border-0"><td className="py-2 tabular">{r}/{T}</td><td className="py-2 text-end tabular">{s}</td><td className="py-2 ps-3">{s >= ev.scalePass ? <Badge tone="success">Pass</Badge> : <Badge tone="error">Not yet</Badge>}</td></tr>; })}</tbody></table>
        <p className="mt-2 text-[12px] text-ink-3">Illustrative examples only.</p>
      </Panel>
    </div>
  );
}

/* 19 · Rubric / manual */
function RubricCfg({ c, EV }: P) {
  const { questions } = useEm();
  const ev = c.evaluation;
  const R = (id: string, p: Partial<Evaluation['rubric'][number]>) => EV({ rubric: ev.rubric.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const manual = c.items.filter((i) => ['essay', 'short', 'scenario'].includes(questions.find((q) => q.id === i.qid)?.type ?? ''));
  const levels = ev.rubricScale === 4 ? ['Insufficient', 'Developing', 'Proficient', 'Exemplary'] : ev.rubricScale === 5 ? ['1', '2', '3', '4', '5'] : ['0–2', '3–4', '5–6', '7–8', '9–10'];
  return (
    <div className="space-y-4">
      <Panel title="Rubric / manual evaluation" actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => EV({ rubric: [...ev.rubric, { id: `r${Date.now() % 1000}`, criterion: '', desc: '', weight: 0 }] })}>Add criterion</Button>}>
        <p className="mb-3 text-[13px] text-ink-2">{manual.length} selected question{manual.length === 1 ? ' needs' : 's need'} manual evaluation (essay, short answer or scenario). Objective questions are still auto-marked.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-[14px]"><thead className="text-[12px] uppercase text-ink-3"><tr className="border-b border-line"><th className="py-1.5 text-start">Criterion</th><th className="py-1.5 text-start">Description</th><th className="py-1.5 text-end">Weight</th><th /></tr></thead>
          <tbody>{ev.rubric.map((r) => <tr key={r.id} className="border-b border-line"><td className="py-2 pe-2"><TextInput aria-label="Criterion" invalid={!r.criterion.trim()} value={r.criterion} onChange={(x) => R(r.id, { criterion: x.target.value })} /></td><td className="py-2 pe-2"><TextInput aria-label="Criterion description" value={r.desc} onChange={(x) => R(r.id, { desc: x.target.value })} /></td><td className="py-2"><NumIn label={`${r.desc} weight`} value={r.weight} onChange={(v) => R(r.id, { weight: v })} suffix="%" w="ms-auto w-24" /></td><td className="py-2 ps-2"><button type="button" aria-label={`Remove ${r.criterion || 'criterion'}`} disabled={ev.rubric.length < 2} onClick={() => EV({ rubric: ev.rubric.filter((x) => x.id !== r.id) })} className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-3 hover:text-error disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="trash" size={14} /></button></td></tr>)}</tbody></table></div>
        <div className="mt-3"><SumBar parts={ev.rubric.map((r) => ({ k: r.criterion, v: r.weight }))} /></div>
        <div className="mt-4 grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
          <Field label="Scoring scale" htmlFor="rb-s"><Select id="rb-s" value={String(ev.rubricScale)} onChange={(v) => EV({ rubricScale: Number(v) as 4 | 5 | 10 })} options={[{ value: '4', label: '4 levels' }, { value: '5', label: '1 – 5 points' }, { value: '10', label: '0 – 10 points' }]} /></Field>
          <Field label="Evaluator instructions" htmlFor="rb-i"><Textarea id="rb-i" rows={2} value={ev.evaluatorNote} onChange={(x) => EV({ evaluatorNote: x.target.value })} /></Field>
        </div>
      </Panel>
      <Panel title="Sample rubric" pad={false}>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-[13px]"><thead className="bg-surface-2 text-[12px] font-semibold text-ink-2"><tr><th className="px-4 py-2 text-start">Criterion (weight)</th>{levels.slice(-4).map((l) => <th key={l} className="px-3 py-2 text-start">{l}</th>)}</tr></thead>
          <tbody>{ev.rubric.map((r) => <tr key={r.id} className="border-t border-line align-top"><td className="px-4 py-2.5 font-medium">{r.criterion || 'Unnamed'} <span className="text-ink-3">({r.weight}%)</span></td>{['Misses most of the point', 'Partly addresses it', 'Addresses it accurately', 'Thorough and well justified'].map((d) => <td key={d} className="px-3 py-2.5 text-ink-2">{d}</td>)}</tr>)}</tbody></table></div>
      </Panel>
    </div>
  );
}

/* 20 · Readiness */
function Readiness({ c, EV }: P) {
  const ev = c.evaluation;
  const L = (id: string, p: Partial<Evaluation['levels'][number]>) => EV({ levels: ev.levels.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  const [sample, setSample] = useState(68);
  const lvl = ev.levels.find((l) => sample >= l.min);
  return (
    <div className="space-y-4">
      <div className="rounded-card border-2 border-info/40 bg-info-50 p-4"><p className="flex items-center gap-2 text-[14px] font-semibold text-info-700"><Icon name="info" size={16} />Disclaimer shown to candidates</p><p className="mt-1 text-[14px] text-ink">{READINESS_DISCLAIMER}</p></div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Readiness levels" actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => EV({ levels: [...ev.levels, { id: `l${Date.now() % 1000}`, label: 'New level', min: 0, feedback: '', recommendation: '' }] })}>Add level</Button>}>
          <div className="space-y-3">{ev.levels.map((l, i) => <div key={l.id} className="rounded-control border border-line p-3">
            <div className="grid gap-3 md:grid-cols-[1fr_140px_auto]"><Field label={`Level ${i + 1} label`} htmlFor={`rl-${l.id}`}><TextInput id={`rl-${l.id}`} invalid={!l.label.trim()} value={l.label} onChange={(x) => L(l.id, { label: x.target.value })} /></Field><Field label="Performance threshold" htmlFor={`rt-${l.id}`}><NumIn id={`rt-${l.id}`} value={l.min} onChange={(v) => L(l.id, { min: v })} suffix="%" w="w-full" invalid={i > 0 && l.min >= ev.levels[i - 1].min} /></Field><div className="flex items-end"><Button size="sm" variant="ghost" leftIcon="trash" disabled={ev.levels.length < 2} onClick={() => EV({ levels: ev.levels.filter((x) => x.id !== l.id) })}>Remove</Button></div></div>
            <div className="mt-2 grid gap-3 md:grid-cols-2"><Field label="Feedback label" htmlFor={`rf-${l.id}`}><TextInput id={`rf-${l.id}`} value={l.feedback} onChange={(x) => L(l.id, { feedback: x.target.value })} /></Field><Field label="Recommendation" htmlFor={`rr-${l.id}`}><TextInput id={`rr-${l.id}`} value={l.recommendation} onChange={(x) => L(l.id, { recommendation: x.target.value })} /></Field></div>
          </div>)}</div>
          <Opt title="Domain performance requirement" desc="To reach the top level, every domain must also meet this score."><NumIn label="Domain performance requirement percentage" value={ev.domainReq} onChange={(v) => EV({ domainReq: v })} suffix="%" /></Opt>
        </Panel>
        <Panel title="Feedback preview">
          <label htmlFor="rd-s" className="text-[13px] font-medium">Sample overall score: {sample}%</label>
          <input id="rd-s" type="range" min={0} max={100} value={sample} onChange={(x) => setSample(Number(x.target.value))} className="mt-2 w-full accent-[var(--brand)]" />
          <div className="mt-3 rounded-control bg-brand-50 p-4"><p className="text-[12px] uppercase tracking-wide text-brand-dark">Practice readiness indicator</p><p className="text-[20px] font-semibold">{lvl?.label ?? '—'}</p><p className="mt-1 text-[13px] text-ink-2">{lvl?.feedback}</p><p className="mt-2 text-[13px]">{lvl?.recommendation}</p></div>
          <p className="mt-3 text-[12px] text-ink-3">{READINESS_DISCLAIMER}</p>
        </Panel>
      </div>
    </div>
  );
}

/* 21 · Hybrid */
function Hybrid({ c, EV }: P) {
  const ev = c.evaluation; const h = ev.hybrid;
  const H = (p: Partial<typeof h>) => EV({ hybrid: { ...h, ...p } });
  const sample = { objective: 74, domain: 68, manual: 80 };
  const final = Math.round(((sample.objective * h.objective) + (sample.domain * h.domain) + (sample.manual * h.manual)) / 10) / 10;
  const Box = ({ icon, title, w, children }: { icon: IconName; title: string; w: ReactNode; children: ReactNode }) => <div className="flex-1 rounded-control border border-line bg-surface p-3"><p className="flex items-center gap-2 text-[14px] font-medium"><Icon name={icon} size={16} className="text-brand" />{title}</p><div className="mt-2">{w}</div><p className="mt-2 text-[12px] text-ink-3">{children}</p></div>;
  return (
    <div className="space-y-4">
      <Panel title="Hybrid evaluation">
        <p className="mb-3 text-[13px] text-ink-2">Combine several methods. Component weights must total 100%. The readiness indicator is added on top and doesn’t change the score.</p>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
          <Box icon="check-circle" title="Objective scoring" w={<NumIn label="Objective scoring percentage" value={h.objective} onChange={(v) => H({ objective: v })} suffix="%" w="w-full" />}>Auto-marked questions: multiple choice, true/false, matching, ordering, fill in the blank.</Box>
          <span className="self-center text-[20px] text-ink-3" aria-hidden="true">+</span>
          <Box icon="grid" title="Weighted domain scoring" w={<NumIn label="Weighted domain scoring percentage" value={h.domain} onChange={(v) => H({ domain: v })} suffix="%" w="w-full" />}>Domain scores using the domain weights below.</Box>
          <span className="self-center text-[20px] text-ink-3" aria-hidden="true">+</span>
          <Box icon="edit" title="Manual evaluation" w={<NumIn label="Manual evaluation percentage" value={h.manual} onChange={(v) => H({ manual: v })} suffix="%" w="w-full" />}>Essay and scenario answers marked with the rubric.</Box>
        </div>
        <div className="mt-4"><SumBar parts={[{ k: 'Objective', v: h.objective }, { k: 'Domain', v: h.domain }, { k: 'Manual', v: h.manual }]} /></div>
        <Opt title="Readiness indicator" desc="Show a readiness level next to the final score, with the readiness disclaimer."><Toggle checked={h.readiness} onChange={(v) => H({ readiness: v })} label={<span className="sr-only">Readiness indicator</span>} /></Opt>
        {h.readiness && <Disclaimer />}
      </Panel>
      <Panel title="How the final score is calculated (conceptual)">
        <p className="rounded-control bg-surface-2 p-3 font-mono text-[13px]">final = objective × {h.objective}% + domain × {h.domain}% + manual × {h.manual}%</p>
        <p className="mt-3 text-[14px]">Example: objective {sample.objective}%, domain {sample.domain}%, manual {sample.manual}% → <b>{final}%</b>{h.readiness ? ` · readiness “${ev.levels.find((l) => final >= l.min)?.label}”` : ''}</p>
        <p className="mt-1 text-[12px] text-ink-3">Results that include manual evaluation are released after evaluators finish marking. Illustrative calculation only.</p>
      </Panel>
    </div>
  );
}

/* ======================= 22 · Negative marking & partial credit ======================= */
export function ScoringStep({ e }: { e: Exam }) {
  const { can, questions } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg; const s = c.scoring;
  const S = (p: Partial<typeof s>) => set((x) => ({ ...x, scoring: { ...x.scoring, ...p } }));
  const msqCount = c.items.filter((i) => questions.find((q) => q.id === i.qid)?.type === 'msq').length;
  const exA = { correct: 30, wrong: 8, blank: 2 };
  const scoreA = Math.max(s.floorZero ? 0 : -Infinity, exA.correct - (s.negative ? exA.wrong * s.penalty : 0) - (s.unanswered === 'penalty' && s.negative ? exA.blank * s.penalty : 0));
  const msq = (picked: number, right: number, wrongPicked: number) => (s.msq === 'all-or-nothing' || !s.partial ? (picked === right && !wrongPicked ? 2 : 0) : s.msq === 'proportional' ? Math.max(0, Math.round(((picked - wrongPicked) / right) * 2 * 100) / 100) : Math.max(0, Math.round((picked * (2 / right) - wrongPicked * (2 / right)) * 100) / 100));
  return (
    <EditorFrame exam={e} sub="scoring" title="Negative marking and partial credit" description="How wrong, partly right and unanswered responses count.">
      {!can.eval && <div className="mb-4"><Alert tone="warning" title="View only">Your role doesn’t include “Manage evaluation settings”.</Alert></div>}
      <fieldset disabled={!can.eval} className="min-w-0">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel>
            <Opt title="Negative marking" desc="Deduct marks for incorrect answers on objective questions."><Toggle checked={s.negative} onChange={(v) => S({ negative: v })} label={<span className="sr-only">Negative marking</span>} /></Opt>
            <Opt title="Penalty per incorrect answer" desc="Marks deducted for each wrong answer (a fraction of a mark is allowed)."><NumIn label="Negative marking penalty in marks" value={s.penalty} step={0.05} onChange={(v) => S({ penalty: v })} suffix="marks" w="w-32" /></Opt>
            <Opt title="Partial credit" desc="Give partial marks where a question allows it (multiple select, matching, ordering)."><Toggle checked={s.partial} onChange={(v) => S({ partial: v })} label={<span className="sr-only">Partial credit</span>} /></Opt>
            <Opt title="Multiple-select scoring" desc={`${msqCount} multiple-select question${msqCount === 1 ? '' : 's'} in this exam.`}><Select value={s.msq} onChange={(v) => S({ msq: v as typeof s.msq })} disabled={!s.partial} options={[{ value: 'all-or-nothing', label: 'All or nothing' }, { value: 'proportional', label: 'Proportional (net correct)' }, { value: 'per-option', label: 'Per option (+ right, − wrong)' }]} /></Opt>
            <Opt title="Unanswered questions" desc="Usually scored zero. Penalizing blanks is uncommon and should be explained in the instructions."><Select value={s.unanswered} onChange={(v) => S({ unanswered: v as typeof s.unanswered })} options={[{ value: 'zero', label: 'Score zero' }, { value: 'penalty', label: 'Apply the penalty' }]} /></Opt>
            <Opt title="Minimum score boundary" desc="Never let a total score fall below zero."><Toggle checked={s.floorZero} onChange={(v) => S({ floorZero: v })} label={<span className="sr-only">Floor at zero</span>} /></Opt>
          </Panel>
          <Panel title="Sample calculations">
            <p className="text-[13px] font-medium">40 one-mark questions: {exA.correct} correct, {exA.wrong} wrong, {exA.blank} unanswered</p>
            <p className="mt-1 rounded-control bg-surface-2 p-2 font-mono text-[12px]">{exA.correct}{s.negative ? ` − ${exA.wrong}×${s.penalty}` : ''}{s.negative && s.unanswered === 'penalty' ? ` − ${exA.blank}×${s.penalty}` : ''} = <b>{Math.round(scoreA * 100) / 100}</b></p>
            <p className="mt-4 text-[13px] font-medium">Multiple select worth 2 marks, 3 correct options</p>
            <ul className="mt-1 space-y-1 text-[13px]">{([[3, 0, 'All 3 correct'], [2, 0, '2 correct, none wrong'], [2, 1, '2 correct, 1 wrong']] as [number, number, string][]).map(([p, w, l]) => <li key={l} className="flex justify-between"><span>{l}</span><span className="font-mono">{msq(p, 3, w)}</span></li>)}</ul>
            <p className="mt-3 text-[12px] text-ink-3">Illustrative calculations only.</p>
          </Panel>
        </div>
      </fieldset>
    </EditorFrame>
  );
}
export { liveVersion };
