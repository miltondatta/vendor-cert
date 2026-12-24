/* VCS · M13 · Exam start screen (information, rules, simulated readiness, checklist, confirmation) and resume screens. */
import { MockIdentityPanel } from '@/features/examination/mock';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Modal, cx } from '@/components/ui';
import { EVAL, NOW, categoryOf, fmtD, fmtDT, leftOf, mins, productOfEnt, productAt, sectionsOf, statusOf, academyOf } from '@/data/domain/candidate';
import { DList, MockLabel, PageHead, Panel, useCp } from '@/features/candidate/portal/kit';
import { NoEntitlement, startBlock, windowState } from '@/features/candidate/portal/exams';
import { NAV_TEXT, PROD_NOTE, profileByEnt, timeWords, type Profile } from '@/data/domain/examProfiles';
import { addSec, clockOf, hms, newAttemptId, newSession, useEx, type Session } from '@/features/examination/engine';

export const OfficialNote = ({ className }: { className?: string }) => <p className={cx('flex items-start gap-1.5 text-[12px] text-ink-3', className)}><Icon name="info" size={13} className="mt-0.5 shrink-0" />This is a VCS mock examination for practice. It isn’t an official certification exam and doesn’t award a certification.</p>;
function Rule({ ok, label, detail }: { ok: boolean | null; label: string; detail: ReactNode }) {
  const icon: IconName = ok == null ? 'info' : ok ? 'check-circle' : 'x-circle';
  return <li className="flex items-start gap-3 border-b border-line/70 py-2.5 last:border-0"><Icon name={icon} size={16} className={cx('mt-0.5 shrink-0', ok == null ? 'text-info-700' : ok ? 'text-success-700' : 'text-ink-3')} /><div className="min-w-0"><p className="text-[14px] font-medium">{label}<span className="sr-only">: {ok == null ? 'information' : ok ? 'yes' : 'no'}</span></p><p className="text-[13px] text-ink-2">{detail}</p></div></li>;
}
export function rulesFor(pr: Profile) {
  const p = productAt(pr.productId, pr.version); const pol = pr.policy; const sc = pr.scoring;
  return [
    { ok: null, label: 'Navigation policy', detail: NAV_TEXT[pol.navigation] },
    { ok: pol.navigation !== 'linear', label: 'Revisit previous questions', detail: pol.navigation === 'free' ? 'Yes, any question.' : pol.navigation === 'section' ? 'Yes, within the current section only.' : 'No. Each question locks when you move on.' },
    { ok: pol.changeAnswers, label: 'Change answers', detail: pol.changeAnswers ? 'Yes, while the question is open to you.' : 'No. Your answer is final when you press Next.' },
    { ok: pol.unansweredAllowed, label: 'Unanswered questions permitted', detail: pol.unansweredAllowed ? 'Yes. Unanswered questions score zero.' : 'No. Answer each question to continue.' },
    { ok: sc.negative, label: 'Negative marking', detail: sc.negative ? `Yes — ${sc.penalty} mark deducted for each wrong answer.` : 'No. Wrong answers don’t lose marks.' },
    { ok: sc.partial, label: 'Partial credit', detail: sc.partial ? 'Yes, for multiple-select questions (proportional).' : 'No. Multiple-select questions need every correct option.' },
    { ok: pol.markReview, label: 'Flag questions for review', detail: pol.markReview ? 'Yes.' : 'No. This exam doesn’t allow returning to questions, so flagging isn’t offered.' },
    { ok: !pol.calculator.startsWith('Not'), label: 'Calculator and references', detail: `${pol.calculator}. ${pol.references}.` },
    { ok: pol.pause !== 'none', label: 'Pause', detail: pol.pause === 'between-sections' ? `One break of up to ${pol.breakMin} minutes between sections. The timer stops during the break.` : 'Not permitted. The timer can’t be paused.' },
    { ok: pol.exit === 'warn', label: 'Leaving the exam', detail: pol.exit === 'prohibited' ? 'Exit isn’t offered once you start. If your browser closes, you can reopen the attempt while time remains.' : pol.timerOnLeave === 'continues' ? 'Allowed with a warning. The timer keeps running while you’re away.' : `Allowed with a warning. The timer stops while you’re away; resume within ${pol.resumeHours} hours of starting.` },
    { ok: pol.scheduled, label: 'Scheduled exam', detail: pol.scheduled ? 'Yes. Start is available only in your start window.' : 'No. Start whenever you’re ready while access is valid.' },
    { ok: true, label: 'Answer review after submission', detail: pol.reviewAfter },
    { ok: null, label: 'Time accommodations', detail: `${pol.accommodations}. Accommodations are set before the exam and can’t be changed during it.` },
    { ok: null, label: 'Evaluation', detail: pol.evaluation === 'hybrid' ? `Automatic for objective questions; written answers are marked by a reviewer. ${pol.reviewTarget ?? ''}` : `${EVAL[p.type]} Results are calculated automatically.` },
  ];
}

/* ======================= 1–3 · Exam start, readiness, confirmation ======================= */
export function ExamStart({ id }: { id?: string }) {
  const { ents, setEnts, go, route } = useCp();
  const { sessions, putS } = useEx();
  const e = ents.find((x) => x.id === id); const pr = profileByEnt(id);
  const [chk, setChk] = useState([false, false, false]);
  const [confirm, setConfirm] = useState(route.dialog === 'confirm');
  const [checks, setChecks] = useState(0);
  useEffect(() => { if (checks >= 5) return; const t = setTimeout(() => setChecks((c) => c + 1), 350); return () => clearTimeout(t); }, [checks]);
  if (!e || !pr) return <NoEntitlement />;
  const p = productOfEnt(e); const s = statusOf(e); const open = e.history.find((a) => a.status === 'In progress'); const sess = sessions[e.id];
  if (open) return <ResumeScreen entId={e.id} reason={sess ? 'reopen' : 'reopen'} />;
  const block = startBlock(e); const win = windowState(e); const winBlock = win && win.state !== 'open' ? win.text : null; const next = e.history.length + 1;
  const pol = pr.policy; const narrow = typeof window !== 'undefined' && window.innerWidth < 360;
  const readiness: [string, string, 'ok' | 'warn' | 'fail'][] = [
    ['Browser compatibility', 'Supported browser detected (simulated).', 'ok'],
    ['Internet connection', 'Connection looks stable (simulated).', 'ok'],
    ['Screen size', narrow ? 'Small screen — some questions need more scrolling.' : 'Screen is large enough for this exam.', narrow ? 'warn' : 'ok'],
    ...(pol.fullscreen ? [['Full-screen support', 'The Academy recommends full screen. Your browser supports it (simulated).', 'ok'] as [string, string, 'ok']] : []),
    ['Exam access eligibility', block ? block : winBlock ? `Scheduled: ${winBlock}.` : `Valid access until ${fmtD(e.expires)} · attempt ${next} of ${e.attempts} available.`, block || winBlock ? 'fail' : 'ok'],
  ];
  const allChecked = chk.every(Boolean); const ready = checks >= readiness.length; const can = !block && !winBlock && ready && allChecked;
  const startNow = () => {
    const att = { id: newAttemptId(ents, next), n: next, started: NOW, minutes: 0, answered: 0, correct: [], status: 'In progress' as const };
    setEnts((xs) => xs.map((x) => (x.id === e.id ? { ...x, lastAccess: NOW, history: [...x.history, att] } : x)));
    putS(newSession(pr, e, att)); setConfirm(false); go({ page: 'take', id: e.id });
  };
  if (s === 'Expired') return <><PageHead title="Exam start" back={{ label: 'Exam details', onClick: () => go({ page: 'exam', id: e.id }) }} /><EmptyState icon="lock" title="Access has ended" body={`Access to ${p.title} ended on ${fmtD(e.expires)}. You can’t start an attempt.`} action={<Button onClick={() => go({ page: 'product', id: p.id })}>Buy again</Button>} /></>;
  return (
    <div>
      <PageHead back={{ label: 'Exam details', onClick: () => go({ page: 'exam', id: e.id }) }} title="Exam start" meta={<MockLabel />} description={`${p.title} · ${academyOf(p.academyId).name}`} />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Panel title="Exam information"><DList cols={3} rows={[['Exam', p.title], ['Academy', academyOf(p.academyId).name], ['Certification category', categoryOf(p)], ['Exam version', `${e.version.id} v${e.version.v}`], ['Duration', mins(p.duration)], ['Questions', p.questions], ['Total marks', `${p.questions} (1 per question)`], ['Available attempt', block ? 'None' : `${next} of ${e.attempts}`], ['Sections', sectionsOf(p).map((x) => x.name).join(' · ')]]} />
            <p className="mt-3 text-[13px] text-ink-2"><b>Evaluation method:</b> {EVAL[p.type]}{pol.evaluation === 'hybrid' ? ' Written answers are marked by a reviewer.' : ''}</p></Panel>
          <Panel title="Examination rules"><ul>{rulesFor(pr).map((r) => <Rule key={r.label} {...r} />)}</ul></Panel>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Panel title="System readiness" actions={<Badge tone="warning">Simulated</Badge>}>
            <ul className="space-y-2.5" aria-live="polite">{readiness.map(([l, d, st], i) => { const done = checks > i; return <li key={l} className="flex items-start gap-2.5"><span className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full', !done ? 'bg-surface-2' : st === 'ok' ? 'bg-success-50 text-success-700' : st === 'warn' ? 'bg-warning-50 text-warning-700' : 'bg-error-50 text-error-700')}>{!done ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-line" /> : <Icon name={st === 'ok' ? 'check' : st === 'warn' ? 'alert' : 'x'} size={12} />}</span><span className="min-w-0"><span className="block text-[14px] font-medium">{l}<span className="sr-only">: {!done ? 'checking' : st === 'ok' ? 'passed' : st === 'warn' ? 'warning' : 'failed'}</span></span><span className="block text-[12px] text-ink-3">{done ? d : 'Checking…'}</span></span></li>; })}</ul>
            <p className="mt-3 text-[11px] text-ink-3">These checks are illustrative. The prototype doesn’t test your device or connection.</p>
          </Panel>
          <Panel title="Before you begin">
            {block ? <Alert tone="warning" title="You can’t start an attempt">{block}</Alert> : <>
              <div className="space-y-2.5">{['I understand the exam duration.', 'I understand the examination rules.', 'I am ready to begin.'].map((l, i) => <Checkbox key={l} checked={chk[i]} onChange={(v) => setChk(chk.map((c, j) => (j === i ? v : c)))} label={l} />)}</div>
              {winBlock && <div className="mt-3"><Alert tone="warning" title="Not open yet">This scheduled attempt {winBlock.toLowerCase().startsWith('opens') ? winBlock.replace('Opens', 'opens') : winBlock}. Reschedule from My Exams if you want to start earlier.</Alert></div>}
              <Button className="mt-4 w-full" size="lg" disabled={!can} onClick={() => (pol.confirmStart ? setConfirm(true) : startNow())}>Start Exam</Button>
              {!ready && <p className="mt-2 text-[12px] text-ink-3">Running readiness checks…</p>}
              {ready && !allChecked && !winBlock && <p className="mt-2 text-[12px] text-ink-3">Tick all three to continue.</p>}
            </>}
          </Panel>
          <MockIdentityPanel productId={e.productId} v={e.version.v} stage="start" />
          <OfficialNote />
          <p className="text-[11px] text-ink-3">{PROD_NOTE}</p>
        </aside>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Start attempt ${next} of ${e.attempts}?`} icon="clipboard" footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Not yet</Button><Button disabled={!!block} onClick={startNow}>Start now</Button></>}>
        <div className="space-y-3 text-[14px]">
          <p>You’re about to start <b>{p.title}</b> ({e.version.id} v{e.version.v}).</p>
          <ul className="space-y-1.5 text-ink-2">
            <li className="flex gap-2"><Icon name="clock" size={15} className="mt-0.5 text-brand-dark" />The {mins(p.duration)} timer starts as soon as the exam opens.</li>
            <li className="flex gap-2"><Icon name="list" size={15} className="mt-0.5 text-brand-dark" />{NAV_TEXT[pol.navigation]}</li>
            <li className="flex gap-2"><Icon name="refresh" size={15} className="mt-0.5 text-brand-dark" />This uses attempt {next}. {e.attempts - next} will remain. Reopening or refreshing the page won’t use another attempt.</li>
            {pol.exit === 'prohibited' && <li className="flex gap-2"><Icon name="lock" size={15} className="mt-0.5 text-warning-700" />There’s no exit button once you start.</li>}
          </ul>
          <OfficialNote />
        </div>
      </Modal>
    </div>
  );
}

/* ======================= 22–23 · Session interrupted / resume ======================= */
export type ResumeReason = 'reopen' | 'closed' | 'refresh' | 'network' | 'late';
export function ResumeScreen({ entId, reason }: { entId: string; reason: ResumeReason }) {
  const { ents, go, setEnts } = useCp();
  const { sessions, putS, setS } = useEx();
  const e = ents.find((x) => x.id === entId); const pr = profileByEnt(entId);
  const open = e?.history.find((a) => a.status === 'In progress');
  if (!e || !pr) return <NoEntitlement />;
  const p = productOfEnt(e); const pol = pr.policy;
  if (!open) return <><PageHead title="No attempt in progress" back={{ label: 'My Exams', onClick: () => go({ page: 'my-exams' }) }} /><EmptyState icon="clipboard" title="This exam has no open attempt" body="The attempt may already have been submitted." action={<Button onClick={() => go({ page: 'exam', id: e.id })}>Exam details</Button>} /></>;
  const sess: Session = sessions[e.id] ?? newSession(pr, e, open);
  const away = pol.timerOnLeave === 'continues' && (reason === 'closed' || reason === 'refresh' || reason === 'network') ? (reason === 'refresh' ? 20 : 150) : 0;
  const remaining = Math.max(0, sess.remaining - away);
  const deadline = pol.resume === 'within-hours' ? addSec(open.started, (pol.resumeHours ?? 24) * 3600) : null;
  const late = reason === 'late' || (deadline != null && deadline.slice(0, 16) < NOW) || remaining <= 0;
  const TITLE: Record<ResumeReason, [string, string]> = {
    reopen: ['Resume your examination', 'You have an attempt in progress. Reopening it continues the same attempt — no new attempt is used.'],
    closed: ['Your session was interrupted', 'The browser closed during your attempt. Your attempt is still open.'],
    refresh: ['The page was reloaded', 'Your attempt is still open. Reloading doesn’t start a new attempt.'],
    network: ['Connection lost during your exam', 'Your device went offline and the session ended. Answers saved before the drop are kept.'],
    late: ['This attempt can no longer be resumed', ''],
  };
  const [t, b] = TITLE[reason];
  const resume = () => { putS({ ...sess, remaining, elapsed: sess.elapsed + away, awaySec: away, net: 'online', save: sess.pending.length ? 'pending' : sess.save }); setEnts((xs) => xs.map((x) => (x.id === e.id ? { ...x, lastAccess: NOW } : x))); go({ page: 'take', id: e.id }); if (sess.pending.length) setTimeout(() => setS(e.id, (x) => ({ ...x, save: 'saving', saveSeq: x.saveSeq + 1 })), 50); };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead back={{ label: 'My Exams', onClick: () => go({ page: 'my-exams' }) }} title={late ? TITLE.late[0] : t} meta={<MockLabel />} />
      <Panel>
        <div className="flex items-start gap-3"><span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', late ? 'bg-error-50 text-error-700' : reason === 'reopen' ? 'bg-brand-50 text-brand-dark' : 'bg-warning-50 text-warning-700')}><Icon name={late ? 'lock' : reason === 'reopen' ? 'refresh' : 'alert'} size={18} /></span><p className="text-[14px] text-ink-2">{late ? (pol.resume === 'within-hours' ? `The Academy allows resuming within ${pol.resumeHours} hours of starting. That window ended on ${fmtDT(deadline)}, so the attempt was closed and its saved answers were submitted for evaluation.` : 'The time for this attempt ran out while you were away, so it was submitted automatically with the answers saved before the interruption.') : b}</p></div>
        <div className="mt-4"><DList rows={[['Exam', p.title], ['Attempt', `${open.n} of ${e.attempts} · ${open.id}`], ['Remaining time', late ? 'None' : `${timeWords(remaining)}${away ? ` (the timer kept running while you were away)` : pol.timerOnLeave === 'stops' ? ' (the timer stopped while you were away)' : ''}`], ['Last saved response', sess.lastSaved ? `${fmtD(sess.lastSaved)} · ${hms(sess.lastSaved)}` : 'No responses saved yet'], ['Session status', late ? 'Closed — submitted for evaluation' : 'In progress'], ['Exam version', `${e.version.id} v${e.version.v}`]]} /></div>
        {sess.pending.length > 0 && !late && <div className="mt-4"><Alert tone="warning" title={`${sess.pending.length} answer${sess.pending.length > 1 ? 's' : ''} weren’t saved before the interruption`}>They’re still on this device and will sync when you resume.</Alert></div>}
        {late && <div className="mt-4"><Alert tone="info" title="No attempt was lost or added">This attempt counts as attempt {open.n}. Reopening the page doesn’t create another attempt.</Alert></div>}
        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" onClick={() => go({ page: 'my-exams' })}>Back to My Exams</Button>
          {late ? <Button onClick={() => { putS({ ...sess, remaining: 0, status: 'submitted', auto: true, submittedAt: deadline ?? clockOf(sess), stage: 'processing' }); go({ page: 'exam-done', id: e.id }); }}>View submission status</Button> : <Button rightIcon="arrow-right" onClick={resume}>Resume exam</Button>}
        </div>
        {!late && pol.resume === 'within-hours' && deadline && <p className="mt-3 text-[12px] text-ink-3">Resume available until {fmtDT(deadline)}.</p>}
      </Panel>
      <p className="mt-3 text-[11px] text-ink-3">{PROD_NOTE}</p>
      {!leftOf(e) && <span className="sr-only">No attempts remain after this one.</span>}
    </div>
  );
}
