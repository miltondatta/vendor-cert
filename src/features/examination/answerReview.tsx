/* VCS · Answer review after submission: every question of the candidate's own attempt with their answer, the correct
   answer and the Academy's justification. Uses the exam room's layout (scenario, question, answers below). Shown only on
   the result page and only when the Academy's review setting allows it; never during an attempt. */
import { useContext, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Badge, cx } from '@/components/ui';
import { FormattedText } from '@/components/ui/formattedText';
import type { Attempt, Entitlement } from '@/data/domain/candidate';
import { creditOf, isAnswered, profileByEnt, questionsOf, type Q, type Resp } from '@/data/domain/examProfiles';
import { ExCtx } from '@/features/examination/engine';
import { ScenarioBlock, TYPE_LABEL } from '@/features/examination/questions';

export type ReviewState = 'correct' | 'partial' | 'incorrect' | 'unanswered' | 'pending' | 'earlier';
export type ReviewItem = { q: Q; resp: Resp | undefined; state: ReviewState; marks: number | null };

/** Question by question outcome of one attempt. Null when the attempt's answers weren't recorded (sample history). */
export function reviewItems(e: Entitlement, responses?: Record<number, Resp>, marked?: Record<number, number>): ReviewItem[] | null {
  const pr = profileByEnt(e.id); if (!pr || !responses) return null;
  return questionsOf(pr).map((q) => {
    const resp = responses[q.n];
    if (pr.prior && q.n <= pr.prior.upTo) return { q, resp, state: 'earlier', marks: null };
    if (!isAnswered(q, resp)) return { q, resp, state: 'unanswered', marks: 0 };
    const c = creditOf(q, resp, pr.scoring) ?? marked?.[q.n] ?? null;
    return { q, resp, marks: c, state: c == null ? 'pending' : c >= 1 ? 'correct' : c > 0 ? 'partial' : 'incorrect' };
  });
}
/** Answers come from the attempt record, or from the saved exam session for attempts submitted before answers were kept there. */
export function useReviewItems(e: Entitlement, a: Attempt): ReviewItem[] | null {
  const s = useContext(ExCtx)?.sessions[e.id]; const own = s && s.attemptId === a.id && s.status !== 'active' ? s : undefined;
  return reviewItems(e, a.responses ?? own?.answers, a.marked ?? own?.manualScores);
}

const L = (i: number) => String.fromCharCode(65 + i);
const r2 = (n: number) => Math.round(n * 100) / 100;
const STATE: Record<ReviewState, ['success' | 'warning' | 'error' | 'neutral' | 'info', string]> = {
  correct: ['success', 'Correct'], partial: ['warning', 'Partly correct'], incorrect: ['error', 'Incorrect'], unanswered: ['neutral', 'Unanswered'], pending: ['info', 'Awaiting review'], earlier: ['neutral', 'Answered in an earlier session'],
};
const Tag = ({ ok, children }: { ok: boolean; children: ReactNode }) => <span className={cx('inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold', ok ? 'text-success-700' : 'text-error-700')}><Icon name={ok ? 'check-circle' : 'x-circle'} size={14} />{children}</span>;

function Options({ options, right, mine }: { options: { mark: string; text: string }[]; right: (i: number) => boolean; mine: (i: number) => boolean }) {
  return <ul className="space-y-2">{options.map((o, i) => { const ok = right(i), me = mine(i); return (
    <li key={i} className={cx('flex flex-wrap items-start gap-x-3 gap-y-1 rounded-control border px-4 py-3 text-[15px] leading-6', ok ? 'border-success/40 bg-success-50' : me ? 'border-error/40 bg-error-50' : 'border-line')}>
      <span aria-hidden="true" className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-semibold', me ? 'border-brand-dark bg-brand-dark text-white' : 'border-line bg-surface text-ink-3')}>{o.mark}</span>
      <span className="min-w-0 flex-1 basis-48">{o.text}</span>
      {ok && <Tag ok>{me ? 'Your answer · correct' : 'Correct answer'}</Tag>}{me && !ok && <Tag ok={false}>Your answer</Tag>}
    </li>); })}</ul>;
}
function Pairs({ head, rows }: { head: string; rows: { label: ReactNode; mine: string; right: string; ok: boolean }[] }) {
  return <div className="overflow-x-auto rounded-control border border-line"><table className="w-full min-w-[480px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{[head, 'Your answer', 'Correct answer'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line/70 align-top last:border-0"><td className="px-3 py-2.5 font-medium">{r.label}</td><td className={cx('px-3 py-2.5', r.mine ? (r.ok ? 'text-success-700' : 'text-error-700') : 'text-ink-3')}>{r.mine || 'No answer'}</td><td className="px-3 py-2.5">{r.right}</td></tr>)}</tbody></table></div>;
}
function Answers({ q, resp }: { q: Q; resp: Resp | undefined }) {
  switch (q.type) {
    case 'mcq': case 'scenario': return <Options options={(q.options ?? []).map((text, i) => ({ mark: L(i), text }))} right={(i) => i === q.key} mine={(i) => i === resp} />;
    case 'msq': return <Options options={(q.options ?? []).map((text, i) => ({ mark: L(i), text }))} right={(i) => (q.key as number[]).includes(i)} mine={(i) => Array.isArray(resp) && (resp as number[]).includes(i)} />;
    case 'tf': return <Options options={[{ mark: 'T', text: 'True' }, { mark: 'F', text: 'False' }]} right={(i) => (i === 0) === q.key} mine={(i) => typeof resp === 'boolean' && (i === 0) === resp} />;
    case 'fib': { const key = (q.key ?? []) as string[]; return <Pairs head="Sentence" rows={(q.blanks ?? []).map((b, i) => { const mine = Array.isArray(resp) ? String(resp[i] ?? '').trim() : ''; return { label: `${b.before} ____ ${b.after ?? ''}`.trim(), mine, right: q.keyText?.[i] ?? key[i] ?? '', ok: mine.toLowerCase() === key[i] }; })} />; }
    case 'match': { const key = (q.key ?? {}) as Record<string, string>; const m = (resp && typeof resp === 'object' && !Array.isArray(resp) ? resp : {}) as Record<string, string>; const text = (id?: string) => q.rights?.find((r) => r.id === id)?.text ?? ''; return <Pairs head="Item" rows={(q.pairs ?? []).map((p) => ({ label: p.left, mine: text(m[p.id]), right: text(key[p.id]), ok: m[p.id] === key[p.id] }))} />; }
    case 'order': { const key = (q.key ?? []) as string[]; const mine = (Array.isArray(resp) ? resp : []) as string[]; const text = (id?: string) => q.order?.find((o) => o.id === id)?.text ?? ''; return <Pairs head="Position" rows={key.map((id, i) => ({ label: i + 1, mine: text(mine[i]), right: text(id), ok: mine[i] === id }))} />; }
    case 'short': case 'essay': return <div className="space-y-2">
      <div className="rounded-control border border-line px-4 py-3"><p className="text-[12px] font-semibold text-ink-3">Your answer</p><p className="mt-1 whitespace-pre-line break-words text-[15px] leading-6">{typeof resp === 'string' && resp.trim() ? resp : <span className="text-ink-3">No answer</span>}</p></div>
      {q.expected && <div className="rounded-control border border-success/40 bg-success-50 px-4 py-3"><p className="text-[12px] font-semibold text-success-700">Expected answer</p><FormattedText text={q.expected} className="mt-1 text-[15px] leading-6" /></div>}</div>;
  }
}

export function AnswerReviewCard({ item, restricted, justification }: { item: ReviewItem; restricted?: boolean; /** Used when the question itself has none. */ justification?: string }) {
  const { q, resp, state, marks } = item; const [tone, label] = STATE[state]; const why = q.explanation?.trim() || justification?.trim();
  if (restricted) return <li className="rounded-card border border-dashed border-line bg-surface-2 p-4"><p className="flex items-center gap-2 text-[14px] font-medium"><Icon name="lock" size={15} className="text-ink-3" />Question {q.n} · restricted by the Academy</p><p className="mt-1 text-[13px] text-ink-3">This secure item counts toward your score, but its content, your answer and the correct answer aren’t shown.</p></li>;
  return (
    <li className="rounded-card border border-line p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2"><h3 className="text-[16px] font-semibold">Question {q.n}</h3><Badge tone="neutral">{TYPE_LABEL[q.type]}</Badge><span className="ms-auto"><Badge tone={tone} dot>{label}{marks != null && ` · ${r2(marks * q.marks)} of ${q.marks} mark${q.marks === 1 ? '' : 's'}`}</Badge></span></div>
      {q.scenario && <ScenarioBlock s={q.scenario} />}
      <FormattedText text={q.text} className="mt-3 text-[16px] font-medium leading-7" />
      <div className="mt-4">{state === 'earlier' ? <p className="rounded-control border border-line bg-surface-2 p-3 text-[14px] text-ink-2">You answered this question in an earlier session. That answer isn’t stored in the prototype.</p> : <Answers q={q} resp={resp} />}</div>
      <section aria-label="Answer justification" className="mt-4 rounded-control border border-line bg-surface-2 p-4">
        <p className="text-[13px] font-semibold">Answer justification</p>
        {why ? <FormattedText text={why} className="mt-1.5 text-[14px] leading-6 text-ink-2" /> : <p className="mt-1.5 text-[14px] italic text-ink-3">The Academy hasn’t added a justification for this question.</p>}
        {!!q.references?.length && <div className="mt-3 text-[12px] text-ink-3"><p className="font-semibold">References</p><ul className="mt-0.5 list-disc break-words ps-4">{q.references.map((r) => <li key={r}>{r}</li>)}</ul></div>}
      </section>
    </li>
  );
}
