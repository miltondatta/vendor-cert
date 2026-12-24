/* VCS · M8 · Question Management kit — context, permission rules (Milestone 7 RBAC), badges, the candidate-facing preview renderer and version helpers. */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, cx, focusRing, type Tone } from '@/components/ui';
import { FormattedText } from '@/components/ui/formattedText';
import { TabStrip } from '@/features/admin/core/kit';
import { useOrg, NoPermission, PageHead } from '@/features/vendor/organization/kit';
import { useQuestionUses } from '@/features/vendor/questions/usage';
import { NOW, QTYPES, TODAY, cur, liveVersion, personName, qtype, type Bank, type Content, type Difficulty, type ImportRec, type Meta, type QAct, type QStatus, type QType, type Question, type ReviewEvent, type VStatus, type Version } from '@/data/domain/vendorQuestions';

export type QmCtxT = {
  questions: Question[]; setQuestions: (f: (q: Question[]) => Question[]) => void;
  banks: Bank[]; setBanks: (f: (b: Bank[]) => Bank[]) => void;
  imports: ImportRec[]; setImports: (f: (i: ImportRec[]) => ImportRec[]) => void;
  qact: QAct[]; logQ: (a: Omit<QAct, 'id' | 'at' | 'orgId' | 'who'>) => void;
};
export const QmCtx = createContext<QmCtxT | null>(null);
export const PROTO_Q = 'Prototype — nothing was saved to VCS.';

/** Question Management view of the active organization + the signed-in member's permissions. */
export function useQm() {
  const o = useOrg();
  const q = useContext(QmCtx)!;
  const empty = o.dataMode === 'empty';
  const questions = empty ? [] : q.questions.filter((x) => x.orgId === o.org.id);
  const banks = q.banks.filter((b) => b.orgId === o.org.id);
  const imports = empty ? [] : q.imports.filter((i) => i.orgId === o.org.id);
  const meId = o.me.id;
  const can = {
    view: o.can('qb.view'), create: o.can('qb.create'), edit: o.can('qb.edit'), archive: o.can('qb.delete'), io: o.can('qb.io'), approve: o.can('qb.approve'),
    banks: o.can('qb.edit') && o.can('qb.create'),
  };
  /** Reviewing needs the approve permission AND not being the author (separation of duties). */
  const reviewBlock = (x: Question): string | null => (!can.approve ? `Your role (${o.myRole?.name ?? 'none'}) doesn’t include “Approve questions”.` : x.authorId === meId ? 'You wrote this question. Another reviewer must review it.' : null);
  const bankById = (id: string) => q.banks.find((b) => b.id === id);
  const update = (id: string, f: (x: Question) => Question) => q.setQuestions((xs) => xs.map((x) => (x.id === id ? { ...f(x), updated: TODAY } : x)));
  const event = (x: Question, kind: ReviewEvent['kind'], note?: string): ReviewEvent => ({ id: `RV-${Date.now() % 100000}${Math.floor(Math.random() * 90 + 10)}`, at: NOW, kind, by: meId, v: cur(x).v, note });
  return { ...o, ...q, questions, banks, imports, can, meId, reviewBlock, bankById, update, event, allQuestions: q.questions };
}

/** Editing an Approved/Published question appends a new Draft version; history is never overwritten. */
export function saveEdit(x: Question, content: Content, meta: Meta, meId: string, summary: string): Question {
  const c = cur(x);
  if (c.status === 'Approved' || c.status === 'Published' || c.status === 'Rejected') {
    const nv: Version = { v: c.v + 1, status: 'Draft', authorId: meId, created: TODAY, summary, content, meta };
    return { ...x, status: 'Draft', versions: [...x.versions, nv] };
  }
  return { ...x, versions: x.versions.map((v) => (v.v === c.v ? { ...v, content, meta, summary: summary || v.summary, created: TODAY } : v)) };
}
export function setCurStatus(x: Question, status: QStatus, extra: Partial<Version> = {}): Question {
  const c = cur(x);
  return { ...x, status, versions: x.versions.map((v) => (v.v === c.v ? { ...v, status, ...extra } : v.status === 'Published' && status === 'Published' ? { ...v, status: 'Superseded' as VStatus } : v)) };
}

/* ---------------- badges ---------------- */
export const Q_TONE: Record<VStatus, Tone> = { Draft: 'neutral', 'In Review': 'info', 'Changes Requested': 'warning', Approved: 'success', Published: 'brand', Rejected: 'error', Archived: 'neutral', Superseded: 'neutral' };
export const Q_ICON: Record<VStatus, IconName> = { Draft: 'edit', 'In Review': 'eye', 'Changes Requested': 'refresh', Approved: 'check-circle', Published: 'badge-check', Rejected: 'x-circle', Archived: 'inbox', Superseded: 'clock' };
export const QBadge = ({ s }: { s: VStatus }) => (
  <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium', s === 'Published' ? 'bg-brand-dark text-white' : s === 'Archived' || s === 'Superseded' ? 'bg-surface-2 text-ink-3 ring-1 ring-inset ring-line' : '')}>
    {s === 'Published' || s === 'Archived' || s === 'Superseded' ? <><Icon name={Q_ICON[s]} size={12} />{s}</> : <Badge tone={Q_TONE[s]} dot>{s}</Badge>}
  </span>
);
export const DIFF_TONE: Record<Difficulty, string> = { Easy: 'text-success-700', Medium: 'text-warning-700', Hard: 'text-error-700' };
export const DiffTag = ({ d }: { d: Difficulty }) => <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium"><span className={cx('flex gap-0.5', DIFF_TONE[d])} aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className={cx('h-2.5 w-1 rounded-sm', i < (d === 'Easy' ? 1 : d === 'Medium' ? 2 : 3) ? 'bg-current' : 'bg-line')} />)}</span>{d}</span>;
export const TypeTag = ({ t }: { t: QType }) => <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-ink-2"><Icon name={qtype(t).icon as IconName} size={13} className="text-ink-3" />{qtype(t).short}</span>;
export const VerTag = ({ q }: { q: Question }) => { const live = liveVersion(q); const c = cur(q); return <span className="whitespace-nowrap font-mono text-[12px]">v{c.v}{live && live.v !== c.v && <span className="ms-1 font-sans text-[11px] text-brand-dark" title={`Version ${live.v} is ${live.status.toLowerCase()}`}>· v{live.v} live</span>}</span>; };
export const excerpt = (q: Question, n = 90) => { const c = cur(q).content; const t = q.type === 'scenario' ? `${c.scenario?.title}: ${c.scenario?.body}` : c.text; return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Warns when a question (any version) is referenced by a published exam. */
export function UsageWarning({ q, compact }: { q: Question; compact?: boolean }) {
  const pub = useQuestionUses().publishedUses(q.id);
  if (!pub.length) return null;
  const c = cur(q);
  const behind = pub.filter((u) => u.v !== c.v);
  return <Alert tone="warning" title={`Used in ${pub.length} published exam${pub.length > 1 ? 's' : ''}`}>
    {compact ? 'Published exams keep the version they were built with.' : <>{pub.map((u) => `${u.name} (v${u.v})`).join(' · ')}. Published exams keep the exact version they were built with; changes here create a new version and don’t alter those exams.{behind.length ? ` A newer version (v${c.v}) exists than the one in use.` : ''}</>}
  </Alert>;
}

/* ---------------- section tabs ---------------- */
export type QmView = string;
export function QmTabs({ tabs, value }: { tabs: { value: string; label: string; icon: IconName; count?: number }[]; value: string }) {
  const { go } = useOrg();
  return <div className="mb-5"><TabStrip label="Question management" tabs={tabs} value={value} onChange={(v) => go({ page: 'qm', view: v })} /></div>;
}
export const BANK_TABS = [{ value: 'home', label: 'Dashboard', icon: 'dashboard' as IconName }, { value: 'banks', label: 'Question banks', icon: 'folder' as IconName }];
export const IO_TABS = [{ value: 'import', label: 'Import center', icon: 'upload' as IconName }, { value: 'templates', label: 'Templates', icon: 'file' as IconName }, { value: 'import-history', label: 'Import history', icon: 'clock' as IconName }, { value: 'export', label: 'Export', icon: 'download' as IconName }];
export const REVIEW_TABS = [{ value: 'review', label: 'Overview', icon: 'dashboard' as IconName }, { value: 'review-queue', label: 'Review queue', icon: 'inbox' as IconName }, { value: 'review-history', label: 'Review history', icon: 'clock' as IconName }];
export const AN_TABS = [{ value: 'analytics', label: 'Analytics', icon: 'chart' as IconName }, { value: 'quality', label: 'Quality', icon: 'shield' as IconName }, { value: 'usage', label: 'Usage in exams', icon: 'clipboard' as IconName }];

export function QGate({ need, what, children }: { need: keyof ReturnType<typeof useQm>['can']; what: string; children: ReactNode }) {
  const { can } = useQm();
  const perm = { view: 'qb.view', create: 'qb.create', edit: 'qb.edit', archive: 'qb.delete', io: 'qb.io', approve: 'qb.approve', banks: 'qb.create' }[need];
  if (!can[need]) return <><PageHead title="Question Management" /><NoPermission perm={perm} what={what} /></>;
  return <>{children}</>;
}

/* ---------------- candidate-facing renderer (screen 19 and every preview) ---------------- */
export function QuestionView({ type, content, meta, show, interactive = true }: { type: QType; content: Content; meta: Meta; show: boolean; interactive?: boolean }) {
  const [pick, setPick] = useState<string[]>([]);
  const [tf, setTf] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [order, setOrder] = useState(() => shuffle(content.order ?? []));
  const [match, setMatch] = useState<Record<string, string>>({});
  const [subPick, setSubPick] = useState<Record<string, string>>({});
  useEffect(() => { setPick([]); setTf(null); setText(''); setOrder(shuffle(content.order ?? [])); setMatch({}); setSubPick({}); }, [type, JSON.stringify(content)]);
  const rights = shuffle((content.pairs ?? []).map((p) => p.right), 3);
  const instr: Record<QType, string> = { mcq: 'Choose one answer.', msq: `Choose ${content.options?.filter((x) => x.correct).length ?? 'all'} answers.`, tf: 'Choose True or False.', fib: 'Type the missing word in each blank.', short: 'Type a short answer.', essay: `Write your answer${content.wordLimit ? ` (up to ${content.wordLimit} words)` : ''}.`, scenario: 'Read the scenario, then answer each question.', match: 'Match each item on the left with one on the right.', order: 'Put the items in the correct order.' };
  const optList = (opts: { id: string; text: string; correct: boolean }[], multi: boolean, sel: string[], onSel: (id: string) => void, name: string) => (
    <ul className="space-y-2" role={multi ? 'group' : 'radiogroup'}>{opts.map((op, i) => { const on = sel.includes(op.id); const right = show && op.correct; return (
      <li key={op.id}><label className={cx('flex cursor-pointer items-start gap-3 rounded-control border p-3 text-[14px] transition-colors', right ? 'border-success bg-success-50' : on ? 'border-brand bg-brand-50' : 'border-line hover:border-brand-200', !interactive && 'cursor-default')}>
        <input type={multi ? 'checkbox' : 'radio'} name={name} disabled={!interactive} checked={on} onChange={() => onSel(op.id)} className="mt-0.5 accent-[var(--color-brand)]" />
        <span className="font-semibold text-ink-3">{String.fromCharCode(65 + i)}.</span><span className="flex-1">{op.text || <span className="italic text-ink-3">Empty option</span>}</span>
        {right && <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-success-700"><Icon name="check-circle" size={14} />Correct</span>}</label></li>); })}</ul>
  );
  const blanksText = (content.text || '').split(/(\[blank\d*\])/g);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3"><Badge tone="neutral">{qtype(type).short}</Badge><span>{meta.marks} mark{meta.marks === 1 ? '' : 's'}{meta.negative ? ` · −${meta.negative} for a wrong answer` : ''}</span><span>· about {meta.time >= 120 ? `${Math.round(meta.time / 60)} min` : `${meta.time} s`}</span></div>
      {type === 'scenario' && content.scenario && <div className="rounded-control border border-line bg-surface-2 p-4"><p className="text-[15px] font-semibold">{content.scenario.title}</p><FormattedText text={content.scenario.body} className="mt-1 text-[14px] leading-6 text-ink-2" />{content.scenario.info && <p className="mt-2 rounded-control bg-surface px-3 py-2 font-mono text-[12px] text-ink-2">{content.scenario.info}</p>}</div>}
      {type !== 'fib' && (content.text.trim() ? <FormattedText text={content.text} className="text-[16px] font-medium leading-7" /> : <p className="text-[16px] italic leading-7 text-ink-3">The question text appears here.</p>)}
      {type === 'fib' && <p className="text-[16px] font-medium leading-9">{blanksText.map((part, i) => /^\[blank\d*\]$/.test(part) ? <span key={i} className="mx-1 inline-flex flex-col align-middle"><input aria-label="Blank" disabled={!interactive} value={text} onChange={(e) => setText(e.target.value)} className={cx('h-8 w-32 rounded-control border border-line-strong bg-surface px-2 text-[14px]', focusRing)} />{show && <span className="text-[11px] font-semibold text-success-700">{content.blanks?.[0]?.answers.join(' / ')}</span>}</span> : <span key={i}>{part}</span>)}</p>}
      <p className="text-[13px] text-ink-3">{instr[type]}</p>
      {type === 'mcq' && content.options && optList(content.options, false, pick, (id) => setPick([id]), 'pv-mcq')}
      {type === 'msq' && content.options && optList(content.options, true, pick, (id) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), 'pv-msq')}
      {type === 'tf' && <div className="space-y-2">{[true, false].map((v) => { const right = show && content.tf === v; return <label key={String(v)} className={cx('flex cursor-pointer items-center gap-3 rounded-control border p-3 text-[14px] font-medium', right ? 'border-success bg-success-50 text-success-700' : tf === v ? 'border-brand bg-brand-50' : 'border-line')}><input type="radio" name="pv-tf" disabled={!interactive} checked={tf === v} onChange={() => setTf(v)} className="accent-[var(--color-brand)]" />{v ? 'True' : 'False'}{right && <Icon name="check-circle" size={15} />}</label>; })}</div>}
      {(type === 'short' || type === 'essay') && <div><textarea disabled={!interactive} aria-label="Your answer" rows={type === 'essay' ? 8 : 2} value={text} onChange={(e) => setText(e.target.value)} className={cx('w-full rounded-control border border-line-strong bg-surface p-3 text-[14px]', focusRing)} placeholder="Type your answer" />
        {type === 'essay' && content.wordLimit && <p className="mt-1 text-end text-[12px] tabular text-ink-3">{text.trim() ? text.trim().split(/\s+/).length : 0} / {content.wordLimit} words</p>}
        {show && type === 'short' && <p className="mt-2 rounded-control bg-success-50 p-2 text-[13px] text-success-700"><b>Expected:</b> {content.expected}{content.variants?.length ? ` · also accepted: ${content.variants.join(', ')}` : ''}{content.keywords?.length ? ` · keywords: ${content.keywords.join(', ')}` : ''}</p>}
        {show && type === 'essay' && content.rubric && <div className="mt-2 rounded-control border border-success/30 bg-success-50 p-3 text-[13px]"><p className="font-semibold text-success-700">Marking rubric</p><ul className="mt-1 space-y-1">{content.rubric.map((r) => <li key={r.id}><b>{r.criterion}</b> ({r.weight}%) — {r.desc}</li>)}</ul></div>}</div>}
      {type === 'scenario' && <ol className="space-y-4">{(content.subs ?? []).map((s, i) => <li key={s.id} className="rounded-control border border-line p-3"><p className="mb-2 text-[14px] font-medium">{i + 1}. {s.prompt}</p>{optList(s.options, false, subPick[s.id] ? [subPick[s.id]] : [], (id) => setSubPick((p) => ({ ...p, [s.id]: id })), `pv-sub-${s.id}`)}</li>)}</ol>}
      {type === 'match' && <ul className="space-y-2">{(content.pairs ?? []).map((p) => <li key={p.id} className="grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr]"><span className="rounded-control border border-line bg-surface-2 p-2.5 text-[14px]">{p.left}</span><Icon name="arrow-right" size={14} className="hidden text-ink-3 sm:block" />
        <span className="flex flex-col"><select aria-label={`Match for ${p.left}`} disabled={!interactive} value={match[p.id] ?? ''} onChange={(e) => setMatch((m) => ({ ...m, [p.id]: e.target.value }))} className={cx('h-10 rounded-control border border-line-strong bg-surface px-2 text-[14px]', focusRing)}><option value="">Choose…</option>{rights.map((r) => <option key={r}>{r}</option>)}</select>{show && <span className="mt-0.5 text-[12px] font-semibold text-success-700">{p.right}</span>}</span></li>)}</ul>}
      {type === 'order' && <ol className="space-y-2">{order.map((it, i) => <li key={it.id} className="flex items-center gap-2 rounded-control border border-line bg-surface p-2.5 text-[14px]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold">{i + 1}</span><span className="flex-1">{it.text}</span>
        {interactive && <span className="flex gap-1"><button aria-label={`Move ${it.text} up`} disabled={i === 0} onClick={() => setOrder((o) => swap(o, i, i - 1))} className={cx('rounded p-1 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-up" size={14} /></button><button aria-label={`Move ${it.text} down`} disabled={i === order.length - 1} onClick={() => setOrder((o) => swap(o, i, i + 1))} className={cx('rounded p-1 hover:bg-surface-2 disabled:opacity-30 cursor-pointer', focusRing)}><Icon name="arrow-down" size={14} /></button></span>}</li>)}</ol>}
      {show && type === 'order' && <p className="rounded-control bg-success-50 p-2 text-[13px] text-success-700"><b>Correct order:</b> {(content.order ?? []).map((x) => x.text).join(' → ')}</p>}
      {show && <div className="rounded-control border border-line bg-surface-2 p-3 text-[14px]"><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Explanation</p>{content.explanation.trim() ? <FormattedText text={content.explanation} className="mt-1 text-ink-2" /> : <p className="mt-1 italic text-ink-3">No explanation provided.</p>}{content.references.length > 0 && <div className="mt-3 text-[12px] text-ink-3"><p className="font-semibold">References</p><ul className="mt-0.5 list-disc break-words ps-4">{content.references.map((r) => <li key={r}>{r}</li>)}</ul></div>}</div>}
    </div>
  );
}
function swap<T>(a: T[], i: number, j: number) { const b = [...a]; [b[i], b[j]] = [b[j], b[i]]; return b; }
function shuffle<T>(a: T[], k = 2): T[] { if (a.length < 2) return a; const b = [...a]; for (let i = 0; i < b.length; i++) { const j = (i * k + 1) % b.length; [b[i], b[j]] = [b[j], b[i]]; } return JSON.stringify(b) === JSON.stringify(a) ? [...b.slice(1), b[0]] : b; }

/** Preview card with the show-answers toggle. */
export function PreviewPanel({ type, content, meta, title = 'Candidate preview', defaultShow = false }: { type: QType; content: Content; meta: Meta; title?: string; defaultShow?: boolean }) {
  const [show, setShow] = useState(defaultShow);
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3"><h2 className="text-h3 font-semibold">{title}</h2><Checkbox checked={show} onChange={setShow} label="Show correct answer and explanation" /></header>
      <div className="p-5"><QuestionView type={type} content={content} meta={meta} show={show} /></div>
      <p className="border-t border-line px-5 py-2.5 text-[12px] text-ink-3">Preview only — this is not the examination interface. Option order may be shuffled in exams.</p>
    </section>
  );
}
export const fmtDur = (s: number) => (s >= 120 ? `${Math.round(s / 60)} min` : `${s} s`);
export { QTYPES, personName, cur, liveVersion };
export const ButtonLink = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button onClick={onClick} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>{children}</button>;
export { Button };
