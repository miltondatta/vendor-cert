/* VCS · M13 · Submission processing, successful submission, evaluation status and result hand-off to the Milestone 12 result pages. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, cx } from '@/components/ui';
import { fmtD, productAt, academyOf } from '@/data/domain/candidate';
import { DList, Panel, useCp } from '@/features/candidate/portal/kit';
import { PROD_NOTE, timeWords } from '@/data/domain/examProfiles';
import { hasManual, hms, profileOf, qsOf, toAttempt, useEx, type Session, type Stage } from '@/features/examination/engine';
import { reviewAccess } from '@/features/candidate/portal/results';
import { OfficialNote } from '@/features/examination/start';
import { MockIdentityPanel } from '@/features/examination/mock';

function Step({ state, label, detail }: { state: 'done' | 'active' | 'todo' | 'fail' | 'wait'; label: string; detail?: ReactNode }) {
  const M: Record<string, [IconName, string]> = { done: ['check', 'bg-success-700 text-white'], active: ['refresh', 'bg-brand-50 text-brand-dark'], todo: ['minus', 'bg-surface-2 text-ink-3'], fail: ['x', 'bg-error text-white'], wait: ['clock', 'bg-warning-50 text-warning-700'] };
  const [icon, cls] = M[state];
  return <li className="flex gap-3"><span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', cls)}><Icon name={icon} size={14} className={state === 'active' ? 'animate-spin' : ''} /></span><div className="min-w-0 pb-3"><p className={cx('text-[14px] font-medium', state === 'todo' && 'text-ink-3')}>{label}<span className="sr-only"> — {state === 'done' ? 'complete' : state === 'active' ? 'in progress' : state === 'fail' ? 'failed' : state === 'wait' ? 'waiting' : 'not started'}</span></p>{detail && <p className="text-[13px] text-ink-2">{detail}</p>}</div></li>;
}
const ORDER: Stage[] = ['processing', 'received', 'auto', 'manual', 'completed'];

export function ExamDone({ id }: { id?: string }) {
  const { sessions, setS } = useEx();
  const { ents, setEnts, go, toast } = useCp();
  const s = id ? sessions[id] : undefined; const e = ents.find((x) => x.id === id);
  const sub = useRef(0);
  const write = (x: Session, pendingOverride?: boolean) => setEnts((xs) => xs.map((en) => (en.id !== x.entId ? en : { ...en, history: en.history.map((a) => { if (a.id !== x.attemptId) return a; const na = toAttempt(x, a); return pendingOverride ? { ...na, review: na.review ?? 'pending' } : na; }) })));
  useEffect(() => {
    if (!s) return;
    const S = (f: (x: Session) => Session) => setS(s.entId, f);
    let t: ReturnType<typeof setTimeout> | undefined;
    if (s.stage === 'processing') { sub.current = 0; const tick = () => { sub.current++; if (sub.current < 3) { t = setTimeout(tick, 750); setS(s.entId, (x) => ({ ...x })); } else { S((x) => ({ ...x, stage: 'received', pending: [], save: 'saved' })); } }; t = setTimeout(tick, 750); }
    if (s.stage === 'received') { write(s, true); t = setTimeout(() => S((x) => ({ ...x, stage: 'auto' })), 1100); }
    if (s.stage === 'auto') t = setTimeout(() => S((x) => ({ ...x, stage: x.stageFail ? 'failed' : hasManual(x) ? 'manual' : 'completed' })), 1800);
    if (s.stage === 'completed' || s.stage === 'failed') { write(s); if (s.stage === 'completed') toast({ tone: 'success', title: 'Results are ready' }); }
    if (s.stage === 'manual') write(s, true);
    return () => clearTimeout(t);
  }, [s?.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || !e) return <div className="p-6"><EmptyState icon="file" title="No submitted attempt" action={<Button onClick={() => go({ page: 'my-exams' })}>My Exams</Button>} /></div>;
  const pr = profileOf(s); const p = productAt(pr.productId, pr.version); const stage = s.stage ?? 'received'; const qs = qsOf(s);
  const manualQs = qs.filter((q) => q.manual); const objective = qs.length - manualQs.length;
  const idx = ORDER.indexOf(stage); const hybrid = pr.policy.evaluation === 'hybrid' && hasManual(s);
  const st = (k: Stage) => (stage === 'failed' ? (k === 'auto' ? 'fail' : ORDER.indexOf(k) < 2 ? 'done' : 'todo') : ORDER.indexOf(k) < idx ? 'done' : k === stage ? (k === 'manual' ? 'wait' : k === 'completed' ? 'done' : 'active') : 'todo');
  const att = e.history.find((a) => a.id === s.attemptId);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 md:py-10">
      {stage === 'processing' ? (
        <Panel>
          <h1 className="text-[22px] font-semibold">{s.auto ? 'Time expired — submitting your exam' : 'Submitting your exam'}</h1>
          <p className="mt-1 text-[14px] text-ink-2">{s.auto ? 'Editing is closed. Your saved answers are being submitted for evaluation.' : 'Please keep this page open.'}</p>
          <ol className="mt-5" aria-live="polite">
            <Step state={sub.current > 0 ? 'done' : 'active'} label="Saving final responses" />
            <Step state={sub.current > 1 ? 'done' : sub.current === 1 ? 'active' : 'todo'} label="Validating examination attempt" detail="Checks the attempt belongs to you, is still open and uses the published exam version." />
            <Step state={sub.current > 2 ? 'done' : sub.current === 2 ? 'active' : 'todo'} label="Confirming submission" />
          </ol>
          <p className="mt-2 text-[12px] text-ink-3">Submitting twice won’t create a second submission — the attempt can only be submitted once.</p>
        </Panel>
      ) : (<>
        <section className="rounded-card border border-success/30 bg-surface p-5 shadow-card md:p-6">
          <div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={22} /></span><div className="min-w-0"><h1 className="text-[22px] font-semibold">{s.auto ? 'Submitted when time expired' : 'Exam submitted'}</h1><p className="text-[14px] text-ink-2">{s.auto ? 'Time ran out, so your saved answers were submitted automatically.' : 'Your answers are locked and your attempt is closed.'}</p></div></div>
          <div className="mt-4"><DList rows={[['Exam', p.title], ['Academy', academyOf(p.academyId).name], ['Attempt reference', `${s.attemptId} · attempt ${s.n}`], ['Exam version', `${e.version.id} v${e.version.v}`], ['Submitted', `${fmtD(s.submittedAt)} · ${hms(s.submittedAt)}`], ['Time used', timeWords(s.total - Math.max(0, s.remaining))], ['Answered', `${att?.answered ?? '—'} of ${p.questions}`], ['Result status', stage === 'completed' ? 'Available' : stage === 'manual' ? 'Waiting for manual review' : stage === 'failed' ? 'Held for review' : 'Evaluating']]} /></div>
        </section>
        <div className="mt-4"><Panel title="Evaluation status" actions={<Badge tone={stage === 'completed' ? 'success' : stage === 'failed' ? 'error' : stage === 'manual' ? 'warning' : 'info'}>{stage === 'completed' ? 'Completed' : stage === 'failed' ? 'Requires review' : stage === 'manual' ? 'Manual review pending' : 'In progress'}</Badge>}>
          <ol aria-live="polite">
            <Step state={st('received') as 'done'} label="Submission received" detail={`${fmtD(s.submittedAt)} · ${hms(s.submittedAt)}`} />
            <Step state={st('auto') as 'done'} label="Automatic evaluation" detail={stage === 'failed' ? 'The evaluation couldn’t be completed automatically.' : `${hybrid ? objective : qs.length} objective question${qs.length === 1 ? '' : 's'} scored against ${e.version.id} v${e.version.v}.`} />
            {hybrid && <Step state={st('manual') as 'done'} label="Manual review" detail={<>{manualQs.map((q) => `Q${q.n} (${q.type === 'essay' ? 'essay' : 'short answer'})`).join(', ')} {stage === 'manual' ? 'are waiting for a reviewer.' : stage === 'completed' ? 'reviewed against the Academy’s rubric.' : 'will be marked by a reviewer.'} {pr.policy.reviewTarget && stage === 'manual' ? <span className="block text-ink-3">{pr.policy.reviewTarget}</span> : null}</>} />}
            <Step state={stage === 'failed' ? 'fail' : st('completed') as 'done'} label={stage === 'failed' ? 'Evaluation failed — requires review' : 'Evaluation completed'} detail={stage === 'failed' ? 'VCS support will check this attempt. Your submitted answers are kept and nothing more is needed from you.' : stage === 'completed' ? `Score uses the ${pr.policy.evaluation === 'hybrid' ? 'hybrid (automatic + reviewer)' : 'automatic'} evaluation configured for this exam version.` : undefined} />
          </ol>
          {stage === 'manual' && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-dashed border-line bg-surface-2 p-3 text-[13px]"><Icon name="info" size={14} className="text-ink-3" /><span className="flex-1">No result is shown until a reviewer has marked the written answers.</span><Button size="sm" variant="outline" className="h-auto! min-h-8 whitespace-normal! py-1.5! text-start" onClick={() => setS(s.entId, (x) => ({ ...x, manualScores: Object.fromEntries(manualQs.map((q) => [q.n, q.type === 'essay' ? 0.6 : 1])), stage: 'completed' }))}>Prototype: reviewer completes marking</Button></div>}
          {stage === 'failed' && <div className="mt-2"><Alert tone="error" title="Result on hold">We’ll email you when the review is complete. Contact support with reference {s.attemptId} if you have questions.</Alert></div>}
        </Panel></div>
        <div className="mt-4 flex flex-wrap gap-2">
          {stage === 'completed' && <><Button leftIcon="file" onClick={() => go({ page: 'result', id: s.attemptId, filter: { ent: e.id } })}>View Result</Button>{reviewAccess(e).ok && <Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'result', id: s.attemptId, tab: 'review', filter: { ent: e.id } })}>Review Answers</Button>}<Button variant="outline" leftIcon="chart" onClick={() => go({ page: 'performance' })}>View Detailed Performance</Button><Button variant="outline" leftIcon="target" onClick={() => go({ page: 'readiness', id: e.id })}>View Readiness Report</Button></>}
          <Button variant={stage === 'completed' ? 'ghost' : 'primary'} onClick={() => go({ page: 'my-exams' })}>{stage === 'completed' ? 'Return to My Exams' : 'View My Exams'}</Button>
          {stage === 'failed' && <Button variant="outline" onClick={() => go({ page: 'help', tab: 'contact' })}>Contact support</Button>}
        </div>
        <MockIdentityPanel productId={p.id} stage="result" className="mt-4" />
        <OfficialNote className="mt-4" />
      </>)}
      <p className="mt-3 text-[11px] text-ink-3">{PROD_NOTE}</p>
    </main>
  );
}
