/* VCS · M12 · My Exams (tabs), exam details and pre-exam instructions. The exam interface itself is Milestone 13. */
import { newAttemptId } from '@/features/examination/engine';
import { reviewAccess } from '@/features/candidate/portal/results';
import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Modal, Skeleton, Tooltip, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, TabStrip } from '@/features/admin/core/kit';
import { EVAL, NOW, categoryOf, fmtD, fmtDT, leftOf, mins, productOfEnt, reviewOf, scoreOf, sectionsOf, statusOf, academyOf, versionOf, type EStatus, type Entitlement } from '@/data/domain/candidate';
import { DList, Disclaimer, LoadError, MockLabel, PageHead, Panel, ProductIcon, ResultBadge, SampleTag, StatusBadge, accessText, attemptsText, useCp, useLoading } from '@/features/candidate/portal/kit';

/** Why an action is unavailable — null when allowed. Every Start/Retake path goes through this. */
export function startBlock(e: Entitlement): string | null {
  const s = statusOf(e);
  if (s === 'Expired') return `Access ended on ${fmtD(e.expires)}. Buy the exam again to start a new attempt.`;
  if (e.history.some((a) => a.status === 'In progress')) return 'You already have an attempt in progress. Continue it first.';
  if (leftOf(e) === 0) return `All ${e.attempts} attempts have been used.`;
  return null;
}
export function windowState(e: Entitlement) {
  if (!e.scheduled) return null;
  const from = `${e.scheduled.date}T${e.scheduled.from}`, to = `${e.scheduled.date}T${e.scheduled.to}`;
  return NOW < from ? { state: 'upcoming' as const, text: `Opens ${fmtD(e.scheduled.date)} · ${e.scheduled.from}–${e.scheduled.to}` } : NOW > to ? { state: 'missed' as const, text: `Window closed ${fmtDT(to)}` } : { state: 'open' as const, text: `Open now until ${e.scheduled.to}` };
}
export function Guard({ reason, children }: { reason: string | null; children: ReactNode }) {
  return reason ? <Tooltip label={reason}><span className="inline-flex">{children}</span></Tooltip> : <>{children}</>;
}

/* ======================= 9–13 · My Exams ======================= */
type Tab = 'All' | EStatus;
export function MyExams() {
  const { ents, route, go, dataMode } = useCp();
  const loading = useLoading('my');
  const [tab, setTab] = useState<Tab>((route.tab as Tab) ?? 'All');
  if (dataMode === 'error') return <><PageHead title="My Exams" /><LoadError what="your exams" /></>;
  const count = (t: Tab) => (t === 'All' ? ents.length : ents.filter((e) => statusOf(e) === t).length);
  const list = ents.filter((e) => tab === 'All' || statusOf(e) === tab).sort((a, b) => (a.lastAccess < b.lastAccess ? 1 : -1));
  const EMPTY: Record<Tab, [string, string]> = { All: ['You haven’t got any exams yet', 'Exams you buy or get through an access code or subscription appear here.'], 'Not started': ['No unstarted exams', 'Every exam you own has at least one attempt.'], 'In progress': ['No attempts in progress', 'Start or retake an exam to see it here.'], Completed: ['No completed exams yet', 'Exams move here after you submit an attempt.'], Expired: ['No expired access', 'Exams move here when their access period ends.'] };
  return (
    <div>
      <PageHead title="My Exams" meta={<SampleTag />} description="Exams you can take, with your access period and attempts." actions={<Button leftIcon="search" variant="outline" onClick={() => go({ page: 'explore' })}>Explore Exams</Button>} />
      <div className="mb-4"><TabStrip label="Filter exams by status" value={tab} onChange={setTab} tabs={([['All', 'grid'], ['Not started', 'clock'], ['In progress', 'refresh'], ['Completed', 'check-circle'], ['Expired', 'lock']] as [Tab, 'grid'][]).map(([v, icon]) => ({ value: v, label: v, count: count(v), icon }))} /></div>
      {loading ? <div className="grid gap-3 lg:grid-cols-2">{[1, 2].map((i) => <Skeleton key={i} className="h-48 w-full" />)}</div>
        : list.length ? <div className="grid gap-3 [&>*]:min-w-0 lg:grid-cols-2">{list.map((e) => <MyExamCard key={e.id} e={e} />)}</div>
        : <EmptyState icon="clipboard" title={EMPTY[tab][0]} body={EMPTY[tab][1]} action={tab === 'All' ? <Button onClick={() => go({ page: 'explore' })}>Explore Exams</Button> : <Button variant="outline" onClick={() => setTab('All')}>Show all exams</Button>} />}
      <Disclaimer className="mt-4" />
    </div>
  );
}
function MyExamCard({ e }: { e: Entitlement }) {
  const { go } = useCp();
  const p = productOfEnt(e); const s = statusOf(e); const open = e.history.find((a) => a.status === 'In progress'); const block = startBlock(e); const submitted = e.history.filter((a) => a.status === 'Submitted'); const win = windowState(e);
  return (
    <article className={cx('flex flex-col rounded-card border bg-surface p-4 shadow-card', s === 'Expired' ? 'border-line opacity-90' : 'border-line')}>
      <div className="flex items-start gap-3"><ProductIcon p={p} />
        <div className="min-w-0 flex-1"><button onClick={() => go({ page: 'exam', id: e.id })} className={cx('text-start text-[15px] font-semibold leading-5 hover:underline cursor-pointer', focusRing)}>{p.title}</button><p className="mt-0.5 text-[13px] text-ink-2">{academyOf(p.academyId).name} · {p.type}</p></div>
        <StatusBadge s={s} /></div>
      {e.org && <p className="mt-2 inline-flex items-center gap-1.5 self-start rounded-full bg-info-50 px-2.5 py-0.5 text-[12px] font-medium text-info-700"><Icon name="building" size={12} />Assigned by {e.org.name} · due {fmtD(e.org.deadline)}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
        <div><dt className="text-ink-3">{e.source === 'Purchase' ? 'Purchased' : e.source === 'Subscription' ? 'Included from' : e.source === 'Organization' ? 'Assigned' : 'Redeemed'}</dt><dd className="font-medium">{fmtD(e.purchased)}{e.source !== 'Purchase' && e.source !== 'Organization' && <span className="ms-1 text-ink-3">({e.source.toLowerCase()})</span>}</dd></div>
        <div><dt className="text-ink-3">Access</dt><dd className={cx('font-medium', s === 'Expired' && 'text-error-700')}>{accessText(e)}</dd></div>
        <div><dt className="text-ink-3">Attempts</dt><dd className="font-medium">{attemptsText(e)}</dd></div>
        <div><dt className="text-ink-3">Last accessed</dt><dd className="font-medium">{fmtD(e.lastAccess)}</dd></div>
      </dl>
      {open && <p className="mt-3 rounded-control bg-info-50 px-3 py-2 text-[12px] text-info-700">Attempt {open.n} in progress · {open.answered}/{p.questions} answered · started {fmtDT(open.started)}</p>}
      {win && <p className="mt-3 inline-flex items-center gap-1.5 rounded-control bg-warning-50 px-3 py-2 text-[12px] text-warning-700"><Icon name="calendar" size={13} />Scheduled · {win.text}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {open && <Button size="sm" onClick={() => go({ page: 'instructions', id: e.id })}>Continue</Button>}
        {!open && s !== 'Expired' && <Guard reason={block}><Button size="sm" disabled={!!block} onClick={() => go({ page: 'instructions', id: e.id })}>{e.history.length ? 'Retake' : 'Start'}</Button></Guard>}
        {s !== 'Expired' && <Button size="sm" variant="outline" onClick={() => go({ page: 'instructions', id: e.id })}>Instructions</Button>}
        {submitted.length > 0 && <Button size="sm" variant="outline" onClick={() => go({ page: 'result', id: submitted[submitted.length - 1].id, filter: { ent: e.id } })}>View results</Button>}
        {submitted.length > 0 && !submitted[submitted.length - 1].review && reviewAccess(e).ok && <Button size="sm" variant="outline" leftIcon="eye" onClick={() => go({ page: 'result', id: submitted[submitted.length - 1].id, tab: 'review', filter: { ent: e.id } })}>Review answers</Button>}
        <Button size="sm" variant="ghost" onClick={() => go({ page: 'exam', id: e.id })}>Details</Button>
        {s === 'Expired' && <Button size="sm" variant="ghost" onClick={() => go({ page: 'product', id: p.id })}>Buy again</Button>}
      </div>
      {block && !open && s !== 'Expired' && <p className="mt-2 text-[12px] text-ink-3">{block}</p>}
    </article>
  );
}

/* ======================= 14 · Exam details ======================= */
export function ExamDetails({ id }: { id?: string }) {
  const { ents, go } = useCp();
  const e = ents.find((x) => x.id === id);
  if (!e) return <NoEntitlement />;
  const p = productOfEnt(e); const s = statusOf(e); const block = startBlock(e); const open = e.history.find((a) => a.status === 'In progress'); const v = versionOf(e.productId); const pol = reviewOf(e.productId);
  const newer = v.v !== e.version.v;
  return (
    <div>
      <PageHead back={{ label: 'My Exams', onClick: () => go({ page: 'my-exams' }) }} title={p.title} meta={<><StatusBadge s={s} /><MockLabel /></>} description={`${academyOf(p.academyId).name} · ${categoryOf(p)}`}
        actions={<>
          {open && <Button onClick={() => go({ page: 'instructions', id: e.id })}>Continue attempt {open.n}</Button>}
          {!open && s !== 'Expired' && <Guard reason={block}><Button disabled={!!block} onClick={() => go({ page: 'instructions', id: e.id })}>{e.history.length ? 'Retake exam' : 'Start exam'}</Button></Guard>}
          {s === 'Expired' && <Button onClick={() => go({ page: 'product', id: p.id })}>Buy again</Button>}
          <Button variant="outline" onClick={() => go({ page: 'product', id: p.id })}>Product page</Button>
        </>} />
      {s === 'Expired' && <div className="mb-4"><Alert tone="warning" title="Access has ended">Your access ended on {fmtD(e.expires)}, so new attempts can’t be started. Your past attempts and scores stay in your history.</Alert></div>}
      {block && s !== 'Expired' && !open && <div className="mb-4"><Alert tone="info" title="No attempts left">{block} Past results stay available.</Alert></div>}
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="Your entitlement"><DList rows={[
            ['Product', p.title], ['How you got it', e.source === 'Purchase' ? <button className="text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'purchase', id: e.orderId })}>Purchase · {e.orderId}</button> : e.source === 'Subscription' ? 'Practice Plus allowance (Dec 2026)' : e.source === 'Organization' && e.org ? `Assigned by ${e.org.name} · ${e.org.assignment} · due ${fmtD(e.org.deadline)}` : <button className="text-brand-dark hover:underline cursor-pointer" onClick={() => go({ page: 'purchase', id: e.orderId })}>Academy access code · {e.orderId}</button>],
            ['Included exam version', <span key="v">{e.version.id} v{e.version.v}{newer && <span className="ms-1 text-[12px] text-ink-3">(Academy has since published v{v.v}; your access stays on v{e.version.v})</span>}</span>], ['Entitlement ID', e.id],
            ['Access period', `${fmtD(e.purchased)} – ${fmtD(e.expires)}`], ['Attempt limit', `${e.attempts} attempts · ${e.history.length} used · ${leftOf(e)} left`],
            ['Duration', mins(p.duration)], ['Questions', p.questions], ['Evaluation method', EVAL[p.type]], ['Answer review', pol.label],
          ]} /></Panel>
          <Panel title="Attempt history" pad={false}>
            {e.history.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th scope="col" className="px-4 py-2 text-start font-semibold">Attempt</th><th scope="col" className="px-4 py-2 text-start font-semibold">Started</th><th scope="col" className="px-4 py-2 text-start font-semibold">Time used</th><th scope="col" className="px-4 py-2 text-end font-semibold">Score</th><th scope="col" className="px-4 py-2 text-start font-semibold">Result</th><th scope="col" className="px-4 py-2 text-end font-semibold"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>{[...e.history].reverse().map((a) => { const sc = scoreOf(p, a); return <tr key={a.id} className="border-b border-line/70 last:border-0"><td className="px-4 py-2.5 font-medium">#{a.n} <span className="text-[12px] text-ink-3">{a.id}</span></td><td className="px-4 py-2.5">{fmtDT(a.started)}</td><td className="px-4 py-2.5">{a.status === 'In progress' ? `${a.minutes} min so far` : `${a.minutes} min`}</td><td className="px-4 py-2.5 text-end tabular font-semibold">{sc ? `${sc.pct}%` : '—'}</td><td className="px-4 py-2.5">{sc ? <ResultBadge pass={sc.pass} /> : a.status === 'Submitted' ? <Badge tone="warning" dot>{a.review === 'failed' ? 'Held for review' : 'Awaiting manual review'}</Badge> : <Badge tone="info" dot>In progress · {a.answered}/{p.questions}</Badge>}</td><td className="px-4 py-2.5 text-end">{sc ? <Button size="sm" variant="ghost" onClick={() => go({ page: 'result', id: a.id, filter: { ent: e.id } })}>View result</Button> : a.status === 'In progress' && s !== 'Expired' && <Button size="sm" variant="ghost" onClick={() => go({ page: 'instructions', id: e.id })}>Continue</Button>}</td></tr>; })}</tbody></table></div>
              : <EmptyState compact icon="clipboard" title="No attempts yet" body={`You have ${e.attempts} attempts until ${fmtD(e.expires)}.`} />}
          </Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Previous scores">{e.history.some((a) => a.status === 'Submitted') ? <ul className="space-y-2">{e.history.filter((a) => a.status === 'Submitted' && !a.review).map((a) => { const sc = scoreOf(p, a)!; return <li key={a.id} className="flex items-center justify-between gap-2 text-[14px]"><span>Attempt {a.n} · {fmtD(a.submitted)}</span><span className="flex items-center gap-2 font-semibold tabular">{sc.pct}%</span></li>; })}{p.passMark != null && p.type !== 'Question set' && <li className="border-t border-line pt-2 text-[12px] text-ink-3">Pass mark set by the Academy: {p.passMark}%</li>}</ul> : <p className="text-[14px] text-ink-3">No scores yet.</p>}</Panel>
          <Panel title="Sections"><ul className="space-y-1.5 text-[13px]">{sectionsOf(p).map((sct) => <li key={sct.name} className="flex justify-between gap-2"><span>{sct.name}</span><span className="tabular text-ink-2">{sct.weight}%</span></li>)}</ul></Panel>
          <Disclaimer />
        </aside>
      </div>
    </div>
  );
}
export function NoEntitlement() {
  const { go } = useCp();
  return <><PageHead title="Exam not available" back={{ label: 'My Exams', onClick: () => go({ page: 'my-exams' }) }} /><EmptyState icon="lock" title="You don’t have access to this exam" body="This exam isn’t in your account. Buy it from Explore Exams to start an attempt." action={<Button onClick={() => go({ page: 'explore' })}>Explore Exams</Button>} /></>;
}

/* ======================= 15 · Pre-exam instructions ======================= */
export function PreExam({ id }: { id?: string }) {
  const { ents, setEnts, go, toast } = useCp();
  const e = ents.find((x) => x.id === id);
  const [chk, setChk] = useState([false, false, false]);
  const [confirm, setConfirm] = useState(false);
  const [handoff, setHandoff] = useState<null | { kind: 'start' | 'resume'; n: number; at: number }>(null);
  if (!e) return <NoEntitlement />;
  const p = productOfEnt(e); const s = statusOf(e); const open = e.history.find((a) => a.status === 'In progress'); const block = startBlock(e); const win = windowState(e); const next = e.history.length + 1;
  const winBlock = !open && win && win.state !== 'open' ? (win.state === 'upcoming' ? `This attempt is scheduled. ${win.text}.` : 'The scheduled window has closed. Reschedule to start.') : null;
  const can = !block && !winBlock;
  const allChecked = chk.every(Boolean);
  const rules = [
    `${p.duration ? `You have ${mins(p.duration)} once you start. The timer keeps running if you leave the exam.` : 'This practice set is untimed. Work at your own pace.'}`,
    'Use only your own knowledge. Don’t copy, share or record questions.',
    'Keep this browser tab open. Use one device for the whole attempt.',
    p.questionTypes.includes('Case study') ? 'Case studies stay available while you answer their linked questions.' : 'Each question has one best answer unless it says otherwise.',
  ];
  if (s === 'Expired') return <><PageHead title="Exam instructions" back={{ label: 'Exam details', onClick: () => go({ page: 'exam', id: e.id }) }} /><EmptyState icon="lock" title="Access has ended" body={`Access to ${p.title} ended on ${fmtD(e.expires)}. You can’t start an attempt. Your past results stay in Results & Reports.`} action={<Button onClick={() => go({ page: 'product', id: p.id })}>Buy again</Button>} /></>;
  return (
    <div>
      <PageHead back={{ label: 'Exam details', onClick: () => go({ page: 'exam', id: e.id }) }} title={open ? 'Continue your attempt' : 'Before you begin'} meta={<MockLabel />} description={`${p.title} · ${academyOf(p.academyId).name}`} />
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel title="Exam summary"><DList cols={3} rows={[['Duration', mins(p.duration)], ['Questions', p.questions], ['Attempt', open ? `${open.n} of ${e.attempts} (in progress)` : block ? `None available` : `${next} of ${e.attempts}`], ['Exam version', `${e.version.id} v${e.version.v}`], ['Access until', fmtD(e.expires)], ['Pass mark', p.passMark != null && p.type !== 'Question set' ? `${p.passMark}%` : 'None (practice)']]} /></Panel>
          {win && <Alert tone={win.state === 'open' ? 'success' : 'warning'} title={win.state === 'open' ? 'Your scheduled window is open' : win.state === 'upcoming' ? 'Scheduled attempt' : 'Window closed'} action={win.state !== 'open' ? <Button size="sm" variant="outline" onClick={() => { setEnts((xs) => xs.map((x) => (x.id === e.id ? { ...x, scheduled: { date: '2026-12-18', from: '09:00', to: '21:00' } } : x))); toast({ tone: 'success', title: 'Rescheduled to today', body: 'Window open 09:00–21:00 (Africa/Lagos).' }); }}>Start today instead</Button> : undefined}>
            {e.scheduled && <>Start window: {fmtD(e.scheduled.date)}, {e.scheduled.from}–{e.scheduled.to} (your time zone). {win.state === 'upcoming' ? 'Start opens when the window does. You scheduled this yourself, so you can move it.' : win.state === 'open' ? 'You can start now.' : ''}</>}
          </Alert>}
          <Panel title="Examination rules"><ul className="space-y-2 text-[14px] text-ink-2">{rules.map((r) => <li key={r} className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-brand-dark" />{r}</li>)}</ul></Panel>
          <div className="grid gap-4 [&>*]:min-w-0 md:grid-cols-2">
            <Panel title="Navigation"><p className="text-[14px] text-ink-2">Move freely between questions and flag any to revisit before you submit.</p></Panel>
            <Panel title="Autosave"><p className="text-[14px] text-ink-2">Answers are saved as you go. If your connection drops, reopen the exam from My Exams to continue.</p></Panel>
            <Panel title="Submission"><p className="text-[14px] text-ink-2">{p.duration ? 'Submit when you finish. When time runs out, saved answers are submitted automatically.' : 'Submit when you finish the set.'} Unanswered questions score zero.</p></Panel>
            <Panel title="Scoring"><p className="text-[14px] text-ink-2">{EVAL[p.type]} {reviewOf(p.id).label}</p></Panel>
          </div>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Panel title={open ? 'Ready to continue?' : 'Confirm before starting'}>
            {block && !open ? <div className="space-y-2"><Alert tone="warning" title="You can’t start an attempt">{block}</Alert><Button className="w-full" variant="outline" onClick={() => go({ page: 'exam', id: e.id })}>Back to exam details</Button></div> : <>
              <div className="space-y-2.5">{['I understand the exam duration.', 'I understand the examination rules.', 'I am ready to begin.'].map((l, i) => <Checkbox key={l} checked={chk[i]} onChange={(v) => setChk(chk.map((c, j) => (j === i ? v : c)))} label={l} />)}</div>
              <Button className="mt-4 w-full" disabled={!allChecked || !can} onClick={() => (open ? setHandoff({ kind: 'resume', n: open.n, at: open.answered + 1 }) : setConfirm(true))}>{open ? `Continue attempt ${open.n}` : 'Start Exam'}</Button>
              {!allChecked && <p className="mt-2 text-[12px] text-ink-3">Tick all three to continue.</p>}
              {winBlock && <p className="mt-2 text-[12px] text-warning-700">{winBlock}</p>}
              {!open && <p className="mt-2 text-[12px] text-ink-3">Starting uses attempt {next} of {e.attempts}.</p>}
            </>}
          </Panel>
          <Disclaimer />
        </aside>
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={`Start attempt ${next}?`} icon="clipboard" tone="brand" confirmLabel="Start attempt"
        body={<>You’re about to start <b>{p.title}</b>.</>}
        consequences={[`This uses attempt ${next} of ${e.attempts}. ${e.attempts - next} will remain.`, p.duration ? `The ${mins(p.duration)} timer starts straight away.` : 'The set is untimed.', 'You can leave and continue later while time remains.']}
        onConfirm={() => { setEnts((xs) => xs.map((x) => (x.id === e.id ? { ...x, lastAccess: NOW, history: [...x.history, { id: newAttemptId(ents, next), n: next, started: NOW, minutes: 0, answered: 0, correct: [], status: 'In progress' }] } : x))); setConfirm(false); setHandoff({ kind: 'start', n: next, at: 1 }); }} />
      <Modal open={!!handoff} onClose={() => setHandoff(null)} icon="external" title={handoff?.kind === 'start' ? 'Attempt started' : 'Opening your attempt'} footer={<><Button variant="outline" onClick={() => { setHandoff(null); go({ page: 'exam', id: e.id }); }}>Back to exam details</Button><Button onClick={() => setHandoff(null)}>Close</Button></>}>
        <div className="space-y-3 text-[14px]"><p>{handoff?.kind === 'start' ? `Attempt ${handoff.n} is recorded as in progress on your entitlement.` : `Attempt ${handoff?.n} would reopen at question ${handoff?.at} with your saved answers.`}</p>
          <Alert tone="info" title="Exam environment">The examination interface opens from “My exams”. This preview stops at the hand-over.</Alert></div>
      </Modal>
    </div>
  );
}
