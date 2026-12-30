/* How long an examination from a template is, and how its questions are spread over the domains: the choices, and what the backend says about them. */
import { useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Checkbox, Field, MultiSelect, RadioGroup, TextInput } from '@/components/ui';
import { errorText, useDebounced } from '@/features/organization-members/api';
import { Panel } from '@/features/vendor/organization/kit';
import { num, plural, settingsBody, type Num, type SettingsForm } from '@/features/academy-exams/api';
import { Table, type Academy } from '@/features/academy-exams/common';

export type Format = 'full' | 'short' | 'domain';
export type Allocation = { format: Format; byDomain: boolean; unit: 'questions' | 'marks'; rows: Record<string, string>; planned: string; each: string; draw: boolean; banks: string[] };
export const emptyAllocation = (): Allocation => ({ format: 'full', byDomain: false, unit: 'questions', rows: {}, planned: '', each: '', draw: false, banks: [] });
type Basis = 'weights' | 'ranges' | 'counts';
/** What the backend makes of the choices. Nothing is created. */
export type Check = {
  valid: boolean; errors: string[]; missing: { key: string; label: string }[];
  settings: Partial<{ totalQuestions: number; totalMarks: Num; totalDurationMinutes: number }>;
  domains: { domain: string; questions: number | null; marks: number | null; eligible: number; missing: number }[];
  banks: { id: string; name: string; shared: boolean }[];
  suggestion: { basis: Basis; rows: { domain: string; questions: number }[] } | null;
};

export const usesDomains = (x: Allocation) => x.format === 'domain' || x.byDomain;
/** Only what has been entered: an empty field is not zero. */
export function choicesBody(x: Allocation, f: SettingsForm) {
  const all = settingsBody(f) as Record<string, unknown>;
  const entered = Object.entries(all).filter(([k, v]) => {
    if (v === null) return k === 'negativeMarkingFraction' || k === 'maxAttempts';
    if (['totalQuestions', 'totalMarks', 'totalDurationMinutes', 'passingThreshold'].includes(k)) return String(f[k as 'totalMarks']).trim() !== '';
    return true;
  });
  const settings: Record<string, unknown> = Object.fromEntries(entered);
  const rows = Object.entries(x.rows).filter(([, v]) => v.trim() !== '');
  if (usesDomains(x)) {
    delete settings.totalQuestions;
    if (x.planned.trim()) settings.totalQuestions = Number(x.planned);
    if (x.each.trim()) delete settings.totalMarks;
  }
  return {
    format: x.format, settings,
    ...(usesDomains(x) && rows.length ? { allocation: rows.map(([domain, v]) => ({ domain, [x.unit]: Number(v) })) } : {}),
    ...(usesDomains(x) && x.each.trim() ? { marksPerQuestion: Number(x.each) } : {}),
    ...(usesDomains(x) && x.draw && x.banks.length ? { drawFromBankIds: x.banks } : {}),
  };
}

/** Asks the backend shortly after each change; an answer to an earlier question is ignored. */
export function useCheck(a: Academy, body: object) {
  const wanted = useDebounced(JSON.stringify(body), 400);
  const latest = useRef(0);
  const [state, setState] = useState<{ of: string; check: Check | null; error: string }>({ of: '', check: null, error: '' });
  const { send, path } = a;
  useEffect(() => {
    const mine = (latest.current += 1);
    send<Check>('post', `${path}/examinations/from-template/plan`, JSON.parse(wanted))
      .then((check) => { if (mine === latest.current) setState({ of: wanted, check, error: '' }); }, (e) => { if (mine === latest.current) setState({ of: wanted, check: null, error: errorText(e) }); });
    return () => { latest.current += 1; };
  }, [send, path, wanted]);
  return { ...state, busy: state.of !== JSON.stringify(body) };
}

const BASIS: Record<Basis, string> = {
  weights: 'It follows the weights of the template.', ranges: 'The template gives ranges only, so it uses the middle of each. That is an estimate.', counts: 'It follows the numbers of questions in the template.',
};
export function FormatPanel({ x, set, domains, own }: { x: Allocation; set: (x: Allocation) => void; domains: string[]; own: boolean }) {
  return (
    <Panel title="What kind of examination?">
      <RadioGroup name="x-format" value={x.format} onChange={(v) => set({ ...x, format: v as Format })} options={[
        { value: 'full', label: 'Full examination', hint: `Uses the totals, time and sections of the ${own ? '' : 'official '}template.` },
        { value: 'short', label: 'Short examination', hint: 'Fewer questions, less time. You decide both; they are your Academy’s own values.' },
        { value: 'domain', label: 'By domain', hint: domains.length ? 'You choose the domains and how many questions or marks each one gets.' : 'This template doesn’t name any domains.', disabled: !domains.length },
      ]} />
      {x.format !== 'domain' && domains.length > 0 && <div className="mt-4 border-t border-line pt-4"><Checkbox checked={x.byDomain} onChange={(byDomain) => set({ ...x, byDomain })} label="Decide the number of questions for each domain" description="Gives one section for each domain instead of the template’s sections." /></div>}
    </Panel>
  );
}

export function AllocationPanel({ x, set, domains, check, busy, error }: { x: Allocation; set: (x: Allocation) => void; domains: string[]; check: Check | null; busy: boolean; error: string }) {
  const rowOf = (domain: string) => check?.domains.find((d) => d.domain === domain);
  const sum = (key: 'questions' | 'marks') => check?.domains.reduce((all, d) => all + Math.round((d[key] ?? 0) * 100), 0);
  const total = (key: 'questions' | 'marks') => { const s = sum(key); return s ? String(s / 100) : '—'; };
  const suggestion = check?.suggestion;
  return (
    <Panel title="Questions for each domain" pad={false}>
      <div className="space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Enter for each domain"><RadioGroup name="x-unit" inline value={x.unit} onChange={(v) => set({ ...x, unit: v as Allocation['unit'], rows: {} })} options={[{ value: 'questions', label: 'questions' }, { value: 'marks', label: 'marks' }]} /></Field>
          <Field label="Marks for each question" htmlFor="x-each" required={x.unit === 'marks'} optional={x.unit === 'questions'} hint={x.unit === 'questions' ? 'If empty, the total marks below are shared out.' : undefined}><TextInput id="x-each" type="number" min={0} step="0.5" value={x.each} onChange={(e) => set({ ...x, each: e.target.value })} /></Field>
          <Field label="Questions in total" htmlFor="x-planned" optional hint="If you enter it, the domains must add up to it."><TextInput id="x-planned" type="number" min={0} value={x.planned} onChange={(e) => set({ ...x, planned: e.target.value })} /></Field>
        </div>
        {x.unit === 'questions' && suggestion && <Alert tone="info" title="Suggested numbers" action={<Button size="sm" variant="outline" onClick={() => set({ ...x, rows: Object.fromEntries(suggestion.rows.filter((r) => r.questions > 0).map((r) => [r.domain, String(r.questions)])) })}>Fill in</Button>}>{BASIS[suggestion.basis]} It is a suggestion, not an official requirement. Check it and change what you need.</Alert>}
      </div>
      <Table busy={busy} head={['Domain', x.unit === 'questions' ? 'Questions' : 'Marks', x.unit === 'questions' ? 'Marks' : 'Questions', 'Can be used', 'Missing']}>
        {domains.map((domain) => { const r = rowOf(domain); const other = x.unit === 'questions' ? r?.marks : r?.questions; return (
          <tr key={domain}><td className="px-4 py-2.5 font-medium text-ink">{domain}</td>
            <td className="w-32 px-4"><TextInput aria-label={`${x.unit === 'questions' ? 'Questions' : 'Marks'} for ${domain}`} type="number" min={0} step={x.unit === 'marks' ? '0.5' : '1'} value={x.rows[domain] ?? ''} onChange={(e) => set({ ...x, rows: { ...x.rows, [domain]: e.target.value } })} /></td>
            <td className="px-4 tabular">{other ?? '—'}</td><td className="px-4 tabular">{r ? r.eligible : '—'}</td><td className="px-4">{r?.missing ? <Badge tone="error">{r.missing} missing</Badge> : r?.questions ? <Badge tone="success">None</Badge> : '—'}</td></tr>); })}
        <tr className="bg-surface-2 font-semibold text-ink"><td className="px-4 py-2.5">Total</td><td className="px-4 tabular">{total(x.unit)}</td><td className="px-4 tabular">{total(x.unit === 'questions' ? 'marks' : 'questions')}</td><td className="px-4" /><td className="px-4 tabular">{check?.domains.reduce((all, d) => all + d.missing, 0) || '—'}</td></tr>
      </Table>
      <div className="space-y-4 border-t border-line p-5">
        <p className="text-[13px] text-ink-3">“Can be used” counts published questions of your Academy and shared ones that have exactly this domain and a question type the template allows.{x.draw && x.banks.length > 0 && ' Only the chosen banks are counted.'}</p>
        <RadioGroup name="x-source" value={x.draw ? 'draw' : 'manual'} onChange={(v) => set({ ...x, draw: v === 'draw' })} options={[
          { value: 'manual', label: 'We choose the questions ourselves', hint: 'You add them to each section in the draft.' }, { value: 'draw', label: 'Draw them from question banks', hint: 'They are drawn for each domain when the examination is published.' }]} />
        {x.draw && <Field label="Question banks" htmlFor="x-banks" required error={x.banks.length ? undefined : 'Choose at least one question bank.'}><MultiSelect id="x-banks" value={x.banks} onChange={(banks) => set({ ...x, banks })} options={(check?.banks ?? []).map((b) => ({ value: b.id, label: `${b.name}${b.shared ? ' (shared)' : ''}` }))} /></Field>}
        {error && <Alert tone="error" title="Couldn’t check the numbers">{error}</Alert>}
      </div>
    </Panel>
  );
}

/** Before anything is saved: what the examination will be, and what is in the way. */
export function CheckPanel({ check, busy }: { check: Check | null; busy: boolean }) {
  if (!check) return null;
  const s = check.settings;
  const missing = check.domains.reduce((all, d) => all + d.missing, 0);
  return (
    <div aria-busy={busy} className={busy ? 'opacity-60' : undefined}>
      {check.valid
        ? <Alert tone="success" title="This can be created">{[plural(s.totalQuestions ?? 0, 'question'), `${num(s.totalMarks)} marks`, `${s.totalDurationMinutes} minutes`].join(', ')}.</Alert>
        : <Alert tone="warning" title={missing ? `${plural(missing, 'question')} missing` : 'Not complete yet'}><ul className="list-disc space-y-1 ps-5">{check.missing.length > 0 && <li>Still to enter: {check.missing.map((m) => m.label.toLowerCase()).join(', ')}.</li>}{check.errors.map((e) => <li key={e}>{e}</li>)}</ul></Alert>}
    </div>
  );
}
