/* VCS · M8 · Review queue dashboard (29), review queue (30), review workspace (31), review assignment (32) and review history (33).
   Reviewing needs the organization role permission “Approve questions” (qb.approve); authors can never review their own questions. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Modal, Select, Skeleton, TextInput, Textarea, Tooltip, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { ChartCard, HBarList } from '@/features/admin/core/charts';
import { KpiTile, Timeline } from '@/features/admin/operations/kit';
import { PageHead, Panel, VLoadError, fmtD, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { QTYPES, TODAY, addDays, cur, liveVersion, personName, qtype, type Assignment, type Question, type ReviewEvent } from '@/data/domain/vendorQuestions';
import { DiffTag, PROTO_Q, QBadge, QGate, QmTabs, QuestionView, REVIEW_TABS, TypeTag, UsageWarning, excerpt, fmtDur, setCurStatus, useQm } from '@/features/vendor/questions/kit';
import { ChangeTag, ReviewTrail, answerText, diffVersions } from '@/features/vendor/questions/questions';

const submittedAt = (q: Question) => q.review.find((r) => r.kind === 'Submitted' || r.kind === 'Resubmitted')?.at ?? q.updated;
const PRI_TONE = { Normal: 'neutral', High: 'warning', Urgent: 'error' } as const;
const RV_ICON: Record<ReviewEvent['kind'], 'arrow-right' | 'user' | 'eye' | 'refresh' | 'check-circle' | 'x-circle' | 'badge-check' | 'message'> = { Submitted: 'arrow-right', Resubmitted: 'refresh', Assigned: 'user', 'Review started': 'eye', 'Changes requested': 'refresh', Approved: 'check-circle', Rejected: 'x-circle', Published: 'badge-check', Note: 'message' };
const RV_TONE: Record<ReviewEvent['kind'], 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral'> = { Submitted: 'info', Resubmitted: 'info', Assigned: 'neutral', 'Review started': 'neutral', 'Changes requested': 'warning', Approved: 'success', Rejected: 'error', Published: 'brand', Note: 'neutral' };

/** Members of the active organization whose role allows approving questions. */
function useReviewers() {
  const { members, roleById } = useQm();
  return members.filter((m) => m.status === 'Active' && roleById(m.roleId).status === 'Active' && roleById(m.roleId).perms.includes('qb.approve'));
}

/* ---------------- 29 · review dashboard ---------------- */
export function ReviewDashboard() {
  const { questions, go, meId, dataMode } = useQm();
  const busy = useLoading('qm-review');
  const reviewers = useReviewers();
  if (dataMode === 'error') return <><PageHead title="Review" /><VLoadError what="the review queue" onRetry={() => go({ page: 'qm', view: 'review' })} /></>;
  const inRev = questions.filter((q) => q.status === 'In Review');
  const since = addDays(TODAY, -30);
  const recentEv = questions.flatMap((q) => q.review.map((r) => ({ q, r }))).sort((a, b) => (a.r.at < b.r.at ? 1 : -1));
  const decided = (k: ReviewEvent['kind']) => recentEv.filter((e) => e.r.kind === k && e.r.at >= since).length;
  const qv = (filter: Record<string, string>) => () => go({ page: 'qm', view: 'review-queue', filter });
  const load = reviewers.map((m) => ({ k: personName(m.userId), v: inRev.filter((q) => q.assignment?.reviewerId === m.userId).length })).concat([{ k: 'Unassigned', v: inRev.filter((q) => !q.assignment).length }]).filter((x) => x.v > 0 || x.k !== 'Unassigned');
  const age = [['Under 2 days', 0, 2], ['2–7 days', 2, 7], ['Over 7 days', 7, 999]].map(([k, a, b]) => ({ k: k as string, v: inRev.filter((q) => { const d = (Date.parse(TODAY) - Date.parse(submittedAt(q).slice(0, 10))) / 864e5; return d >= (a as number) && d < (b as number); }).length }));
  return (
    <QGate need="approve" what="review questions">
      <PageHead title="Review" description="Check submitted questions before they can be used in exams. Authors can’t review their own questions." actions={<Button leftIcon="inbox" onClick={() => go({ page: 'qm', view: 'review-queue' })}>Open queue</Button>} />
      <QmTabs tabs={REVIEW_TABS} value="review" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile loading={busy} label="Pending assignment" value={inRev.filter((q) => !q.assignment).length} icon="clock" tone="warning" onClick={qv({ who: 'unassigned' })} />
        <KpiTile loading={busy} label="Assigned to me" value={inRev.filter((q) => q.assignment?.reviewerId === meId).length} icon="user" tone="brand" onClick={qv({ who: 'me' })} />
        <KpiTile loading={busy} label="Under review" value={inRev.length} icon="eye" tone="info" onClick={qv({})} />
        <KpiTile loading={busy} label="Approved · 30 days" value={decided('Approved')} icon="check-circle" tone="success" onClick={() => go({ page: 'qm', view: 'review-history', filter: { kind: 'Approved' } })} />
        <KpiTile loading={busy} label="Rejected · 30 days" value={decided('Rejected')} icon="x-circle" tone="error" onClick={() => go({ page: 'qm', view: 'review-history', filter: { kind: 'Rejected' } })} />
        <KpiTile loading={busy} label="Changes requested" value={questions.filter((q) => q.status === 'Changes Requested').length} icon="refresh" tone="warning" onClick={qv({ status: 'Changes Requested' })} />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Reviewer workload" subtitle="Questions in review, by assigned reviewer" table={{ head: ['Reviewer', 'In review'], rows: load.map((l) => [l.k, l.v]) }}>{busy ? <Skeleton className="h-40 w-full" /> : load.length ? <HBarList items={load} /> : <EmptyState compact icon="users" title="Nothing in review" />}</ChartCard>
        <ChartCard title="Waiting time" subtitle="Time since submission" table={{ head: ['Waiting', 'Questions'], rows: age.map((a) => [a.k, a.v]) }}>{busy ? <Skeleton className="h-40 w-full" /> : <HBarList items={age} />}</ChartCard>
      </div>
      <div className="mt-5"><Panel title="Recent review activity" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'review-history' })}>Review history</Button>}>
        {busy ? <Skeleton className="h-40 w-full" /> : recentEv.length ? <Timeline items={recentEv.slice(0, 8).map(({ q, r }) => ({ id: r.id, at: r.at, actor: personName(r.by), text: <>{r.kind.toLowerCase()} · <button onClick={() => go({ page: 'qm', view: 'question', id: q.id, filter: { tab: 'review' } })} className={cx('font-mono text-[13px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{q.id}</button> v{r.v}</>, detail: r.note, icon: RV_ICON[r.kind], tone: RV_TONE[r.kind] }))} /> : <EmptyState compact icon="shield" title="No review activity yet" />}
      </Panel></div>
    </QGate>
  );
}

/* ---------------- 30 · review queue ---------------- */
export function ReviewQueue() {
  const { questions, go, route, meId, reviewBlock, dataMode, roleOfUser, withRole } = useQm();
  const busy = useLoading('qm-rq');
  const f0 = route.filter ?? {};
  const [f, setF] = useState<Record<string, string>>({ who: f0.who ?? '', type: '', subject: '', difficulty: '', author: '', reviewer: '', date: '', status: f0.status ?? 'In Review' });
  const [assign, setAssign] = useState<Question | null>(route.dialog === 'assign' ? questions.find((q) => q.id === route.id) ?? null : null);
  const pool = questions.filter((q) => q.status === 'In Review' || q.status === 'Changes Requested');
  const rows = pool.filter((q) => { const c = cur(q); return (!f.status || q.status === f.status) && (f.who !== 'me' || q.assignment?.reviewerId === meId) && (f.who !== 'unassigned' || !q.assignment) && (!f.type || q.type === f.type) && (!f.subject || c.meta.subject === f.subject) && (!f.difficulty || c.meta.difficulty === f.difficulty) && (!f.author || q.authorId === f.author) && (!f.reviewer || q.assignment?.reviewerId === f.reviewer) && (!f.date || submittedAt(q).slice(0, 10) >= addDays(TODAY, -Number(f.date))); }).sort((a, b) => (submittedAt(a) < submittedAt(b) ? -1 : 1));
  const S = (k: string, label: string, opts: { value: string; label: string }[], all = 'All') => <select aria-label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={cx('h-9 rounded-control border border-line bg-surface px-2 text-[13px] cursor-pointer', focusRing)}><option value="">{all === 'All' ? `${label}: all` : all}</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
  const nF = Object.entries(f).filter(([k, v]) => v && k !== 'status' && k !== 'who').length;
  if (dataMode === 'error') return <><PageHead title="Review queue" /><VLoadError what="the review queue" onRetry={() => go({ page: 'qm', view: 'review-queue' })} /></>;
  return (
    <QGate need="approve" what="review questions">
      <PageHead title="Review queue" description="Oldest submissions first." />
      <QmTabs tabs={REVIEW_TABS} value="review-queue" />
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Queue view">{([['', 'All'], ['me', 'Assigned to me'], ['unassigned', 'Unassigned']] as const).map(([v, l]) => <button key={v} aria-pressed={f.who === v} onClick={() => setF({ ...f, who: v })} className={cx('h-8 rounded-full px-3 text-[13px] font-medium cursor-pointer', focusRing, f.who === v ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 hover:bg-line')}>{l}</button>)}</div>
      <div className="mb-3 flex flex-wrap gap-2">
        {S('status', 'Status', [{ value: 'In Review', label: 'In review' }, { value: 'Changes Requested', label: 'Changes requested' }], 'Any status')}
        {S('type', 'Type', QTYPES.map((t) => ({ value: t.id, label: t.short })))}{S('subject', 'Subject', [...new Set(pool.map((q) => cur(q).meta.subject))].map((s) => ({ value: s, label: s })))}
        {S('difficulty', 'Difficulty', ['Easy', 'Medium', 'Hard'].map((d) => ({ value: d, label: d })))}{S('author', 'Author', [...new Set(pool.map((q) => q.authorId))].map((a) => ({ value: a, label: personName(a) })))}
        {S('reviewer', 'Reviewer', [...new Set(pool.map((q) => q.assignment?.reviewerId).filter(Boolean) as string[])].map((a) => ({ value: a, label: withRole(personName(a), a) })))}{S('date', 'Submitted', [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }])}
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {busy ? <TableSkeleton rows={6} cols={8} /> : !pool.length ? <EmptyState icon="check-circle" title="The review queue is empty" body="Nothing is waiting for review." /> : !rows.length ? <NoResults filtered={nF > 0 || !!f.who} onClear={() => setF({ who: '', type: '', subject: '', difficulty: '', author: '', reviewer: '', date: '', status: '' })} /> :
        <div className="overflow-x-auto"><table className="w-full min-w-[1080px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['ID', 'Question', 'Type and difficulty', 'Subject', 'Author and date', 'Reviewer', 'Status', ''].map((h, i) => <th key={i} className={cx('whitespace-nowrap px-3 py-2.5 text-start font-semibold', i === 7 && 'sticky end-0 bg-surface-2 text-end')}>{h || 'Actions'}</th>)}</tr></thead>
          <tbody>{rows.map((q) => { const c = cur(q); const blk = reviewBlock(q); return (
            <tr key={q.id} className="group border-b border-line/70 last:border-0 hover:bg-surface-2/60">
              <td className="px-3 py-3 font-mono text-[12px] whitespace-nowrap">{q.id}{c.v > 1 && <span className="block font-sans text-[11px] text-ink-3">v{c.v}</span>}</td>
              <td className="min-w-[220px] px-3 py-3"><span className="line-clamp-2">{excerpt(q, 110)}</span></td>
              <td className="px-3 py-3"><span className="flex flex-col items-start gap-1"><TypeTag t={q.type} /><DiffTag d={c.meta.difficulty} /></span></td><td className="px-3 py-3 text-[13px]">{c.meta.subject}</td>
              <td className="px-3 py-3 text-[13px] whitespace-nowrap">{personName(q.authorId)}{q.authorId === meId && <Badge tone="brand" className="ms-1">You</Badge>}<span className="mt-0.5 block text-[12px] text-ink-3">{fmtD(submittedAt(q))}</span></td>
              <td className="px-3 py-3 text-[13px] whitespace-nowrap">{q.assignment ? <span>{personName(q.assignment.reviewerId)}<span className="block text-[12px] text-ink-3">{roleOfUser(q.assignment.reviewerId)}</span><span className="mt-0.5 flex items-center gap-1"><Badge tone={PRI_TONE[q.assignment.priority]}>{q.assignment.priority}</Badge><span className="text-[11px] text-ink-3">due {fmtD(q.assignment.due)}</span></span></span> : <Badge tone="warning" dot>Unassigned</Badge>}</td>
              <td className="px-3 py-3"><QBadge s={q.status} /></td>
              <td className="sticky end-0 bg-surface px-3 py-3 text-end group-hover:bg-surface-2"><div className="flex justify-end gap-1">
                {q.status === 'In Review' && (blk ? <Tooltip label={blk}><span tabIndex={0}><Button size="sm" disabled>Review</Button></span></Tooltip> : <Button size="sm" onClick={() => go({ page: 'qm', view: 'review-ws', id: q.id })}>Review</Button>)}
                {q.status === 'In Review' && <Button size="sm" variant="ghost" className="min-w-[84px]" onClick={() => setAssign(q)}>{q.assignment ? 'Reassign' : 'Assign'}</Button>}
                <Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'question', id: q.id })}>View</Button></div></td>
            </tr>); })}</tbody></table></div>}
      </div>
      {assign && <AssignDialog q={assign} onClose={() => setAssign(null)} />}
    </QGate>
  );
}

/* ---------------- 32 · review assignment ---------------- */
export function AssignDialog({ q, onClose }: { q: Question; onClose: () => void }) {
  const { setQuestions, toast, meId, logQ, event, withRole } = useQm();
  const reviewers = useReviewers().filter((m) => m.userId !== q.authorId);
  const [a, setA] = useState<Omit<Assignment, 'by' | 'at'>>({ reviewerId: q.assignment?.reviewerId ?? '', priority: q.assignment?.priority ?? 'Normal', due: q.assignment?.due ?? addDays(TODAY, 3), note: q.assignment?.note ?? '' });
  const [tried, setTried] = useState(false);
  const err = { reviewer: !a.reviewerId ? 'Choose a reviewer.' : '', due: !a.due || a.due < TODAY ? 'Choose a due date from today onwards.' : '' };
  const save = () => { setTried(true); if (err.reviewer || err.due) return;
    setQuestions((xs) => xs.map((x) => (x.id === q.id ? { ...x, assignment: { ...a, by: meId, at: `${TODAY}T11:40` }, review: [{ ...event(x, 'Assigned'), note: `Assigned to ${personName(a.reviewerId)} · ${a.priority} priority · due ${fmtD(a.due)}${a.note ? ` — ${a.note}` : ''}` }, ...x.review] } : x)));
    logQ({ kind: 'updated', text: `assigned ${q.id} to ${personName(a.reviewerId)} for review`, ref: q.id });
    toast({ tone: 'success', title: `${q.id} assigned to ${personName(a.reviewerId)}`, body: `No notification was sent. ${PROTO_Q}` }); onClose(); };
  return (
    <Modal open onClose={onClose} title={q.assignment ? `Reassign review · ${q.id}` : `Assign review · ${q.id}`} icon="user" description={excerpt(q, 100)}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={save}>{q.assignment ? 'Reassign' : 'Assign reviewer'}</Button></>}>
      <div className="space-y-4">
        <Field label="Reviewer" htmlFor="as-rev" required error={tried ? err.reviewer || undefined : undefined} hint={`Only members whose role includes “Approve questions”. The author (${personName(q.authorId)}) is excluded.`}><Select id="as-rev" value={a.reviewerId} invalid={tried && !!err.reviewer} onChange={(v) => setA({ ...a, reviewerId: v })} options={reviewers.map((m) => ({ value: m.userId, label: withRole(personName(m.userId), m.userId) }))} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Priority" htmlFor="as-pri"><Select id="as-pri" value={a.priority} onChange={(v) => setA({ ...a, priority: v as Assignment['priority'] })} options={['Normal', 'High', 'Urgent'].map((p) => ({ value: p, label: p }))} /></Field>
          <Field label="Due date" htmlFor="as-due" required error={tried ? err.due || undefined : undefined}><TextInput id="as-due" type="date" min={TODAY} value={a.due} onChange={(e) => setA({ ...a, due: e.target.value })} /></Field>
        </div>
        <Field label="Note for the reviewer" htmlFor="as-note" optional><Textarea id="as-note" rows={2} maxLength={300} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ---------------- 31 · review workspace ---------------- */
const CHECKS = ['The question is clear and unambiguous', 'Grammar and spelling are correct', 'The correct answer is valid', 'Distractors are plausible and appropriate', 'The explanation is accurate', 'The difficulty level is appropriate', 'It matches the subject and certification domain', 'It isn’t an obvious duplicate of another question', 'No inappropriate or misleading content'];
export function ReviewWorkspace({ id }: { id?: string }) {
  const { questions, go, reviewBlock, setQuestions, toast, logQ, event, meId, bankById, route, withRole } = useQm();
  const x = questions.find((q) => q.id === id);
  const [checks, setChecks] = useState<boolean[]>(CHECKS.map(() => false));
  const [dlg, setDlg] = useState<'approve' | 'reject' | 'changes' | 'note' | 'assign' | null>((route.dialog as 'reject') ?? null);
  const [note, setNote] = useState('');
  const busy = useLoading(`rw-${id}`);
  return (
    <QGate need="approve" what="review questions">
      {!x ? <EmptyState icon="book" title="Question not found" action={<Button onClick={() => go({ page: 'qm', view: 'review-queue' })}>Review queue</Button>} /> : (() => {
        const c = cur(x); const live = liveVersion(x); const blk = reviewBlock(x); const open = x.status === 'In Review';
        const done = checks.filter(Boolean).length;
        const decide = (kind: 'Approved' | 'Rejected' | 'Changes requested', reason?: string) => {
          setQuestions((xs) => xs.map((q) => { if (q.id !== x.id) return q;
            const status = kind === 'Approved' ? 'Approved' : kind === 'Rejected' ? 'Rejected' : 'Changes Requested';
            const y = setCurStatus(q, status, { reviewerId: meId, ...(kind === 'Approved' ? { approved: TODAY } : {}) });
            return { ...y, reviewerId: meId, updated: TODAY, review: [event(q, kind, reason), ...q.review] }; }));
          logQ({ kind: kind === 'Approved' ? 'approved' : kind === 'Rejected' ? 'rejected' : 'changes', text: `${kind === 'Changes requested' ? 'requested changes on' : kind.toLowerCase()} ${x.id} v${c.v}`, ref: x.id });
          toast({ tone: kind === 'Approved' ? 'success' : kind === 'Rejected' ? 'error' : 'warning', title: `${x.id} v${c.v} ${kind === 'Changes requested' ? '— changes requested' : kind.toLowerCase()} (simulated)`, body: `${kind === 'Approved' ? `Earlier versions are unchanged. ` : 'The author can see your reason. '}${PROTO_Q}` });
          setDlg(null); go({ page: 'qm', view: 'review-queue' });
        };
        const diffs = live && live.v !== c.v ? diffVersions(x.type, live, c).filter((d) => d.change !== 'Unchanged') : [];
        return (<>
          <PageHead title={<span className="flex flex-wrap items-center gap-2">Review <span className="font-mono">{x.id}</span><span className="text-ink-3">v{c.v}</span></span>} back={{ label: 'Review queue', onClick: () => go({ page: 'qm', view: 'review-queue' }) }}
            meta={<div className="flex flex-wrap items-center gap-3 text-[13px]"><QBadge s={x.status} /><TypeTag t={x.type} /><span className="inline-flex items-center gap-1.5"><Avatar name={personName(x.authorId)} size={20} />Author: <b>{personName(x.authorId)}</b></span><span className="inline-flex items-center gap-1.5"><Avatar name={personName(x.assignment?.reviewerId ?? meId)} size={20} tone="light" />Reviewer: <b>{x.assignment ? withRole(personName(x.assignment.reviewerId), x.assignment.reviewerId) : 'Not assigned'}</b></span><span className="text-ink-3">in {bankById(x.bankId)?.name}</span></div>} />
          <div className="mb-4 space-y-3">
            {blk && <Alert tone="error" title="You can’t review this question">{blk}</Alert>}
            {!open && <Alert tone="info" title={`This version is ${x.status.toLowerCase()}`}>Only questions in review can be decided. Its history is shown below.</Alert>}
            {open && !x.assignment && <Alert tone="warning" title="Review assignment pending" action={<Button size="sm" variant="outline" onClick={() => setDlg('assign')}>Assign</Button>}>No reviewer is assigned yet. You can still review it because your role allows approving questions.</Alert>}
            {open && x.assignment && x.assignment.reviewerId !== meId && <Alert tone="info" title={`Assigned to ${withRole(personName(x.assignment.reviewerId), x.assignment.reviewerId)}`}>You can review it too; the decision is recorded under your name.</Alert>}
            {live && live.v !== c.v && <Alert tone="info" title={`Revision of ${live.status.toLowerCase()} v${live.v}`} action={<Button size="sm" variant="outline" onClick={() => go({ page: 'qm', view: 'compare', id: x.id, filter: { a: String(live.v), b: String(c.v) } })}>Full comparison</Button>}>Approving v{c.v} adds a new approved version; v{live.v} stays in history and in any exam that uses it.</Alert>}
            <UsageWarning q={x} compact />
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 space-y-5">
              <Panel title="Question with answer key">{busy ? <Skeleton className="h-60 w-full" /> : <QuestionView type={x.type} content={c.content} meta={c.meta} show interactive={false} />}</Panel>
              <Panel title="Answer and metadata"><dl className="grid gap-3 text-[14px] sm:grid-cols-2">
                {[['Correct answer', answerText(x.type, c.content)], ['Difficulty', <DiffTag key="d" d={c.meta.difficulty} />], ['Marks', `${c.meta.marks}${c.meta.negative ? ` · −${c.meta.negative} negative` : ''}`], ['Estimated time', fmtDur(c.meta.time)], ['Subject · topic', `${c.meta.subject} · ${c.meta.topic}`], ['Type', qtype(x.type).label], ['References', c.content.references.join(' · ') || '—'], ['Change summary', c.summary]].map(([k, v]) => <div key={k as string}><dt className="text-[12px] font-semibold text-ink-3">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}</dl>
                {x.notes && <p className="mt-4 rounded-control bg-warning-50 p-3 text-[13px]"><b>Author’s internal note:</b> {x.notes}</p>}</Panel>
              {diffs.length > 0 && <Panel title={`Changes since v${live!.v}`}><ul className="space-y-2">{diffs.map((d) => <li key={d.field} className="flex items-start gap-3 text-[13px]"><ChangeTag c={d.change} /><span><b>{d.field}:</b> <span className="text-ink-3 line-through">{d.a.slice(0, 120) || '—'}</span> → {d.b.slice(0, 120) || '—'}</span></li>)}</ul></Panel>}
              <ReviewTrail q={x} />
            </div>
            <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
              <Panel title="Review checklist" actions={<span className={cx('text-[13px] font-semibold tabular', done === CHECKS.length ? 'text-success-700' : 'text-ink-3')}>{done}/{CHECKS.length}</span>}>
                <fieldset disabled={!open || !!blk} className="flex flex-col items-start gap-2.5">{CHECKS.map((t, i) => <Checkbox key={t} checked={checks[i]} onChange={(v) => setChecks(checks.map((y, k) => (k === i ? v : y)))} label={t} />)}</fieldset>
                {open && !blk && <button onClick={() => setChecks(CHECKS.map(() => true))} className={cx('mt-3 text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Mark all as checked</button>}
              </Panel>
              <Panel title="Decision"><div className="space-y-2">
                {done < CHECKS.length && open && !blk && <p className="text-[13px] text-ink-3">Complete the checklist to approve. You can reject or request changes at any time.</p>}
                <Button className="w-full" leftIcon="check-circle" disabled={!open || !!blk || done < CHECKS.length} onClick={() => setDlg('approve')}>Approve</Button>
                <Button className="w-full" variant="outline" leftIcon="refresh" disabled={!open || !!blk} onClick={() => setDlg('changes')}>Request changes</Button>
                <Button className="w-full" variant="destructive" leftIcon="x-circle" disabled={!open || !!blk} onClick={() => setDlg('reject')}>Reject</Button>
                <Button className="w-full" variant="ghost" leftIcon="message" disabled={!!blk} onClick={() => setDlg('note')}>Add internal note</Button>
              </div></Panel>
            </aside>
          </div>
          {dlg === 'approve' && <ConfirmDialog open onClose={() => setDlg(null)} title={`Approve ${x.id} v${c.v}?`} icon="check-circle" tone="success" confirmLabel="Approve" body={null} reason="optional" reasonLabel="Comment for the author"
            consequences={[`v${c.v} becomes Approved and can be selected for exams.`, live && live.v !== c.v ? `v${live.v} is kept unchanged in history; exams using it keep using it.` : 'Version history is kept.', 'Approval doesn’t publish any exam.']} onConfirm={(r) => decide('Approved', r || undefined)} />}
          {dlg === 'reject' && <ConfirmDialog open onClose={() => setDlg(null)} title={`Reject ${x.id} v${c.v}?`} icon="x-circle" tone="error" destructive confirmLabel="Reject" body={null} reason="required" reasonLabel="Reason for rejection" reasonHint="Shown to the author. At least 10 characters."
            consequences={['The author can edit it into a new draft version and resubmit.', 'The rejected version stays in history.']} onConfirm={(r) => decide('Rejected', r)} />}
          {dlg === 'changes' && <ConfirmDialog open onClose={() => setDlg(null)} title={`Request changes on ${x.id}?`} icon="refresh" tone="warning" confirmLabel="Request changes" body={null} reason="required" reasonLabel="What needs to change" reasonHint="Be specific so the author can fix it. At least 10 characters."
            consequences={['The question returns to the author, unlocked for editing.', 'Resubmitting brings it back to the queue.']} onConfirm={(r) => decide('Changes requested', r)} />}
          {dlg === 'note' && <Modal open onClose={() => setDlg(null)} title="Add internal note" icon="message" description="Visible to authors and reviewers in this organization; never shown to candidates."
            footer={<><Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button><Button disabled={note.trim().length < 3} onClick={() => { setQuestions((xs) => xs.map((q) => (q.id === x.id ? { ...q, review: [event(q, 'Note', note.trim()), ...q.review] } : q))); toast({ tone: 'success', title: 'Note added', body: PROTO_Q }); setNote(''); setDlg(null); }}>Add note</Button></>}>
            <Textarea aria-label="Note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Modal>}
          {dlg === 'assign' && <AssignDialog q={x} onClose={() => setDlg(null)} />}
        </>);
      })()}
    </QGate>
  );
}

/* ---------------- 33 · review history ---------------- */
const KINDS: ReviewEvent['kind'][] = ['Submitted', 'Assigned', 'Review started', 'Changes requested', 'Resubmitted', 'Approved', 'Rejected', 'Published', 'Note'];
export function ReviewHistory() {
  const { questions, go, route, can } = useQm();
  const busy = useLoading('qm-rh');
  const [kind, setKind] = useState(route.filter?.kind ?? '');
  const [who, setWho] = useState('');
  const ev = questions.flatMap((q) => q.review.map((r) => ({ q, r }))).filter(({ r }) => (!kind || r.kind === kind) && (!who || r.by === who)).sort((a, b) => (a.r.at < b.r.at ? 1 : -1));
  const people = [...new Set(questions.flatMap((q) => q.review.map((r) => r.by)))];
  return (
    <>
      <PageHead title="Review history" description="Every submission, assignment and review decision, with who did it and when." />
      {can.approve && <QmTabs tabs={REVIEW_TABS} value="review-history" />}
      <div className="mb-3 flex flex-wrap gap-2">
        <select aria-label="Event" value={kind} onChange={(e) => setKind(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All events</option>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
        <select aria-label="Person" value={who} onChange={(e) => setWho(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">Everyone</option>{people.map((p) => <option key={p} value={p}>{personName(p)}</option>)}</select>
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {busy ? <TableSkeleton rows={8} cols={6} /> : !ev.length ? <NoResults filtered onClear={() => { setKind(''); setWho(''); }} /> :
        <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Date and time', 'Event', 'Question', 'Version', 'By', 'Note'].map((h) => <th key={h} className="px-3 py-2.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>{ev.slice(0, 60).map(({ q, r }) => <tr key={`${q.id}-${r.id}`} className="border-b border-line/70 last:border-0 align-middle">
            <td className="px-3 py-2.5 text-[13px] whitespace-nowrap">{fmtDT(r.at)}</td>
            <td className="px-3 py-2.5"><span className="inline-flex items-center gap-1.5 text-[13px] font-medium"><Icon name={RV_ICON[r.kind]} size={14} className="text-ink-3" />{r.kind}</span></td>
            <td className="px-3 py-2.5"><button onClick={() => go({ page: 'qm', view: 'question', id: q.id, filter: { tab: 'review' } })} className={cx('font-mono text-[13px] text-brand-dark hover:underline cursor-pointer', focusRing)}>{q.id}</button></td>
            <td className="px-3 py-2.5 font-mono text-[13px]">v{r.v}</td>
            <td className="px-3 py-2.5 text-[13px] whitespace-nowrap">{personName(r.by)} <Badge tone={r.by === q.authorId ? 'neutral' : 'info'}>{r.by === q.authorId ? 'Author' : r.kind === 'Assigned' || r.kind === 'Published' ? 'Manager' : 'Reviewer'}</Badge></td>
            <td className="max-w-[320px] px-3 py-2.5 text-[13px] text-ink-2">{r.note ?? '—'}</td></tr>)}</tbody></table>
          {ev.length > 60 && <p className="border-t border-line px-3 py-2 text-[12px] text-ink-3">Showing the latest 60 of {ev.length} events.</p>}</div>}
      </div>
    </>
  );
}
