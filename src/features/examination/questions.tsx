/* VCS · M13 · Response controls for the nine Milestone 8 question types. No answer key or explanation is rendered here. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { cx, focusRing } from '@/components/ui';
import { FormattedText } from '@/components/ui/formattedText';
import type { Q, Resp } from '@/data/domain/examProfiles';

type P = { q: Q; value: Resp | undefined; onChange: (r: Resp) => void; disabled: boolean };
const optCls = (on: boolean, disabled: boolean) => cx('flex min-h-[52px] w-full items-start gap-3 rounded-control border px-4 py-3 text-start text-[15px] leading-6 transition-colors', disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer hover:border-brand-200', on ? 'border-brand bg-brand-50' : 'border-line bg-surface');
const L = (i: number) => String.fromCharCode(65 + i);

function Choice({ q, value, onChange, disabled }: P) {
  return (
    <fieldset disabled={disabled}><legend className="sr-only">Choose one answer</legend>
      <div className="space-y-2">{(q.options ?? []).map((o, i) => { const on = value === i; return (
        <label key={o} className={cx(optCls(on, disabled), 'focus-within:ring-2 focus-within:ring-brand/40')}>
          <input type="radio" name={`q${q.n}`} className="sr-only" checked={on} onChange={() => onChange(i)} />
          <span aria-hidden="true" className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-semibold', on ? 'border-brand-dark bg-brand-dark text-white' : 'border-line text-ink-3')}>{on ? <Icon name="check" size={13} /> : L(i)}</span>
          <span className="min-w-0 flex-1"><span className="sr-only">Option {L(i)}: </span>{o}</span>
        </label>); })}</div>
    </fieldset>
  );
}
function Multi({ q, value, onChange, disabled }: P) {
  const sel = (Array.isArray(value) ? value : []) as number[]; const max = q.select;
  return (
    <fieldset disabled={disabled}><legend className="mb-2 text-[13px] font-medium text-ink-2">{max ? `Select ${max} answers.` : 'Select all answers that apply. More than one may be correct.'} <span className="text-ink-3">({sel.length} selected)</span></legend>
      <div className="space-y-2">{(q.options ?? []).map((o, i) => { const on = sel.includes(i); const full = !!max && sel.length >= max && !on; return (
        <label key={o} className={cx(optCls(on, disabled || full), 'focus-within:ring-2 focus-within:ring-brand/40')}>
          <input type="checkbox" className="sr-only" checked={on} disabled={full} onChange={() => onChange(on ? sel.filter((x) => x !== i) : [...sel, i].sort())} />
          <span aria-hidden="true" className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border-2', on ? 'border-brand-dark bg-brand-dark text-white' : 'border-line')}>{on && <Icon name="check" size={13} />}</span>
          <span className="min-w-0 flex-1"><span className="sr-only">Option {L(i)}: </span>{o}</span>
        </label>); })}</div>
      {max && sel.length >= max && <p className="mt-2 text-[12px] text-ink-3">You’ve selected {max}. Clear one to choose a different option.</p>}
    </fieldset>
  );
}
function TrueFalse({ q, value, onChange, disabled }: P) {
  return (
    <fieldset disabled={disabled}><legend className="sr-only">True or false</legend>
      <div className="space-y-2">{[true, false].map((v) => { const on = value === v; return (
        <label key={String(v)} className={cx(optCls(on, disabled), 'items-center font-medium focus-within:ring-2 focus-within:ring-brand/40')}>
          <input type="radio" name={`q${q.n}`} className="sr-only" checked={on} onChange={() => onChange(v)} />
          <Icon name={v ? 'check-circle' : 'x-circle'} size={18} className={on ? 'text-brand-dark' : 'text-ink-3'} />{v ? 'True' : 'False'}
        </label>); })}</div>
    </fieldset>
  );
}
function Blanks({ q, value, onChange, disabled }: P) {
  const vals = (Array.isArray(value) ? value : (q.blanks ?? []).map(() => '')) as string[];
  return (
    <div className="space-y-3 text-[16px] leading-9">{(q.blanks ?? []).map((b, i) => (
      <p key={i}>{b.before}{' '}<label className="sr-only" htmlFor={`b${q.n}-${i}`}>Blank {i + 1}</label>
        <input id={`b${q.n}-${i}`} disabled={disabled} value={vals[i] ?? ''} autoComplete="off" spellCheck={false} onChange={(e) => onChange(vals.map((x, j) => (j === i ? e.target.value : x ?? '')))} className={cx('mx-1 inline-block w-40 rounded-control border border-line bg-surface px-2 py-0.5 text-[15px] leading-7 disabled:bg-surface-2', focusRing)} placeholder={`Blank ${i + 1}`} />
        {' '}{b.after}</p>))}
      <p className="text-[12px] leading-5 text-ink-3">Spelling matters. Capital letters don’t.</p>
    </div>
  );
}
function TextAnswer({ q, value, onChange, disabled, essay }: P & { essay?: boolean }) {
  const v = typeof value === 'string' ? value : ''; const words = v.trim() ? v.trim().split(/\s+/).length : 0;
  const over = essay ? !!q.words && words > q.words : !!q.chars && v.length > q.chars;
  const [fmt, setFmt] = useState<string[]>([]);
  return (
    <div>
      {essay && <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1 rounded-t-control border border-b-0 border-line bg-surface-2 px-2 py-1">{[['B', 'Bold'], ['I', 'Italic'], ['•', 'Bulleted list']].map(([k, l]) => <button key={k} type="button" aria-pressed={fmt.includes(k)} aria-label={l} disabled={disabled} onClick={() => setFmt((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))} className={cx('h-8 min-w-8 rounded px-2 text-[13px] font-semibold cursor-pointer', focusRing, fmt.includes(k) ? 'bg-brand-50 text-brand-dark' : 'text-ink-2 hover:bg-surface')}>{k}</button>)}<span className="ms-auto self-center text-[11px] text-ink-3">Plain-text editor in the prototype</span></div>}
      <label htmlFor={`t${q.n}`} className="sr-only">Your answer</label>
      <textarea id={`t${q.n}`} disabled={disabled} value={v} rows={essay ? 12 : 4} onChange={(e) => onChange(e.target.value)}
        className={cx('w-full resize-y border border-line bg-surface px-3 py-2.5 text-[15px] leading-6 disabled:bg-surface-2', essay ? 'rounded-b-control' : 'rounded-control', fmt.includes('B') && 'font-semibold', fmt.includes('I') && 'italic', focusRing)} placeholder={essay ? 'Write your answer here…' : 'Type your answer…'} />
      <p className={cx('mt-1 flex justify-between text-[12px]', over ? 'text-warning-700' : 'text-ink-3')} aria-live="polite"><span>{essay ? `${words} word${words === 1 ? '' : 's'}${q.words ? ` · guidance up to ${q.words}` : ''}` : `${v.length} characters${q.chars ? ` · guidance up to ${q.chars}` : ''}`}</span>{over && <span>Over the guidance — you can still submit.</span>}</p>
    </div>
  );
}
function Matching({ q, value, onChange, disabled }: P) {
  const m = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
  const set = (left: string, right: string) => { const nx: Record<string, string> = {}; Object.entries(m).forEach(([k, v]) => { if (k !== left && v !== right) nx[k] = v; }); if (right) nx[left] = right; onChange(nx); };
  return (
    <div className="space-y-3">
      <ul className="space-y-2">{(q.pairs ?? []).map((p, i) => { const cur = m[p.id] ?? ''; return (
        <li key={p.id} className="grid gap-2 rounded-control border border-line p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:items-center">
          <label htmlFor={`m${q.n}-${p.id}`} className="text-[15px] font-medium"><span className="me-2 text-ink-3">{i + 1}.</span>{p.left}</label>
          <select id={`m${q.n}-${p.id}`} disabled={disabled} value={cur} onChange={(e) => set(p.id, e.target.value)} className={cx('h-11 w-full min-w-0 rounded-control border bg-surface px-3 text-[14px] disabled:bg-surface-2', cur ? 'border-brand' : 'border-line', focusRing)}>
            <option value="">Choose a match…</option>
            {(q.rights ?? []).map((r) => { const usedBy = Object.entries(m).find(([k, v]) => v === r.id && k !== p.id); return <option key={r.id} value={r.id}>{r.text}{usedBy ? ' (used — selecting moves it here)' : ''}</option>; })}
          </select>
        </li>); })}</ul>
      <p className="text-[12px] text-ink-3">{Object.keys(m).length} of {(q.pairs ?? []).length} matched. Each description can be used once.</p>
    </div>
  );
}
function Ordering({ q, value, onChange, disabled }: P) {
  const base = q.order ?? []; const ids = (Array.isArray(value) && value.length === base.length ? value : base.map((x) => x.id)) as string[];
  const [drag, setDrag] = useState<string | null>(null); const [live, setLive] = useState('');
  const move = (from: number, to: number) => { if (to < 0 || to >= ids.length) return; const nx = [...ids]; const [x] = nx.splice(from, 1); nx.splice(to, 0, x); onChange(nx); setLive(`${base.find((b) => b.id === x)!.text} moved to position ${to + 1}.`); };
  return (
    <div>
      <ol className="space-y-2">{ids.map((id, i) => { const it = base.find((b) => b.id === id)!; return (
        <li key={id} draggable={!disabled} onDragStart={() => setDrag(id)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) move(ids.indexOf(drag), i); setDrag(null); }}
          className={cx('flex items-center gap-3 rounded-control border bg-surface px-3 py-2.5', drag === id ? 'border-brand opacity-60' : 'border-line', !disabled && 'cursor-grab')}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-dark">{i + 1}</span>
          <Icon name="more-v" size={16} className="hidden shrink-0 text-ink-3 sm:block" />
          <span className="min-w-0 flex-1 text-[15px]">{it.text}</span>
          <span className="flex shrink-0 gap-1"><button type="button" disabled={disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`Move “${it.text}” up`} className={cx('flex h-10 w-10 items-center justify-center rounded-control border border-line hover:bg-surface-2 disabled:opacity-40 cursor-pointer', focusRing)}><Icon name="arrow-up" size={16} /></button><button type="button" disabled={disabled || i === ids.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move “${it.text}” down`} className={cx('flex h-10 w-10 items-center justify-center rounded-control border border-line hover:bg-surface-2 disabled:opacity-40 cursor-pointer', focusRing)}><Icon name="arrow-down" size={16} /></button></span>
        </li>); })}</ol>
      <p className="sr-only" aria-live="polite">{live}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-3"><span>Drag items or use the arrow buttons. {Array.isArray(value) ? 'Your order is recorded.' : 'Not answered yet.'}</span>{!Array.isArray(value) && !disabled && <button type="button" onClick={() => onChange(ids)} className={cx('rounded-control border border-line px-2.5 py-1 text-[12px] font-medium text-ink-2 hover:bg-surface-2 cursor-pointer', focusRing)}>Keep this order as my answer</button>}</div>
    </div>
  );
}

/** Scenario text above its question, in the exam room and in the answer review. */
export function ScenarioBlock({ s, linked = [] }: { s: NonNullable<Q['scenario']>; linked?: number[] }) {
  return (
    <section aria-label="Scenario" className="mt-4 rounded-control border border-line bg-surface-2 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Scenario</p><h2 className="mt-1 text-[15px] font-semibold">{s.title}</h2>
      <FormattedText text={s.body} className="mt-2 text-[15px] leading-6 text-ink-2" />
      {s.info && <div className="mt-3 flex min-h-24 items-center justify-center rounded-control border border-dashed border-line bg-surface p-3 text-[12px] text-ink-3"><Icon name="file" size={15} className="me-1.5 shrink-0" />{s.info}</div>}
      {linked.length > 1 && <p className="mt-2 text-[12px] text-ink-3">Linked questions: {linked.join(', ')}</p>}
    </section>
  );
}

export function ResponseArea(p: P) {
  switch (p.q.type) {
    case 'mcq': case 'scenario': return <Choice {...p} />;
    case 'msq': return <Multi {...p} />;
    case 'tf': return <TrueFalse {...p} />;
    case 'fib': return <Blanks {...p} />;
    case 'short': return <TextAnswer {...p} />;
    case 'essay': return <TextAnswer {...p} essay />;
    case 'match': return <Matching {...p} />;
    case 'order': return <Ordering {...p} />;
  }
}
export const TYPE_LABEL: Record<Q['type'], string> = { mcq: 'Single choice', msq: 'Multiple select', tf: 'True / False', fib: 'Fill in the blank', short: 'Short answer', essay: 'Essay', scenario: 'Scenario', match: 'Matching', order: 'Ordering' };
