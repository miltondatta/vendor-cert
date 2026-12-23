/* VCS · M13 · Active examination room: header, timer, save status, information bar, question area, navigator, footer controls,
   review panel, instructions, exit, section transition and break, network interruption, submission summary/confirmation and time expiry. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Drawer, EmptyState, Modal, cx, focusRing } from '@/components/ui';
import { fmtD, productAt, sectionsOf } from '@/data/domain/candidate';
import { useCp } from '@/features/candidate/portal/kit';
import { NAV_TEXT, PROD_NOTE, fmtClock, sectionRanges, timeState, timeWords, type Q, type Resp } from '@/data/domain/examProfiles';
import { answered, canEdit, canGo, clockOf, hms, profileOf, qsOf, useEx, type Session } from '@/features/examination/engine';
import { ResponseArea, TYPE_LABEL } from '@/features/examination/questions';
import { ResumeScreen } from '@/features/examination/start';

type Dlg = null | 'nav' | 'review' | 'flagged' | 'help' | 'exit' | 'summary' | 'submit' | 'section-end' | 'netloss';

/* ---------------- small pieces ---------------- */
export function TimerPill({ s, compact }: { s: Session; compact?: boolean }) {
  const st = s.onBreak != null ? 'paused' : s.status === 'expired' ? 'expired' : timeState(s.remaining, s.total);
  const T: Record<string, [string, IconName, string]> = { normal: ['border-line bg-surface text-ink', 'clock', 'Time left'], warning: ['border-warning/40 bg-warning-50 text-warning-700', 'alert', 'Time running low'], critical: ['border-error/50 bg-error-50 text-error-700', 'alert', 'Under 2 minutes'], expired: ['border-error bg-error text-white', 'x-circle', 'Time expired'], paused: ['border-info/40 bg-info-50 text-info-700', 'clock', 'Paused for break'] };
  const [cls, icon, label] = T[st];
  return <div role="timer" aria-label={`${label}: ${timeWords(s.remaining)}`} className={cx('flex shrink-0 items-center gap-2 rounded-control border py-1.5', compact ? 'px-2 sm:px-3' : 'px-3', cls, st === 'critical' && 'ring-2 ring-error/30')}><Icon name={icon} size={compact ? 15 : 16} /><span className="flex flex-col leading-tight"><span className={cx('text-[11px] font-semibold uppercase tracking-wide', compact && st !== 'paused' && st !== 'expired' && 'hidden sm:block')}>{label}</span><span className={cx('font-mono font-semibold tabular', compact ? 'text-[16px]' : 'text-[18px]')}>{fmtClock(s.remaining)}</span></span></div>;
}
export function SaveChip({ s, onRetry, iconOnly }: { s: Session; onRetry: () => void; iconOnly?: boolean }) {
  const n = s.pending.length;
  const M: Record<Session['save'], [IconName, string, string, boolean?]> = {
    idle: ['info', 'No answers yet', 'text-ink-3'], saving: ['refresh', 'Saving…', 'text-ink-2', true], saved: ['check-circle', `Saved ${hms(s.lastSaved)}`, 'text-success-700'],
    failed: ['alert', 'Save failed', 'text-error-700'], offline: ['wifi-off', `Offline · ${n} pending`, 'text-warning-700'], reconnecting: ['refresh', 'Reconnecting…', 'text-warning-700', true],
    syncing: ['refresh', `Syncing ${n}…`, 'text-info-700', true], pending: ['clock', `Pending sync · ${n}`, 'text-warning-700'],
  };
  const [icon, text, cls, spin] = M[s.save];
  return <div className={cx('flex items-center gap-1.5 text-[13px] font-medium', cls)} role="status" aria-live="polite"><Icon name={icon} size={15} className={spin ? 'animate-spin' : ''} /><span className={iconOnly ? 'sr-only' : ''}>{text}</span>{s.save === 'failed' && <button onClick={onRetry} className={cx('ms-1 rounded px-1.5 py-0.5 text-[12px] underline cursor-pointer', focusRing)}>Retry</button>}</div>;
}
type QState = { answered: boolean; visited: boolean; flagged: boolean; current: boolean; locked: boolean; can: { ok: boolean; why: string } };
const qstate = (s: Session, q: Q): QState => ({ answered: answered(s, q), visited: s.visited.includes(q.n), flagged: s.flags.includes(q.n), current: s.current === q.n, locked: q.n <= s.lockedUpTo || (profileOf(s).policy.navigation === 'section' && q.section < s.section), can: canGo(s, q) });
const stateWords = (x: QState) => [x.current && 'current', x.answered ? 'answered' : x.visited ? 'unanswered' : 'not visited', x.flagged && 'flagged for review', x.locked && 'locked'].filter(Boolean).join(', ');
function NavCell({ s, q, onGo }: { s: Session; q: Q; onGo: (n: number) => void }) {
  const x = qstate(s, q);
  return (
    <button onClick={() => x.can.ok && onGo(q.n)} aria-disabled={!x.can.ok} title={x.can.ok ? undefined : x.can.why} aria-label={`Question ${q.n}: ${stateWords(x)}${x.can.ok ? '' : `. ${x.can.why}`}`} aria-current={x.current ? 'step' : undefined}
      className={cx('relative flex h-9 w-full items-center justify-center rounded-[6px] text-[12px] font-semibold tabular', focusRing,
        x.answered ? 'bg-brand-dark text-white' : x.visited ? 'border-2 border-warning bg-surface text-ink' : 'border border-dashed border-ink-3/50 bg-surface text-ink-2',
        x.locked && 'opacity-55', x.current && 'ring-2 ring-ink ring-offset-2', x.can.ok ? 'cursor-pointer hover:brightness-95' : 'cursor-not-allowed')}>
      {q.n}
      {x.flagged && <span className="absolute -end-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-warning-700 text-white"><Icon name="flag" size={9} /></span>}
      {x.locked && <span className="absolute -bottom-1 -end-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink-3 text-white"><Icon name="lock" size={9} /></span>}
    </button>
  );
}
export function Legend() {
  const I = ({ c, children }: { c: string; children?: ReactNode }) => <span className={cx('relative flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] text-[11px] font-bold', c)}>{children}</span>;
  return <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-ink-2">
    <li className="flex items-center gap-1.5"><I c="border border-dashed border-ink-3/50">1</I>Not visited</li>
    <li className="flex items-center gap-1.5"><I c="border-2 border-warning">1</I>Visited, unanswered</li>
    <li className="flex items-center gap-1.5"><I c="bg-brand-dark text-white">1</I>Answered</li>
    <li className="flex items-center gap-1.5"><I c="border border-line"><Icon name="flag" size={10} className="text-warning-700" /></I>Flagged</li>
    <li className="flex items-center gap-1.5"><I c="ring-2 ring-ink ring-offset-1">1</I>Current</li>
    <li className="flex items-center gap-1.5"><I c="bg-surface-2"><Icon name="lock" size={10} /></I>Locked</li>
  </ul>;
}
function Navigator({ s, onGo }: { s: Session; onGo: (n: number) => void }) {
  const pr = profileOf(s); const p = productAt(pr.productId, pr.version); const qs = qsOf(s); const names = sectionsOf(p).map((x) => x.name);
  return (
    <nav aria-label="Question navigation" className="space-y-4">
      <p className="text-[12px] text-ink-2">{NAV_TEXT[pr.policy.navigation]}</p>
      {sectionRanges(p).map((r, i) => { const list = qs.slice(r.from - 1, r.to); const done = list.filter((q) => answered(s, q)).length; return (
        <section key={i} aria-label={`Section ${i + 1}: ${names[i]}`}>
          <h3 className="mb-1.5 flex items-center justify-between gap-2 text-[12px] font-semibold"><span className="truncate">{i + 1}. {names[i]}</span><span className="shrink-0 font-normal text-ink-3">{done}/{list.length}{pr.policy.navigation === 'section' && i < s.section ? ' · locked' : pr.policy.navigation === 'section' && i > s.section ? ' · not open' : ''}</span></h3>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-6">{list.map((q) => <NavCell key={q.n} s={s} q={q} onGo={onGo} />)}</div>
        </section>); })}
      <div className="border-t border-line pt-3"><Legend /></div>
    </nav>
  );
}

/* ======================= Exam room ======================= */
export function ExamRoom({ id }: { id?: string }) {
  const { sessions, setS } = useEx();
  const { ents, go, route, profile, toast } = useCp();
  const s = id ? sessions[id] : undefined;
  const e = ents.find((x) => x.id === id);
  const [dlg, setDlg] = useState<Dlg>((route.dialog as Dlg) ?? null);
  const [filter, setFilter] = useState<'all' | 'answered' | 'unanswered' | 'flagged' | 'notvisited'>(route.dialog === 'flagged' ? 'flagged' : 'all');
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [awayNote, setAwayNote] = useState(!!s?.awaySec);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const mainRef = useRef<HTMLDivElement>(null);
  const S = (f: (x: Session) => Session) => id && setS(id, f);
  // timer
  useEffect(() => {
    if (!s || s.status !== 'active') return;
    const t = setInterval(() => S((x) => {
      if (x.status !== 'active') return x;
      if (x.onBreak != null) return x.onBreak <= 1 ? { ...x, onBreak: null, elapsed: x.elapsed + 1 } : { ...x, onBreak: x.onBreak - 1, elapsed: x.elapsed + 1 };
      const r = x.remaining - 1; return r <= 0 ? { ...x, remaining: 0, elapsed: x.elapsed + 1, status: 'expired' } : { ...x, remaining: r, elapsed: x.elapsed + 1 };
    }), 1000);
    return () => clearInterval(t);
  }, [s?.status, id]); // eslint-disable-line react-hooks/exhaustive-deps
  // autosave (debounced; simulated)
  useEffect(() => {
    if (!s || s.save !== 'saving') return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => S((x) => (x.save !== 'saving' ? x : x.net === 'offline' ? { ...x, save: 'offline' } : x.failNext ? { ...x, save: 'failed', failNext: false } : { ...x, save: 'saved', lastSaved: clockOf(x), pending: [] })), s.slow ? 9000 : 700);
    return () => clearTimeout(saveTimer.current);
  }, [s?.saveSeq, s?.save]); // eslint-disable-line react-hooks/exhaustive-deps
  // network loss → modal once; restore → reconnect → sync (may fail once)
  useEffect(() => { if (s?.net === 'offline' && !s.lossSeen && s.status === 'active') setDlg('netloss'); }, [s?.net]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!s || s.net !== 'online' || !['offline', 'reconnecting', 'pending'].includes(s.save)) return;
    S((x) => ({ ...x, save: 'reconnecting' })); setSyncMsg('Reconnecting…');
    const t1 = setTimeout(() => { S((x) => ({ ...x, save: x.pending.length ? 'syncing' : 'saved' })); setSyncMsg('Syncing your answers…'); }, 900);
    const t2 = setTimeout(() => {
      S((x) => (x.syncFail ? { ...x, save: 'failed', syncFail: false } : { ...x, save: 'saved', pending: [], lastSaved: clockOf(x) }));
      setSyncMsg((m) => m);
    }, 2300);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [s?.net]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!s || !syncMsg) return; if (s.save === 'saved') { setSyncMsg(null); toast({ tone: 'success', title: 'Connection restored', body: 'All answers synced (simulated).' }); } if (s.save === 'failed') setSyncMsg('failed'); }, [s?.save]); // eslint-disable-line react-hooks/exhaustive-deps
  // time expiry → auto submission
  useEffect(() => { if (s?.status !== 'expired') return; setDlg(null); const t = setTimeout(() => { S((x) => ({ ...x, status: 'submitted', auto: true, submittedAt: clockOf(x), stage: 'processing' })); go({ page: 'exam-done', id }); }, 3500); return () => clearTimeout(t); }, [s?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = s ? qsOf(s) : [];
  const counts = useMemo(() => { if (!s) return { a: 0, u: 0, f: 0, nv: 0 }; let a = 0, u = 0, nv = 0; qs.forEach((q) => { if (answered(s, q)) a++; else if (s.visited.includes(q.n)) u++; else nv++; }); return { a, u, f: s.flags.length, nv }; }, [s, qs]);
  if (!e) return <div className="p-6"><EmptyState icon="lock" title="You don’t have access to this exam" action={<Button onClick={() => go({ page: 'my-exams' })}>My Exams</Button>} /></div>;
  if (!s) { const open = e.history.find((a) => a.status === 'In progress'); return <div className="overflow-y-auto p-4 md:p-8">{open ? <ResumeScreen entId={e.id} reason="refresh" /> : <EmptyState icon="clipboard" title="No attempt in progress" body="Start the exam from My Exams." action={<Button onClick={() => go({ page: 'instructions', id: e.id })}>Exam start</Button>} />}</div>; }
  if (s.status === 'submitted') return <div className="p-6"><EmptyState icon="lock" title="This attempt has been submitted" body="Answers can’t be changed after submission." action={<Button onClick={() => go({ page: 'exam-done', id: e.id })}>View submission status</Button>} /></div>;

  const pr = profileOf(s); const pol = pr.policy; const p = productAt(pr.productId, pr.version); const names = sectionsOf(p).map((x) => x.name); const ranges = sectionRanges(p);
  const q = qs[s.current - 1]; const st = qstate(s, q); const editable = canEdit(s, q); const val = s.answers[q.n];
  const secR = ranges[q.section]; const secList = qs.slice(secR.from - 1, secR.to); const secDone = secList.filter((x) => answered(s, x)).length;
  const isLast = s.current === qs.length; const lastInSection = pol.navigation === 'section' && s.current === secR.to && q.section < ranges.length - 1;
  const prior = pr.prior && q.n <= pr.prior.upTo;

  const respond = (r: Resp) => {
    if (!editable) return;
    S((x) => { const answers = { ...x.answers }; if (r == null) delete answers[q.n]; else answers[q.n] = r; return { ...x, answers, pending: x.pending.includes(q.n) ? x.pending : [...x.pending, q.n], saveSeq: x.saveSeq + 1, save: x.net === 'offline' ? 'offline' : 'saving' }; });
  };
  const goTo = (n: number) => { const t = qs[n - 1]; if (!t || !canGo(s, t).ok) return; S((x) => ({ ...x, current: n, visited: x.visited.includes(n) ? x.visited : [...x.visited, n] })); setDlg(null); mainRef.current?.scrollTo({ top: 0 }); };
  const next = () => {
    if (lastInSection) { setDlg('section-end'); return; }
    if (isLast) { setDlg('summary'); return; }
    if (!pol.unansweredAllowed && !answered(s, q)) return;
    const n = s.current + 1;
    S((x) => ({ ...x, current: n, lockedUpTo: pol.navigation === 'linear' ? x.current : x.lockedUpTo, visited: x.visited.includes(n) ? x.visited : [...x.visited, n] })); mainRef.current?.scrollTo({ top: 0 });
  };
  const saveNext = () => { if (s.pending.includes(q.n) && s.net === 'online') S((x) => ({ ...x, save: 'saving', saveSeq: x.saveSeq + 1 })); next(); };
  const prevOk = pol.navigation === 'free' ? s.current > 1 : pol.navigation === 'section' ? s.current > secR.from : false;
  const prevWhy = pol.navigation === 'linear' ? 'This exam doesn’t allow going back.' : pol.navigation === 'section' && s.current === secR.from ? 'This is the first question in the section.' : '';
  const flag = () => { if (!pol.markReview) return; S((x) => ({ ...x, flags: x.flags.includes(q.n) ? x.flags.filter((f) => f !== q.n) : [...x.flags, q.n] })); };
  const retry = () => S((x) => ({ ...x, save: x.net === 'offline' ? 'offline' : 'saving', saveSeq: x.saveSeq + 1 }));
  const finishSection = (takeBreak: boolean) => { const ns = q.section + 1; const first = ranges[ns].from; S((x) => ({ ...x, section: ns, current: first, visited: x.visited.includes(first) ? x.visited : [...x.visited, first], onBreak: takeBreak ? pol.breakMin * 60 : null, breakUsed: x.breakUsed || takeBreak })); setDlg(null); };
  const submit = () => { S((x) => ({ ...x, status: 'submitted', submittedAt: clockOf(x), stage: 'processing' })); go({ page: 'exam-done', id }); };
  const unansweredList = qs.filter((x) => !answered(s, x));
  const reviewList = qs.filter((x) => { const y = qstate(s, x); return filter === 'all' || (filter === 'answered' ? y.answered : filter === 'flagged' ? y.flagged : filter === 'notvisited' ? !y.visited : !y.answered && y.visited); });
  const name = `${profile.first} ${profile.last}`;
  const offline = s.net === 'offline';

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-app">
      {/* 6.1 header */}
      <header className="z-20 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-2 py-2 sm:flex-nowrap sm:gap-2 sm:px-3 md:gap-3 md:px-5">
          <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-control bg-brand-dark text-white sm:flex" aria-label="VCS"><Icon name="badge-check" size={18} /></span>
          <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto"><p className="truncate text-[13px] font-semibold leading-tight md:text-[15px]">{p.title}</p><p className="hidden truncate text-[12px] text-ink-3 sm:block">Mock exam · attempt {s.n} · {s.attemptId} · not an official certification exam</p></div>
          <TimerPill s={s} compact />
          <div className="hidden min-w-[130px] md:block"><SaveChip s={s} onRetry={retry} /></div>
          <div className="ms-auto md:hidden"><SaveChip s={s} onRetry={retry} iconOnly /></div>
          <Button size="sm" variant="ghost" leftIcon="help" onClick={() => setDlg('help')} aria-label="Exam instructions" className="w-8 px-0! lg:w-auto lg:px-3!"><span className="hidden lg:inline">Instructions</span></Button>
          <Button size="sm" variant="ghost" leftIcon="list" onClick={() => { setFilter('all'); setDlg('review'); }} aria-label="Review questions" className="w-8 px-0! lg:w-auto lg:px-3!"><span className="hidden lg:inline">Review</span></Button>
          {pol.exit === 'warn' && <Button size="sm" variant="ghost" leftIcon="logout" onClick={() => setDlg('exit')} aria-label="Exit exam" className="w-8 px-0! lg:w-auto lg:px-3!"><span className="hidden lg:inline">Exit</span></Button>}
          <span className="hidden items-center gap-2 border-s border-line ps-3 xl:flex"><Avatar name={name} size={28} /><span className="text-[13px] font-medium">{name}</span></span>
        </div>
        {/* 6.2 information bar */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-2 px-3 py-1.5 text-[12px] md:px-5">
          <span><span className="text-ink-3">Section {q.section + 1} of {ranges.length}:</span> <b>{names[q.section]}</b></span>
          <span><span className="text-ink-3">Question</span> <b className="tabular">{q.n}</b> <span className="text-ink-3">of {qs.length}</span></span>
          {pol.showMarks ? <span><span className="text-ink-3">Marks:</span> <b>{q.marks}</b></span> : <span className="text-ink-3">Marks hidden by the Academy</span>}
          <span className="flex min-w-[140px] flex-1 items-center gap-2 sm:max-w-xs"><span className="shrink-0 text-ink-3">Section progress</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Section progress" aria-valuenow={secDone} aria-valuemin={0} aria-valuemax={secList.length}><span className="block h-full bg-brand" style={{ width: `${(secDone / secList.length) * 100}%` }} /></span><span className="shrink-0 tabular">{secDone}/{secList.length}</span></span>
        </div>
        {offline && <div role="alert" className="flex flex-wrap items-center gap-2 border-t border-warning/30 bg-warning-50 px-3 py-2 text-[13px] text-warning-700 md:px-5"><Icon name="wifi-off" size={15} />You’re offline. Keep answering — {s.pending.length} answer{s.pending.length === 1 ? '' : 's'} will sync when the connection returns. Last saved {hms(s.lastSaved)}. The timer keeps running.</div>}
        {s.save === 'failed' && !offline && <div role="alert" className="flex flex-wrap items-center gap-2 border-t border-error/30 bg-error-50 px-3 py-2 text-[13px] text-error-700 md:px-5"><Icon name="alert" size={15} />We couldn’t save {s.pending.length} answer{s.pending.length === 1 ? '' : 's'}. Your answers are still shown here. <button onClick={retry} className={cx('font-semibold underline cursor-pointer', focusRing)}>Retry now</button></div>}
        {timeState(s.remaining, s.total) === 'critical' && s.status === 'active' && <div role="alert" className="border-t border-error/30 bg-error-50 px-3 py-1.5 text-[13px] font-medium text-error-700 md:px-5">Less than 2 minutes left. Saved answers will be submitted automatically when time runs out.</div>}
      </header>

      <div className="flex min-h-0 flex-1">
        <div ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
          <main className="mx-auto w-full max-w-[920px] px-3 py-4 md:px-6 md:py-6">
            {awayNote && s.awaySec ? <div className="mb-3"><Alert tone="warning" title="Welcome back" onClose={() => setAwayNote(false)}>The timer kept running while you were away ({timeWords(s.awaySec)}, simulated).</Alert></div> : null}
            {s.onBreak != null ? (
              <section className="rounded-card border border-info/30 bg-surface p-6 text-center shadow-card"><Icon name="clock" size={28} className="mx-auto text-info-700" /><h1 className="mt-2 text-[20px] font-semibold">Break between sections</h1><p className="mt-1 text-[14px] text-ink-2">The exam timer is paused. Your break ends in <b className="font-mono tabular">{fmtClock(s.onBreak)}</b>, then Section {s.section + 1} starts automatically.</p><p className="mt-1 text-[13px] text-ink-3">Exam time left: {timeWords(s.remaining)}</p><Button className="mt-4" onClick={() => S((x) => ({ ...x, onBreak: null }))}>Start Section {s.section + 1} now</Button></section>
            ) : (
              <article aria-labelledby="qhead" className="rounded-card border border-line bg-surface p-4 shadow-card md:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 id="qhead" className="text-[16px] font-semibold">Question {q.n}</h1>
                  <Badge tone="neutral">{TYPE_LABEL[q.type]}</Badge>
                  {st.flagged && <Badge tone="warning"><Icon name="flag" size={11} className="me-1" />Flagged</Badge>}
                  {(st.locked || prior) && <Badge tone="neutral"><Icon name="lock" size={11} className="me-1" />Locked</Badge>}
                  {q.manual && <Badge tone="info">Marked by a reviewer</Badge>}
                  {pol.showMarks && <span className="ms-auto text-[12px] text-ink-3">{q.marks} mark</span>}
                </div>
                {q.scenario ? (
                  <div className="mt-4 grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
                    <section aria-label="Scenario" className="rounded-control border border-line bg-surface-2 p-4 lg:max-h-[60vh] lg:overflow-y-auto"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Scenario</p><h2 className="mt-1 text-[15px] font-semibold">{q.scenario.title}</h2><p className="mt-2 text-[14px] leading-6 text-ink-2">{q.scenario.body}</p>{q.scenario.info && <div className="mt-3 flex h-24 items-center justify-center rounded-control border border-dashed border-line bg-surface text-[12px] text-ink-3"><Icon name="file" size={15} className="me-1.5" />{q.scenario.info}</div>}<p className="mt-2 text-[12px] text-ink-3">Linked questions: {qs.filter((x) => x.scenario?.id === q.scenario!.id).map((x) => x.n).join(', ')}</p></section>
                    <div><QBody q={q} /><div className="mt-4"><ResponseArea q={q} value={val} onChange={respond} disabled={!editable} /></div></div>
                  </div>
                ) : (<><QBody q={q} /><div className="mt-4">{prior ? <p className="rounded-control border border-line bg-surface-2 p-4 text-[14px] text-ink-2"><Icon name="lock" size={14} className="me-1.5 inline" />You answered this question in an earlier session. It’s locked because this exam doesn’t allow returning to questions.</p> : <ResponseArea q={q} value={val} onChange={respond} disabled={!editable} />}</div></>)}
                {!editable && !prior && s.status === 'active' && <p className="mt-3 text-[12px] text-ink-3">{st.locked ? 'This question is locked by the exam’s navigation rules.' : 'Editing is closed.'}</p>}
                {(q.type === 'short' || q.type === 'essay') && editable && <p className="mt-2 text-[12px] text-ink-3">Drafts save automatically as you type ({s.save === 'saving' ? 'saving…' : s.lastSaved ? `last saved ${hms(s.lastSaved)}` : 'not saved yet'}).</p>}
              </article>
            )}
            <p className="mt-4 text-center text-[11px] text-ink-3">{PROD_NOTE}</p>
          </main>
        </div>
        <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-s border-line bg-surface p-4 lg:block" aria-label="Questions">
          <div className="mb-3 grid grid-cols-3 gap-1.5 text-center text-[11px]"><div className="rounded-control bg-surface-2 py-1.5"><b className="block text-[15px] tabular">{counts.a}</b>Answered</div><div className="rounded-control bg-surface-2 py-1.5"><b className="block text-[15px] tabular">{counts.u + counts.nv}</b>Unanswered</div><div className="rounded-control bg-surface-2 py-1.5"><b className="block text-[15px] tabular">{counts.f}</b>Flagged</div></div>
          <Navigator s={s} onGo={goTo} />
        </aside>
      </div>

      {/* 6.5 footer controls */}
      <footer className="z-20 border-t border-line bg-surface px-3 py-2 md:px-5">
        <div className="hidden items-center gap-2 md:flex">
          <span title={prevOk ? undefined : prevWhy}><Button variant="outline" leftIcon="chevron-left" disabled={!prevOk || s.onBreak != null} onClick={() => goTo(s.current - 1)}>Previous</Button></span>
          <Button variant="ghost" disabled={!editable || val == null} onClick={() => respond(null)}>Clear response</Button>
          <span title={pol.markReview ? undefined : 'Flagging isn’t available: this exam doesn’t allow returning to questions.'}><Button variant="ghost" leftIcon="flag" disabled={!pol.markReview || s.onBreak != null || s.status !== 'active'} aria-pressed={st.flagged} onClick={flag}>{st.flagged ? 'Remove flag' : 'Flag for review'}</Button></span>
          <span className="ms-auto" />
          <Button variant="outline" disabled={s.onBreak != null || s.status !== 'active' || (!pol.unansweredAllowed && !answered(s, q))} onClick={next}>{lastInSection ? 'Finish section' : isLast ? 'Review & submit' : 'Next'}</Button>
          {!isLast && !lastInSection && <Button rightIcon="chevron-right" disabled={s.onBreak != null || s.status !== 'active'} onClick={saveNext}>Save and Next</Button>}
          <Button variant="secondary" disabled={s.status !== 'active'} onClick={() => setDlg('summary')}>Submit Examination</Button>
        </div>
        <div className="grid grid-cols-4 gap-1.5 md:hidden">
          <Button size="sm" variant="outline" disabled={!prevOk || s.onBreak != null} onClick={() => goTo(s.current - 1)} aria-label="Previous question"><Icon name="chevron-left" size={16} /><span className="ms-0.5">Prev</span></Button>
          <Button size="sm" variant={st.flagged ? 'secondary' : 'ghost'} disabled={!pol.markReview || s.onBreak != null} onClick={flag} aria-pressed={st.flagged} aria-label={pol.markReview ? (st.flagged ? 'Remove flag' : 'Flag for review') : 'Flagging not available for this exam'}><Icon name="flag" size={15} /><span className="ms-1">{st.flagged ? 'Unflag' : 'Flag'}</span></Button>
          <Button size="sm" variant="ghost" onClick={() => setDlg('nav')} aria-label="Open question navigation">{q.n}/{qs.length}</Button>
          <Button size="sm" disabled={s.onBreak != null || s.status !== 'active'} onClick={saveNext}>{lastInSection ? 'Finish' : isLast ? 'Submit' : 'Next'}<Icon name="chevron-right" size={16} /></Button>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 md:hidden"><button disabled={!editable || val == null} onClick={() => respond(null)} className={cx('text-[12px] text-ink-2 underline disabled:opacity-40 cursor-pointer', focusRing)}>Clear response</button><button onClick={() => setDlg('summary')} className={cx('text-[12px] font-semibold text-brand-dark underline cursor-pointer', focusRing)}>Submit examination</button></div>
      </footer>

      {/* navigator drawer (tablet/mobile) */}
      <Drawer open={dlg === 'nav'} onClose={() => setDlg(null)} title="Questions" description={`${counts.a} answered · ${counts.u + counts.nv} unanswered · ${counts.f} flagged`}><Navigator s={s} onGo={goTo} /></Drawer>

      {/* 12/15 · review panel */}
      <Drawer open={dlg === 'review' || dlg === 'flagged'} onClose={() => setDlg(null)} title="Question review" description="Your progress. Correct answers aren’t shown during the exam." width="max-w-lg"
        footer={<><Button variant="outline" onClick={() => setDlg(null)}>Back to question</Button><Button onClick={() => setDlg('summary')}>Submit Examination</Button></>}>
        <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">{[['Total', qs.length], ['Answered', counts.a], ['Unanswered', counts.u], ['Flagged', counts.f], ['Not visited', counts.nv]].map(([l, v]) => <div key={l as string} className="rounded-control bg-surface-2 px-1 py-2"><b className="block text-[16px] tabular">{v}</b>{l}</div>)}</div>
        <div role="tablist" aria-label="Filter questions" className="mt-3 flex flex-wrap gap-1">{([['all', 'All'], ['answered', 'Answered'], ['unanswered', 'Unanswered'], ['flagged', 'Flagged'], ['notvisited', 'Not visited']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={cx('rounded-full px-3 py-1 text-[12px] font-medium cursor-pointer', focusRing, filter === k ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 hover:bg-line')}>{l}</button>)}</div>
        {!pol.markReview && filter === 'flagged' && <div className="mt-3"><Alert tone="info" title="Flagging isn’t available">This exam doesn’t allow returning to questions, so there’s nothing to flag.</Alert></div>}
        <ul className="mt-3 divide-y divide-line">{reviewList.slice(0, 150).map((x) => { const y = qstate(s, x); return (
          <li key={x.n} className="flex items-center gap-3 py-2"><span className="w-10 shrink-0 text-[13px] font-semibold tabular">Q{x.n}</span><span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{x.placeholder ? `Sample item · ${names[x.section]}` : x.text}</span><span className="flex flex-wrap gap-1 pt-0.5">{y.answered ? <Badge tone="success">Answered</Badge> : y.visited ? <Badge tone="warning">Unanswered</Badge> : <Badge tone="neutral">Not visited</Badge>}{y.flagged && <Badge tone="warning"><Icon name="flag" size={10} className="me-1" />Flagged</Badge>}{y.locked && <Badge tone="neutral">Locked</Badge>}</span></span>
            {y.can.ok ? <Button size="sm" variant="ghost" onClick={() => goTo(x.n)}>Go</Button> : <span className="max-w-[140px] text-end text-[11px] text-ink-3">{y.can.why}</span>}</li>); })}</ul>
        {!reviewList.length && <EmptyState compact icon="search" title="No questions in this view" />}
        {reviewList.length > 150 && <p className="mt-2 text-[12px] text-ink-3">Showing the first 150. Use the question grid for the rest.</p>}
      </Drawer>

      {/* 16 · instructions */}
      <Drawer open={dlg === 'help'} onClose={() => setDlg(null)} title="Exam instructions" description="Your answer stays as it is while this panel is open." width="max-w-lg">
        <div className="space-y-4 text-[14px]">
          {[['clock', 'Duration', `${timeWords(s.total)} in total. ${pol.timerOnLeave === 'continues' ? 'The timer keeps running if you leave or lose connection.' : 'The timer stops if you leave; resume within 24 hours of starting.'}`],
            ['list', 'Navigation', NAV_TEXT[pol.navigation]],
            ['edit', 'Changing answers', pol.changeAnswers ? 'Change any answer while its question is open to you. Clear response removes it.' : 'Answers are final once you press Next.'],
            ['check-circle', 'Autosave', 'Each answer saves automatically a moment after you change it. The status in the header shows Saving, Saved or a problem with a Retry option.'],
            ['upload', 'Submitting', 'Use Submit Examination when you’re done. You’ll see a summary of unanswered and flagged questions first. Submission is final.'],
            ['alert', 'When time runs out', pol.autoSubmit ? 'Editing stops and your saved answers are submitted automatically. Time can’t be extended.' : 'Editing stops.'],
            ['flag', 'Flag for review', pol.markReview ? 'Flag questions to find them quickly in Review.' : 'Not available in this exam because questions can’t be revisited.'],
            ['logout', 'Leaving', pol.exit === 'prohibited' ? 'There’s no exit button in this exam. If your browser closes, reopen the exam from My Exams while time remains.' : `Exit is allowed with a warning. ${pol.timerOnLeave === 'continues' ? 'The timer keeps running.' : 'The timer stops.'}`],
            ['grid', 'Available controls', 'Previous · Next · Save and Next · Flag · Clear response · Review · Submit. Keyboard: Tab to move, Space or Enter to choose.'],
          ].map(([icon, t, b]) => <div key={t} className="flex gap-3"><Icon name={icon as IconName} size={17} className="mt-0.5 shrink-0 text-brand-dark" /><div><p className="font-semibold">{t}</p><p className="text-ink-2">{b}</p></div></div>)}
          <p className="rounded-control bg-surface-2 p-3 text-[12px] text-ink-3">{PROD_NOTE}</p>
        </div>
      </Drawer>

      {/* 24 · exit */}
      <Modal open={dlg === 'exit'} onClose={() => setDlg(null)} title="Leave the exam?" icon="logout" tone="warning" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Stay in exam</Button><Button variant="destructive" onClick={() => go({ page: 'my-exams' })}>Leave exam</Button></>}>
        <ul className="space-y-2 text-[14px] text-ink-2">
          <li className="flex gap-2"><Icon name="clock" size={15} className="mt-0.5 text-warning-700" />{pol.timerOnLeave === 'continues' ? `The timer keeps running while you’re away. ${timeWords(s.remaining)} left now.` : `The timer stops while you’re away. You can resume until 24 hours after you started.`}</li>
          <li className="flex gap-2"><Icon name="check-circle" size={15} className="mt-0.5 text-success-700" />Saved answers are kept{s.pending.length ? `, except ${s.pending.length} not yet saved` : ''}.</li>
          <li className="flex gap-2"><Icon name="refresh" size={15} className="mt-0.5 text-brand-dark" />This attempt stays open. Reopen it from My Exams to continue — it won’t use another attempt.</li>
          <li className="flex gap-2"><Icon name="info" size={15} className="mt-0.5 text-ink-3" />Pausing isn’t available in this exam.</li>
        </ul>
      </Modal>

      {/* section transition */}
      <Modal open={dlg === 'section-end'} onClose={() => setDlg(null)} title={`Finish Section ${q.section + 1}?`} icon="layers" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Return to section</Button>{pol.pause === 'between-sections' && !s.breakUsed && <Button variant="secondary" onClick={() => finishSection(true)}>Finish and take a {pol.breakMin}-min break</Button>}<Button onClick={() => finishSection(false)}>Finish section</Button></>}>
        <div className="space-y-3 text-[14px]"><p>You’ve answered {secDone} of {secList.length} questions in <b>{names[q.section]}</b>.</p>{secList.length - secDone > 0 && <Alert tone="warning" title={`${secList.length - secDone} unanswered in this section`}>Unanswered questions score zero.</Alert>}<p className="text-ink-2">Once you finish a section you can’t return to it. Next: Section {q.section + 2} — {names[q.section + 1]}.</p>{pol.pause === 'between-sections' && <p className="text-ink-2">{s.breakUsed ? 'You’ve already used your break.' : `You can take one break of up to ${pol.breakMin} minutes between sections. The timer stops during the break.`}</p>}</div>
      </Modal>

      {/* 20 · network interruption */}
      <Modal open={dlg === 'netloss'} onClose={() => { S((x) => ({ ...x, lossSeen: true })); setDlg(null); }} title="Connection lost" icon="wifi-off" tone="warning" footer={<><Button variant="outline" onClick={() => { S((x) => ({ ...x, lossSeen: true, save: 'reconnecting' })); setTimeout(() => S((x) => (x.net === 'offline' ? { ...x, save: 'offline' } : x)), 1200); setDlg(null); }}>Try to reconnect</Button><Button onClick={() => { S((x) => ({ ...x, lossSeen: true })); setDlg(null); }}>Keep working</Button></>}>
        <div className="space-y-3 text-[14px]"><p>Your device is offline. You can keep answering: changes stay on this device and sync when the connection returns.</p>
          <ul className="space-y-1 text-ink-2"><li>Last successful save: <b>{hms(s.lastSaved)}</b></li><li>Answers not yet saved: <b>{s.pending.length}</b></li><li>Timer: keeps running ({timeWords(s.remaining)} left)</li></ul>
          {s.pending.length > 0 && <Alert tone="warning" title="Unsaved answers">Don’t close this tab until your answers have synced.</Alert>}</div>
      </Modal>
      {/* 21 · reconnection and sync */}
      {syncMsg && <div role="status" className="fixed inset-x-3 top-24 z-40 mx-auto max-w-md rounded-card border border-line bg-surface p-4 shadow-pop">{syncMsg === 'failed' ? <><p className="flex items-center gap-2 font-semibold text-error-700"><Icon name="alert" size={16} />Sync failed</p><p className="mt-1 text-[13px] text-ink-2">{s.pending.length} answer{s.pending.length === 1 ? '' : 's'} couldn’t be synced. They’re still on this device.</p><div className="mt-3 flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setSyncMsg(null)}>Dismiss</Button><Button size="sm" onClick={() => { setSyncMsg('Syncing your answers…'); retry(); }}>Retry sync</Button></div></> : <><p className="flex items-center gap-2 font-semibold"><Icon name="refresh" size={16} className="animate-spin text-brand-dark" />{syncMsg}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className={cx('h-full bg-brand transition-all duration-1000', s.save === 'syncing' ? 'w-3/4' : 'w-1/4')} /></div><p className="mt-1 text-[12px] text-ink-3">{s.pending.length} answer{s.pending.length === 1 ? '' : 's'} to sync</p></>}</div>}

      {/* 25 · submission summary */}
      <Modal open={dlg === 'summary'} onClose={() => setDlg(null)} size="lg" title="Submission summary" icon="clipboard" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Return to examination</Button><Button onClick={() => setDlg('submit')}>Submit examination</Button></>}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">{[['Total questions', qs.length, ''], ['Answered', counts.a, 'text-success-700'], ['Unanswered', counts.u + counts.nv, counts.u + counts.nv ? 'text-warning-700' : ''], ['Flagged', counts.f, counts.f ? 'text-warning-700' : ''], ['Time left', fmtClock(s.remaining), '']].map(([l, v, c]) => <div key={l as string} className="rounded-control border border-line p-2.5"><b className={cx('block text-[18px] tabular', c as string)}>{v}</b><span className="text-[12px] text-ink-3">{l}</span></div>)}</div>
          {unansweredList.length > 0 && <div><p className="mb-1.5 text-[13px] font-semibold text-warning-700">Unanswered questions ({unansweredList.length})</p><div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">{unansweredList.slice(0, 120).map((x) => { const ok = canGo(s, x).ok; return <button key={x.n} disabled={!ok} onClick={() => goTo(x.n)} title={ok ? `Go to question ${x.n}` : canGo(s, x).why} className={cx('h-8 min-w-9 rounded-[6px] border-2 border-warning px-1.5 text-[12px] font-semibold tabular', focusRing, ok ? 'cursor-pointer hover:bg-warning-50' : 'cursor-not-allowed opacity-50')}>{x.n}</button>; })}</div>{pol.navigation !== 'free' && <p className="mt-1 text-[12px] text-ink-3">Greyed-out questions are locked by this exam’s navigation rules.</p>}</div>}
          {s.flags.length > 0 && <p className="text-[13px] text-ink-2"><Icon name="flag" size={13} className="me-1 inline text-warning-700" />Flagged: {[...s.flags].sort((a, b) => a - b).join(', ')}</p>}
          {pol.navigation === 'section' && s.section < ranges.length - 1 && <Alert tone="warning" title="Later sections not started">Submitting now ends the exam, including Sections {s.section + 2}–{ranges.length}.</Alert>}
        </div>
      </Modal>
      {/* 26 · confirmation */}
      <Modal open={dlg === 'submit'} onClose={() => setDlg(null)} title="Are you sure you want to submit your examination?" icon="alert" tone="warning" footer={<><Button variant="outline" onClick={() => setDlg(null)}>Return to Examination</Button><Button disabled={offline} onClick={submit}>Confirm Submission</Button></>}>
        <div className="space-y-3 text-[14px]">
          {counts.u + counts.nv > 0 ? <Alert tone="warning" title={`${counts.u + counts.nv} question${counts.u + counts.nv === 1 ? '' : 's'} unanswered`}>Unanswered questions score zero.</Alert> : <p className="text-success-700">All questions have an answer.</p>}
          <p className="text-ink-2">Submission is final. You won’t be able to change any answer, and the attempt ({s.attemptId}) will be closed.</p>
          {offline && <Alert tone="error" title="You’re offline">Reconnect to submit, so your final answers reach the exam service.</Alert>}
          {!offline && s.pending.length > 0 && <p className="text-[13px] text-ink-3">{s.pending.length} recent answer{s.pending.length === 1 ? '' : 's'} will be saved before submission.</p>}
        </div>
      </Modal>
      {/* 28 · time expired */}
      {s.status === 'expired' && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4"><div role="alertdialog" aria-modal="true" aria-labelledby="exp-t" className="w-full max-w-md rounded-card bg-surface p-6 text-center shadow-pop"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-error-50 text-error-700"><Icon name="clock" size={24} /></span><h2 id="exp-t" className="mt-3 text-[20px] font-semibold">Time is up</h2><p className="mt-2 text-[14px] text-ink-2">Editing is closed. Your saved answers are being submitted for evaluation. Time can’t be extended.</p>{s.pending.length > 0 && <p className="mt-2 text-[13px] text-warning-700">{s.pending.length} answer{s.pending.length === 1 ? '' : 's'} changed after the last save. In the live service only answers saved by the deadline are evaluated.</p>}<div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full w-2/3 animate-pulse bg-brand" /></div><p className="mt-2 text-[12px] text-ink-3">Submitting automatically…</p></div></div>}
      <span className="sr-only" aria-live="assertive">{timeState(s.remaining, s.total) === 'warning' && s.remaining % 60 === 0 ? `${Math.round(s.remaining / 60)} minutes left` : timeState(s.remaining, s.total) === 'critical' && s.remaining === 120 ? 'Two minutes left' : ''}</span>
      <span className="hidden">{fmtD(s.startedAt)}</span>
    </div>
  );
}
function QBody({ q }: { q: Q }) {
  return <div className="mt-3">
    <p className="text-[16px] leading-7 text-ink">{q.text}</p>
    {q.instructions && <p className="mt-1.5 text-[13px] text-ink-2"><Icon name="info" size={13} className="me-1 inline text-ink-3" />{q.instructions}</p>}
    {q.image && <div className="mt-3 flex h-36 items-center justify-center rounded-control border border-dashed border-line bg-surface-2 text-[12px] text-ink-3" role="img" aria-label={q.image}><Icon name="file" size={16} className="me-1.5" />{q.image}</div>}
  </div>;
}
