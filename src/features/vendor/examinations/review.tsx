/* VCS · M9 · Exam review dashboard (30), queue (31), workspace (32), assignment (33), review history (34),
   publish (35), version history (36), comparison (37) and new version (38). Approval and publishing are simulated. */
import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, SearchField, Select, Textarea, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { HBarList } from '@/features/admin/core/charts';
import { KpiTile, SortTh, Timeline, cmp, type Sort } from '@/features/admin/operations/kit';
import { NoPermission, PageHead, Panel, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { taxName } from '@/data/domain/vendorIdentity';
import { liveVersion } from '@/data/domain/vendorQuestions';
import { NOW, TODAY, ecur, elive, evalMethod, examType, type Config, type EReviewKind, type EVersion, type Exam } from '@/data/domain/vendorExaminations';
import { isDirectAccess } from '@/services/examAccess';
import { EBadge, ER_TABS, EmTabs, GuardBtn, PROTO_E, blocking, fmtD, fmtMin, isForced, pname, totals, useEm, validate, warnings } from '@/features/vendor/examinations/kit';
import { EvalSummary, FSel, ReviewTrail, SnapshotTable, StructureTable, VersionList } from '@/features/vendor/examinations/home';

const PRIO_TONE = { Normal: 'neutral', High: 'warning', Urgent: 'error' } as const;
export function useExamReviewers(e?: Exam) {
  const { members, roleById } = useEm();
  return members.filter((m) => m.status === 'Active' && roleById(m.roleId).perms.includes('exam.publish') && m.userId !== e?.authorId);
}

/* ======================= 30 · Review dashboard ======================= */
export function ExamReviewDashboard() {
  const { exams, meId, go, can, org } = useEm();
  const loading = useLoading('er-home');
  if (!can.publish && !can.view) return null;
  const inRev = exams.filter((x) => x.status === 'In Review');
  const mine = inRev.filter((x) => x.assignment?.reviewerId === meId);
  const started = inRev.filter((x) => x.review.some((r) => r.kind === 'Review started' && r.v === ecur(x).v));
  const reviewers = useExamReviewers();
  const load = reviewers.map((m) => ({ k: pname(m.userId), v: inRev.filter((x) => x.assignment?.reviewerId === m.userId).length })).sort((a, b) => b.v - a.v);
  const events = exams.flatMap((x) => x.review.map((r) => ({ ...r, ex: x }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 7);
  return (
    <div>
      <PageHead title="Exam review" description={`Review examinations submitted in ${org.name}. Reviewers need “Publish exams” and can’t review their own examinations.`} />
      <EmTabs tabs={ER_TABS} value="review" />
      {!can.publish && <div className="mb-4"><Alert tone="info" title="View only">Your role can see review progress but can’t review examinations.</Alert></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile loading={loading} label="Pending review" value={inRev.length} icon="inbox" tone="info" onClick={() => go({ page: 'em', view: 'review-queue' })} />
        <KpiTile loading={loading} label="Assigned to me" value={mine.length} icon="user" onClick={() => go({ page: 'em', view: 'review-queue', filter: { who: 'me' } })} />
        <KpiTile loading={loading} label="Under review" value={started.length} icon="eye" tone="info" />
        <KpiTile loading={loading} label="Approved" value={exams.filter((x) => x.status === 'Approved').length} icon="check-circle" tone="success" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Approved' } })} />
        <KpiTile loading={loading} label="Rejected" value={exams.filter((x) => x.status === 'Rejected').length} icon="x-circle" tone="error" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Rejected' } })} />
        <KpiTile loading={loading} label="Changes requested" value={exams.filter((x) => x.status === 'Changes Requested').length} icon="refresh" tone="warning" onClick={() => go({ page: 'em', view: 'list', filter: { status: 'Changes Requested' } })} />
      </div>
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <Panel title="Review workload">{load.length ? <HBarList items={load} /> : <p className="text-[13px] text-ink-3">No members can review examinations yet.</p>}<p className="mt-3 text-[12px] text-ink-3">{inRev.filter((x) => !x.assignment).length} examination(s) waiting for assignment.</p></Panel>
        <Panel title="Recent review activity">{events.length ? <Timeline items={events.map((r) => ({ id: r.id, at: r.at, actor: pname(r.by), text: <>{r.kind.toLowerCase()} <button className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)} onClick={() => go({ page: 'em', view: 'exam', id: r.ex.id, filter: { tab: 'review' } })}>{r.ex.id}</button> v{r.v}</>, icon: r.kind === 'Approved' ? 'check-circle' : r.kind === 'Rejected' ? 'x-circle' : r.kind === 'Changes requested' ? 'refresh' : r.kind === 'Published' ? 'badge-check' : 'eye', tone: r.kind === 'Approved' ? 'success' : r.kind === 'Rejected' ? 'error' : r.kind === 'Changes requested' ? 'warning' : 'info' }))} /> : <EmptyState compact icon="eye" title="No review activity yet" />}</Panel>
      </div>
    </div>
  );
}

/* ======================= 31 · Review queue + 33 assignment ======================= */
type QK = 'id' | 'name' | 'q' | 'sub' | 'status';
export function ExamReviewQueue() {
  const { exams, meId, route, go, can, org, reviewBlock, roleOfUser, withRole } = useEm();
  const loading = useLoading('er-q');
  const f = route.filter ?? {};
  const [q, setQ] = useState(''); const [who, setWho] = useState(f.who ?? ''); const [status, setStatus] = useState(f.status ?? 'In Review'); const [ind, setInd] = useState('');
  const [sort, setSort] = useState<Sort<QK>>({ k: 'sub', d: 1 });
  const [assign, setAssign] = useState<string | null>(route.dialog === 'assign' ? route.id ?? null : null);
  const submittedAt = (x: Exam) => x.review.find((r) => r.kind === 'Submitted' || r.kind === 'Resubmitted')?.at ?? x.updated;
  const rows = useMemo(() => exams.filter((x) => (status ? x.status === status : ['In Review', 'Changes Requested', 'Approved', 'Rejected'].includes(x.status)) && (!who || (who === 'me' ? x.assignment?.reviewerId === meId : who === 'none' ? !x.assignment : x.assignment?.reviewerId === who)) && (!ind || ecur(x).cfg.basic.industry === ind) && (!q || `${x.id} ${ecur(x).cfg.basic.name}`.toLowerCase().includes(q.toLowerCase())))
    .sort(cmp<Exam>((x) => ({ id: x.id, name: ecur(x).cfg.basic.name, q: totals(ecur(x).cfg).questions, sub: submittedAt(x), status: x.status }[sort.k]), sort.d)), [exams, q, who, status, ind, sort]);
  const reviewers = useExamReviewers();
  return (
    <div>
      <PageHead title="Exam review queue" description="Examinations waiting for review, with their assigned reviewer." />
      <EmTabs tabs={ER_TABS.map((t) => (t.value === 'review-queue' ? { ...t, count: exams.filter((x) => x.status === 'In Review').length } : t))} value="review-queue" />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchField value={q} onChange={setQ} placeholder="Search exam name or ID" className="w-full sm:w-72" />
        <FSel label="Status" value={status} onChange={setStatus} all="All review statuses" options={['In Review', 'Changes Requested', 'Approved', 'Rejected'].map((s) => ({ value: s, label: s }))} />
        <FSel label="Reviewer" value={who} onChange={setWho} all="Any reviewer" options={[{ value: 'me', label: 'Assigned to me' }, { value: 'none', label: 'Unassigned' }, ...reviewers.map((m) => ({ value: m.userId, label: withRole(pname(m.userId), m.userId) }))]} />
        <FSel label="Industry" value={ind} onChange={setInd} all="All industries" options={[...new Set(exams.map((x) => ecur(x).cfg.basic.industry))].map((i) => ({ value: i, label: taxName(i) }))} />
      </div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {loading ? <TableSkeleton rows={5} cols={8} /> : !rows.length ? (q || who || ind ? <NoResults q={q} filtered onClear={() => { setQ(''); setWho(''); setInd(''); }} /> : <EmptyState icon="inbox" title="Nothing waiting for review" body="Submitted examinations appear here." />) : (
          <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-[14px]">
            <thead className="bg-surface-2 text-[12px] font-semibold uppercase tracking-wide text-ink-3"><tr><SortTh k="id" label="Exam ID" sort={sort} setSort={setSort} /><SortTh k="name" label="Exam name" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start">Academy</th><th className="px-3 py-2.5 text-start">Industry</th><SortTh k="q" label="Questions" sort={sort} setSort={setSort} className="text-end" /><SortTh k="sub" label="Submitted" sort={sort} setSort={setSort} /><th className="px-3 py-2.5 text-start">Reviewer</th><SortTh k="status" label="Status" sort={sort} setSort={setSort} /><th className="sticky end-0 bg-surface-2 px-3 py-2.5 text-end">Actions</th></tr></thead>
            <tbody>{rows.map((x) => { const c = ecur(x).cfg; const blk = reviewBlock(x); return (
              <tr key={x.id} className="border-t border-line hover:bg-surface-2/60">
                <td className="px-3 py-3 font-mono text-[12px] text-ink-3">{x.id}</td>
                <td className="max-w-[260px] px-3 py-3"><span className="font-medium">{c.basic.name}</span><span className="block text-[12px] text-ink-3">{examType(c.basic.type).label} · v{ecur(x).v}</span></td>
                <td className="px-3 py-3 text-[13px]">{org.name}</td><td className="px-3 py-3 text-[13px] text-ink-2">{taxName(c.basic.industry)}</td>
                <td className="px-3 py-3 text-end tabular">{totals(c).questions}</td><td className="whitespace-nowrap px-3 py-3 text-[13px]">{fmtD(submittedAt(x))}<span className="block text-[12px] text-ink-3">by {pname(x.authorId)}</span></td>
                <td className="px-3 py-3 text-[13px]">{x.assignment ? <><span className="block whitespace-nowrap">{pname(x.assignment.reviewerId)}</span><span className="block whitespace-nowrap text-[12px] text-ink-3">{roleOfUser(x.assignment.reviewerId)}</span><span className="mt-1 flex items-center gap-1.5 whitespace-nowrap"><Badge tone={PRIO_TONE[x.assignment.priority]}>{x.assignment.priority}</Badge><span className="text-[12px] text-ink-3">due {fmtD(x.assignment.due)}</span></span></> : <Badge tone="warning">Assignment pending</Badge>}</td>
                <td className="px-3 py-3"><EBadge s={x.status} /></td>
                <td className="sticky end-0 bg-surface px-3 py-3 text-end"><div className="flex justify-end gap-1">
                  {x.status === 'In Review' && <GuardBtn size="sm" reason={blk} onClick={() => go({ page: 'em', view: 'review-ws', id: x.id })}>Review</GuardBtn>}
                  {x.status === 'In Review' && can.publish && <Button size="sm" variant="ghost" onClick={() => setAssign(x.id)}>{x.assignment ? 'Reassign' : 'Assign'}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'exam', id: x.id })}>View</Button></div></td>
              </tr>); })}</tbody></table></div>)}
      </div>
      {assign && <AssignDialog id={assign} onClose={() => setAssign(null)} />}
    </div>
  );
}
export function AssignDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { examById, setExams, toast, meId, can, withRole } = useEm();
  const e = examById(id)!;
  const rev = useExamReviewers(e);
  const [f, setF] = useState({ reviewerId: e.assignment?.reviewerId ?? '', priority: e.assignment?.priority ?? 'Normal', due: e.assignment?.due ?? '2026-12-23', note: e.assignment?.note ?? '' });
  const [tried, setTried] = useState(false);
  const errs = { reviewerId: !f.reviewerId ? 'Choose a reviewer.' : '', due: !f.due ? 'Choose a deadline.' : f.due < TODAY ? 'The deadline can’t be in the past.' : '' };
  const ok = !errs.reviewerId && !errs.due;
  if (!can.publish) return <Modal open onClose={onClose} title="Can’t assign reviewers" icon="lock"><p className="text-[14px]">Assigning reviewers needs the “Publish exams” permission.</p></Modal>;
  return (
    <Modal open onClose={onClose} title={`Assign reviewer · ${e.id}`} icon="user" description={`${ecur(e).cfg.basic.name} · authored by ${pname(e.authorId)}, who can’t review it.`}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => { setTried(true); if (!ok) return; setExams((xs) => xs.map((x) => (x.id === id ? { ...x, assignment: { reviewerId: f.reviewerId, priority: f.priority as 'Normal', due: f.due, note: f.note || undefined, by: meId, at: NOW }, review: [{ id: `ER-${Date.now() % 100000}`, at: NOW, kind: 'Assigned' as EReviewKind, by: meId, v: ecur(x).v, note: `Assigned to ${withRole(pname(f.reviewerId), f.reviewerId)}` }, ...x.review] } : x))); toast({ tone: 'success', title: `Assigned to ${pname(f.reviewerId)} (simulated)`, body: 'No notification was sent.' }); onClose(); }}>{e.assignment ? 'Reassign' : 'Assign'}</Button></>}>
      <div className="space-y-3">
        <Field label="Reviewer" htmlFor="as-r" required error={tried ? errs.reviewerId || undefined : undefined}><Select id="as-r" invalid={tried && !!errs.reviewerId} value={f.reviewerId} onChange={(v) => setF({ ...f, reviewerId: v })} options={rev.map((m) => ({ value: m.userId, label: withRole(`${pname(m.userId)}${m.userId === meId ? ' (you)' : ''}`, m.userId) }))} placeholder={rev.length ? 'Select a reviewer…' : 'No eligible reviewers'} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Priority" htmlFor="as-p"><Select id="as-p" value={f.priority} onChange={(v) => setF({ ...f, priority: v as 'Normal' })} options={['Normal', 'High', 'Urgent'].map((p) => ({ value: p, label: p }))} /></Field>
          <Field label="Review deadline" htmlFor="as-d" required error={tried || f.due < TODAY ? errs.due || undefined : undefined}><input id="as-d" type="date" value={f.due} min={TODAY} onChange={(x) => setF({ ...f, due: x.target.value })} className={cx('h-10 w-full rounded-control border bg-surface px-3 text-[14px]', errs.due && (tried || f.due < TODAY) ? 'border-error' : 'border-line', focusRing)} /></Field>
        </div>
        <Field label="Assignment note" htmlFor="as-n" optional><Textarea id="as-n" rows={3} value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ======================= 32 · Review workspace ======================= */
const CHECKS = ['Examination description is clear', 'Taxonomy is appropriate', 'Question selection is valid', 'Questions are approved', 'Question versions are fixed', 'Total marks are correct', 'Evaluation configuration is valid', 'Passing criteria are clear', 'Instructions are complete', 'No obvious configuration conflicts'];
export function ExamReviewWorkspace({ id }: { id?: string }) {
  const { examById, go, reviewBlock, setStatus, toast, logE, questions, route, org, can, withRole } = useEm();
  const e = examById(id);
  const [checks, setChecks] = useState<string[]>([]);
  const [dialog, setDialog] = useState(route.dialog ?? '');
  const [noteOpen, setNoteOpen] = useState(false); const [note, setNote] = useState('');
  const [sec, setSec] = useState('details');
  if (!e || e.orgId !== org.id) return <EmptyState icon="clipboard" title="Examination not found" />;
  const blk = reviewBlock(e);
  if (!can.publish) return <><PageHead title="Exam review" /><NoPermission perm="exam.publish" what="review examinations" /></>;
  const v = ecur(e); const c = v.cfg; const t = totals(c);
  const ch = validate(c, questions, e.orgId); const errs = blocking(ch); const stop = isForced(v) ? 0 : errs.length;
  const all = checks.length === CHECKS.length;
  const done = (kind: 'Approved' | 'Rejected' | 'Changes Requested', why?: string) => {
    const status = kind; setStatus(e.id, status, { kind: kind === 'Changes Requested' ? 'Changes requested' : kind, note: why }, kind === 'Approved' ? { approved: TODAY } : {});
    logE({ kind: kind === 'Approved' ? 'approved' : kind === 'Rejected' ? 'rejected' : 'changes', text: `${kind === 'Changes Requested' ? 'requested changes on' : kind.toLowerCase()} ${e.id} v${v.v}`, ref: e.id });
    setDialog(''); toast({ tone: kind === 'Approved' ? 'success' : 'info', title: `${e.id} v${v.v} ${kind === 'Changes Requested' ? 'returned with changes requested' : kind.toLowerCase()} (simulated)`, body: kind === 'Approved' ? 'Approval doesn’t publish the examination. Previous versions are kept.' : PROTO_E });
    go({ page: 'em', view: 'exam', id: e.id, filter: { tab: 'review' } });
  };
  const SECS: [string, string, ReactNode][] = [
    ['details', 'Examination details', <DL rows={[['Name', c.basic.name], ['Code', c.basic.code || '—'], ['Description', c.basic.desc || c.basic.short || '—'], ['Taxonomy', `${taxName(c.basic.industry || null)} › ${taxName(c.basic.category || null)}${c.basic.domain ? ` › ${taxName(c.basic.domain)}` : ''}`], ['Type', examType(c.basic.type).label], ['Language', c.basic.lang], ['Author', pname(e.authorId)], ['Submitted', fmtDT(e.review.find((r) => r.kind === 'Submitted' || r.kind === 'Resubmitted')?.at ?? e.updated)]]} />],
    ['structure', 'Exam structure', <StructureTable e={e} />],
    ['questions', 'Question selection summary', <DL rows={[['Questions', `${t.questions}${t.random ? ' drawn per attempt' : ''}`], ['Total marks', t.marks], ['Types', [...new Set(c.items.map((i) => questions.find((q) => q.id === i.qid)?.type))].filter(Boolean).length + ' question types'], ['Sections', c.sections.map((s) => `${s.name} (${c.items.filter((i) => i.sectionId === s.id).length})`).join(' · ')]]} />],
    ['snapshot', 'Question version snapshot', <div className="-mx-5 -mb-5"><SnapshotTable e={e} /></div>],
    ['evaluation', 'Evaluation configuration', <EvalSummary e={e} />],
    ['availability', 'Availability settings', <DL rows={[['Availability', c.availability.mode === 'immediate' ? 'Immediately after publishing' : `${fmtDT(c.availability.start)} → ${c.availability.end ? fmtDT(c.availability.end) : 'no end'} (${c.availability.tz})`], ['Attempts', c.attempts.unlimited ? 'Unlimited' : c.attempts.max], ['Eligibility', c.eligibility.mode], ['Rules', `${fmtMin(c.rules.duration)} · ${c.rules.navigation === 'linear' ? 'forward only' : 'free navigation'}${c.rules.autoSubmit ? ' · auto-submit' : ''}`]]} />],
    ['validation', 'Validation summary', <div className="space-y-2">{errs.length ? <Alert tone="error" title={`${errs.length} blocking error${errs.length === 1 ? '' : 's'}`}><ul className="list-disc ps-5">{errs.flatMap((k) => k.msgs).map((m) => <li key={m}>{m}</li>)}</ul></Alert> : <Alert tone="success" title="No blocking errors" />}{warnings(ch).length > 0 && <Alert tone="warning" title={`${warnings(ch).length} warning(s)`}><ul className="list-disc ps-5">{warnings(ch).flatMap((k) => k.msgs).map((m) => <li key={m}>{m}</li>)}</ul></Alert>}</div>],
  ];
  return (
    <div>
      <PageHead back={{ label: 'Review queue', onClick: () => go({ page: 'em', view: 'review-queue' }) }} title={`Review · ${c.basic.name}`} meta={<><EBadge s={e.status} /><span className="font-mono text-[12px] text-ink-3">{e.id} · v{v.v}</span></>}
        actions={<Button variant="outline" leftIcon="eye" onClick={() => go({ page: 'em', view: 'preview', id: e.id })}>Preview as candidate</Button>} />
      {blk && <div className="mb-4"><Alert tone="warning" title="You can’t review this examination">{blk}</Alert></div>}
      {e.status !== 'In Review' && <div className="mb-4"><Alert tone="info" title={`This examination is ${e.status.toLowerCase()}`}>Only examinations in review can be approved, rejected or returned.</Alert></div>}
      {e.assignment && <p className="mb-3 text-[13px] text-ink-2">Assigned to <b>{withRole(pname(e.assignment.reviewerId), e.assignment.reviewerId)}</b> · {e.assignment.priority} priority · due {fmtD(e.assignment.due)}{e.assignment.note ? ` · “${e.assignment.note}”` : ''}</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-3">
          <div className="flex gap-1 overflow-x-auto rounded-control border border-line bg-surface p-1 xl:hidden">{SECS.map(([k, l]) => <button key={k} onClick={() => setSec(k)} className={cx('whitespace-nowrap rounded px-2.5 py-1 text-[13px] cursor-pointer', focusRing, sec === k ? 'bg-brand-dark text-white' : 'text-ink-2')}>{l}</button>)}</div>
          {SECS.map(([k, l, body]) => <Panel key={k} title={l} className={cx(sec !== k && 'hidden xl:block')}>{body}</Panel>)}
        </div>
        <aside className="min-w-0 xl:sticky xl:top-4 xl:self-start">
          <Panel title="Review checklist" actions={<span className="text-[13px] tabular text-ink-3">{checks.length}/{CHECKS.length}</span>}>
            <fieldset disabled={!!blk || e.status !== 'In Review'} className="flex flex-col items-start gap-2">{CHECKS.map((k) => <Checkbox key={k} checked={checks.includes(k)} onChange={(on) => setChecks((x) => (on ? [...x, k] : x.filter((y) => y !== k)))} label={k} />)}</fieldset>
            {stop > 0 && <p className="mt-3 text-[12px] text-error">Approval is disabled: {errs.length} blocking validation error{errs.length === 1 ? '' : 's'}.</p>}
            {!stop && errs.length > 0 && <p className="mt-3 text-[12px] text-warning-700">Force-submitted for prototype review: {errs.length} blocking validation error{errs.length === 1 ? ' doesn’t' : 's don’t'} stop approval.</p>}
            <div className="mt-4 grid gap-2">
              <GuardBtn reason={blk ?? (e.status !== 'In Review' ? 'Not in review.' : stop ? 'Blocking validation errors remain.' : !all ? 'Complete every checklist item to approve.' : null)} leftIcon="check-circle" onClick={() => setDialog('approve')}>Approve</GuardBtn>
              <GuardBtn reason={blk ?? (e.status !== 'In Review' ? 'Not in review.' : null)} variant="outline" leftIcon="refresh" onClick={() => setDialog('changes')}>Request changes</GuardBtn>
              <GuardBtn reason={blk ?? (e.status !== 'In Review' ? 'Not in review.' : null)} variant="outline" leftIcon="x-circle" onClick={() => setDialog('reject')}>Reject</GuardBtn>
              <Button variant="ghost" leftIcon="message" disabled={!!blk} onClick={() => setNoteOpen(true)}>Add internal note</Button>
            </div>
          </Panel>
          <Panel title="History" className="mt-3"><ReviewTrail e={e} /></Panel>
        </aside>
      </div>
      <ConfirmDialog open={dialog === 'approve'} onClose={() => setDialog('')} title={`Approve ${e.id} v${v.v}?`} icon="check-circle" tone="success" body={null} confirmLabel="Approve"
        consequences={['Approval doesn’t publish the examination. A member with “Publish exams” publishes it separately.', 'The pinned question versions are fixed for this examination version.', ...(elive(e) ? [`v${elive(e)!.v} stays live until v${v.v} is published.`] : [])]} reason="optional" reasonLabel="Approval note" onConfirm={(why) => done('Approved', why || undefined)} />
      <ConfirmDialog open={dialog === 'changes'} onClose={() => setDialog('')} title="Request changes" icon="refresh" tone="warning" body={null} confirmLabel="Request changes" reason="required" reasonLabel="What needs to change" reasonHint="At least 10 characters. The author sees this."
        consequences={['The examination returns to the author as Changes Requested.', 'They can edit this version and resubmit.']} onConfirm={(why) => done('Changes Requested', why)} />
      <ConfirmDialog open={dialog === 'reject'} onClose={() => setDialog('')} title="Reject examination" icon="x-circle" tone="error" destructive body={null} confirmLabel="Reject" reason="required" reasonLabel="Reason for rejection" reasonHint="At least 10 characters. The author sees this."
        consequences={['This version is rejected and can’t be published.', 'The author can create a new version to try again. Nothing is deleted.']} onConfirm={(why) => done('Rejected', why)} />
      <Modal open={noteOpen} onClose={() => setNoteOpen(false)} title="Add internal note" icon="message" description="Visible to reviewers and the author in the review history."
        footer={<><Button variant="outline" onClick={() => setNoteOpen(false)}>Cancel</Button><Button disabled={note.trim().length < 3} onClick={() => { setStatus(e.id, e.status, { kind: 'Note', note }); setNoteOpen(false); setNote(''); toast({ tone: 'success', title: 'Note added (simulated)' }); }}>Add note</Button></>}>
        <Textarea aria-label="Note" rows={4} value={note} onChange={(x) => setNote(x.target.value)} />
      </Modal>
    </div>
  );
}

/* ======================= 34 · Review history ======================= */
export function ExamReviewHistory() {
  const { exams, go } = useEm();
  const [kind, setKind] = useState(''); const [ex, setEx] = useState('');
  const KINDS: EReviewKind[] = ['Submitted', 'Assigned', 'Review started', 'Changes requested', 'Resubmitted', 'Approved', 'Rejected', 'Published', 'Note', 'New version'];
  const ev = exams.flatMap((x) => x.review.map((r) => ({ ...r, ex: x }))).filter((r) => (!kind || r.kind === kind) && (!ex || r.ex.id === ex)).sort((a, b) => (a.at < b.at ? 1 : -1));
  const I: Record<string, [IconName, 'brand' | 'success' | 'warning' | 'error' | 'info' | 'neutral']> = { Submitted: ['eye', 'info'], Assigned: ['user', 'neutral'], 'Review started': ['eye', 'info'], 'Changes requested': ['refresh', 'warning'], Resubmitted: ['eye', 'info'], Approved: ['check-circle', 'success'], Rejected: ['x-circle', 'error'], Published: ['badge-check', 'brand'], Note: ['message', 'neutral'], 'New version': ['layers', 'neutral'] };
  return (
    <div>
      <PageHead title="Exam review history" description="Every submission, assignment, decision and publication. History is append-only." />
      <EmTabs tabs={ER_TABS} value="review-history" />
      <div className="mb-3 flex flex-wrap gap-2"><FSel label="Event" value={kind} onChange={setKind} all="All events" options={KINDS.map((k) => ({ value: k, label: k }))} /><FSel label="Examination" value={ex} onChange={setEx} all="All examinations" options={exams.map((x) => ({ value: x.id, label: `${x.id} · ${ecur(x).cfg.basic.name}` }))} /></div>
      <Panel>{ev.length ? <Timeline items={ev.map((r) => ({ id: r.id, at: r.at, actor: pname(r.by), text: <>{r.kind.toLowerCase()} · <button className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)} onClick={() => go({ page: 'em', view: 'exam', id: r.ex.id, filter: { tab: 'review' } })}>{r.ex.id}</button> v{r.v} <span className="text-ink-3">{ecur(r.ex).cfg.basic.name}</span></>, detail: r.note, icon: I[r.kind][0], tone: I[r.kind][1] }))} /> : <EmptyState compact icon="clock" title="No events match" />}</Panel>
    </div>
  );
}

/* ======================= 35 · Publish ======================= */
export function PublishPage({ id }: { id?: string }) {
  const { examById, go, can, setStatus, toast, logE, questions, route } = useEm();
  const e = examById(id);
  const [open, setOpen] = useState(route.dialog === 'publish');
  const [ack, setAck] = useState(false);
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  if (!can.publish) return <><PageHead title="Publish examination" /><NoPermission perm="exam.publish" what="publish examinations" /></>;
  const v = ecur(e); const c = v.cfg; const ch = validate(c, questions, e.orgId); const live = elive(e);
  const sched = c.availability.mode === 'scheduled';
  const items: [string, boolean, string][] = [
    ['Approved examination', e.status === 'Approved', e.status === 'Approved' ? `Approved ${fmtD(v.approved)} by ${pname(v.reviewerId)}` : `Status is ${e.status}`],
    ['Valid question selection', !ch.find((k) => k.id === 'count' && k.level === 'error'), `${totals(c).questions} questions`],
    ['Fixed question versions', !ch.find((k) => k.id === 'versions' && k.level === 'error'), 'All pinned versions are approved'],
    ['Evaluation settings', !ch.find((k) => k.id === 'evaluation' && k.level === 'error'), evalMethod(c.evaluation.method).label],
    ['Availability', !ch.find((k) => k.id === 'availability' && k.level === 'error'), sched ? `Scheduled ${fmtDT(c.availability.start)}` : 'Immediately'],
    ['Candidate instructions', !!c.basic.instructions.trim(), c.basic.instructions ? 'Provided' : 'Missing'],
    ['Review completion', e.review.some((r) => r.kind === 'Approved' && r.v === v.v), 'Reviewed by someone other than the author'],
  ];
  // A force-submitted version skips the validation items (temporary prototype control), never the approval itself.
  const forced = isForced(v); const ready = items.every((x, i) => x[1] || (forced && i > 0 && i < items.length - 1));
  /** Free, open or invited access: no marketplace product is needed. */
  const direct = isDirectAccess(c.eligibility.mode);
  return (
    <div>
      <PageHead back={{ label: e.id, onClick: () => go({ page: 'em', view: 'exam', id: e.id }) }} title="Publish examination" meta={<><EBadge s={e.status} /><span className="font-mono text-[12px] text-ink-3">{e.id} · v{v.v}</span></>} description={c.basic.name} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Final publishing checklist">
          {forced && items.some((x) => !x[1]) && <div className="mb-3"><Alert tone="warning" title="Force-submitted for prototype review">Failed validation items don’t stop publishing. Approval by another member is still required.</Alert></div>}
          <ul className="divide-y divide-line">{items.map(([l, ok, d]) => <li key={l} className="flex items-start gap-3 py-3"><Icon name={ok ? 'check-circle' : 'x-circle'} size={18} className={cx('mt-0.5', ok ? 'text-success' : 'text-error')} /><div><p className="text-[14px] font-medium">{l}</p><p className="text-[13px] text-ink-3">{d}</p></div></li>)}</ul>
        </Panel>
        <Panel title="What publishing does">
          <ul className="space-y-2 text-[13px] text-ink-2">
            <li className="flex gap-2"><Icon name="lock" size={15} className="mt-0.5 shrink-0 text-brand" />Version {v.v} becomes immutable, together with its question version snapshot.</li>
            <li className="flex gap-2"><Icon name="store" size={15} className="mt-0.5 shrink-0 text-brand" />{direct ? 'Candidates who are allowed to take it find it in their workspace. It can also be added to a marketplace product.' : 'The examination can be added to a marketplace product. Products and pricing are set in Products & Marketplace.'}</li>
            {live && <li className="flex gap-2"><Icon name="layers" size={15} className="mt-0.5 shrink-0 text-brand" />v{live.v} is marked Superseded. Its content and results are kept unchanged.</li>}
            <li className="flex gap-2"><Icon name="calendar" size={15} className="mt-0.5 shrink-0 text-brand" />{sched ? `Scheduled: available from ${fmtDT(c.availability.start)}.` : direct ? 'Available to candidates straight away.' : 'Available as soon as it’s linked to a product.'}</li>
          </ul>
          <GuardBtn className="mt-4 w-full" reason={ready ? null : 'Complete every checklist item first.'} leftIcon="badge-check" onClick={() => setOpen(true)}>{sched ? 'Schedule publication…' : 'Publish…'}</GuardBtn>
        </Panel>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={`${sched ? 'Schedule' : 'Publish'} ${e.id} v${v.v}?`} icon="badge-check" tone="brand" description={direct ? 'Please confirm. In this prototype, sample candidates in this browser can then take the examination. Nothing is published outside it.' : 'Please confirm. Candidates get it through a marketplace product. In this prototype nothing is published outside this browser.'}
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!ack} onClick={() => { setStatus(e.id, sched ? 'Scheduled' : 'Published', { kind: 'Published', note: sched ? `Scheduled for ${fmtDT(c.availability.start)}` : undefined }, { published: TODAY }); logE({ kind: 'published', text: `${sched ? 'scheduled' : 'published'} ${e.id} v${v.v}`, ref: e.id }); setOpen(false); toast({ tone: 'success', title: `${e.id} v${v.v} ${sched ? 'scheduled' : 'published'} (simulated)`, body: direct && !sched ? 'It’s now listed for the sample candidates of this prototype.' : direct ? 'It opens for the sample candidates of this prototype on that date.' : 'Add it to a product in Products & Marketplace to offer it to candidates.' }); go({ page: 'em', view: 'exam', id: e.id }); }}>{sched ? 'Schedule' : 'Publish'}</Button></>}>
        <DL cols={1} rows={[['Examination', c.basic.name], ['Version', `v${v.v} · ${totals(c).questions} questions · ${totals(c).marks} marks`], ['Availability', sched ? `${fmtDT(c.availability.start)} (${c.availability.tz})` : 'Immediate'], ...(live ? [['Replaces', `v${live.v} (kept as Superseded)`] as [string, string]] : [])]} />
        <div className="mt-4"><Checkbox checked={ack} onChange={setAck} label="I understand published versions can’t be edited; changes need a new version that goes through review again." /></div>
      </Modal>
    </div>
  );
}

/* ======================= 36 · Version history ======================= */
export function ExamVersions({ id }: { id?: string }) {
  const { examById, go, can, route } = useEm();
  const e = examById(id);
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  const view = route.filter?.view ? e.versions.find((v) => v.v === Number(route.filter!.view)) : undefined;
  const draft = ['Draft', 'Changes Requested', 'In Review'].includes(ecur(e).status);
  return (
    <div>
      <PageHead back={{ label: e.id, onClick: () => go({ page: 'em', view: 'exam', id: e.id }) }} title="Examination version history" description={ecur(e).cfg.basic.name}
        actions={<><Button variant="outline" leftIcon="layers" disabled={e.versions.length < 2} onClick={() => go({ page: 'em', view: 'compare', id: e.id, filter: { a: String(e.versions[e.versions.length - 2]?.v ?? 1), b: String(ecur(e).v) } })}>Compare versions</Button>
          <GuardBtn reason={!can.create ? 'Your role doesn’t include “Create exams”.' : draft ? `v${ecur(e).v} is already an unpublished version.` : e.status === 'Archived' ? 'Archived examinations are read-only.' : null} leftIcon="plus" onClick={() => go({ page: 'em', view: 'new-version', id: e.id })}>Create new version</GuardBtn></>} />
      <Alert tone="info" title="Published versions are immutable">A published or superseded version is never edited or deleted. New versions are added on top and go through validation and review.</Alert>
      <Panel className="mt-4" pad={false}><VersionList e={e} /></Panel>
      {view && <Panel className="mt-4" title={`Version ${view.v} · ${view.status}`} actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'em', view: 'versions', id: e.id })}>Close</Button>}>
        <DL rows={[['Name', view.cfg.basic.name], ['Type', examType(view.cfg.basic.type).label], ['Questions', totals(view.cfg).questions], ['Marks', totals(view.cfg).marks], ['Duration', fmtMin(view.cfg.rules.duration)], ['Evaluation', evalMethod(view.cfg.evaluation.method).label], ['Created', `${fmtD(view.created)} by ${pname(view.authorId)}`], ['Published', view.published ? fmtD(view.published) : '—'], ['Change summary', view.summary]]} />
        <h3 className="mb-2 mt-4 text-[14px] font-semibold">Pinned question versions</h3><div className="-mx-5 -mb-5"><SnapshotTable e={e} cfg={view.cfg} /></div>
      </Panel>}
    </div>
  );
}

/* ======================= 37 · Version comparison ======================= */
type Row = { area: string; field: string; a: ReactNode; b: ReactNode; kind: 'Added' | 'Removed' | 'Modified' };
const s = (x: unknown) => (x === undefined || x === null || x === '' ? '—' : Array.isArray(x) ? x.join(', ') || '—' : String(x));
function diff(A: Config, B: Config, qv: (qid: string, v: number) => string): Row[] {
  const out: Row[] = [];
  const cmp1 = (area: string, field: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ area, field, a: s(a), b: s(b), kind: !a && b ? 'Added' : a && !b ? 'Removed' : 'Modified' }); };
  cmp1('Basic information', 'Name', A.basic.name, B.basic.name); cmp1('Basic information', 'Short description', A.basic.short, B.basic.short); cmp1('Basic information', 'Description', A.basic.desc, B.basic.desc); cmp1('Basic information', 'Taxonomy', `${taxName(A.basic.industry || null)} › ${taxName(A.basic.category || null)}`, `${taxName(B.basic.industry || null)} › ${taxName(B.basic.category || null)}`); cmp1('Basic information', 'Type', examType(A.basic.type).label, examType(B.basic.type).label); cmp1('Basic information', 'Difficulty', A.basic.difficulty, B.basic.difficulty); cmp1('Basic information', 'Tags', A.basic.tags, B.basic.tags);
  const ids = [...new Set([...A.sections.map((x) => x.id), ...B.sections.map((x) => x.id)])];
  ids.forEach((id) => { const a = A.sections.find((x) => x.id === id); const b = B.sections.find((x) => x.id === id); if (!a) out.push({ area: 'Exam structure', field: `Section “${b!.name}”`, a: '—', b: 'Added', kind: 'Added' }); else if (!b) out.push({ area: 'Exam structure', field: `Section “${a.name}”`, a: 'Present', b: '—', kind: 'Removed' }); else { cmp1('Exam structure', `${a.name} · name`, a.name, b.name); cmp1('Exam structure', `${a.name} · duration`, a.duration ? fmtMin(a.duration) : '', b.duration ? fmtMin(b.duration) : ''); cmp1('Exam structure', `${a.name} · required`, a.mandatory ? 'Mandatory' : 'Optional', b.mandatory ? 'Mandatory' : 'Optional'); } });
  cmp1('Exam structure', 'Total duration', fmtMin(A.rules.duration), fmtMin(B.rules.duration)); cmp1('Exam structure', 'Navigation', A.rules.navigation, B.rules.navigation);
  const aq = A.items.map((i) => i.qid), bq = B.items.map((i) => i.qid);
  bq.filter((x) => !aq.includes(x)).forEach((x) => out.push({ area: 'Selected questions', field: x, a: '—', b: qv(x, B.items.find((i) => i.qid === x)!.v), kind: 'Added' }));
  aq.filter((x) => !bq.includes(x)).forEach((x) => out.push({ area: 'Selected questions', field: x, a: qv(x, A.items.find((i) => i.qid === x)!.v), b: '—', kind: 'Removed' }));
  A.items.forEach((i) => { const j = B.items.find((x) => x.qid === i.qid); if (j && j.v !== i.v) out.push({ area: 'Question versions', field: i.qid, a: `v${i.v}`, b: `v${j.v}`, kind: 'Modified' }); if (j && j.marks !== i.marks) out.push({ area: 'Question versions', field: `${i.qid} marks`, a: i.marks, b: j.marks, kind: 'Modified' }); });
  cmp1('Evaluation', 'Method', evalMethod(A.evaluation.method).label, evalMethod(B.evaluation.method).label); cmp1('Evaluation', 'Pass threshold', `${A.evaluation.passPct}%`, `${B.evaluation.passPct}%`); cmp1('Evaluation', 'Negative marking', A.scoring.negative ? `−${A.scoring.penalty}` : 'Off', B.scoring.negative ? `−${B.scoring.penalty}` : 'Off');
  cmp1('Availability', 'Mode', A.availability.mode, B.availability.mode); cmp1('Availability', 'Start', A.availability.start, B.availability.start); cmp1('Availability', 'Attempts', A.attempts.unlimited ? 'Unlimited' : A.attempts.max, B.attempts.unlimited ? 'Unlimited' : B.attempts.max); cmp1('Availability', 'Score kept', A.attempts.policy, B.attempts.policy);
  cmp1('Candidate instructions', 'Instructions', A.basic.instructions, B.basic.instructions);
  return out;
}
const KTONE = { Added: 'success', Removed: 'error', Modified: 'warning' } as const;
export function ExamCompare({ id }: { id?: string }) {
  const { examById, go, route, questions } = useEm();
  const e = examById(id);
  const [a, setA] = useState(Number(route.filter?.a ?? 1)); const [b, setB] = useState(Number(route.filter?.b ?? 2));
  const [only, setOnly] = useState('');
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  const A = e.versions.find((v) => v.v === a); const B = e.versions.find((v) => v.v === b);
  const qv = (qid: string, v: number) => `${qid} v${v}`;
  const rows = A && B ? diff(A.cfg, B.cfg, qv).filter((r) => !only || r.kind === only) : [];
  const areas = ['Basic information', 'Exam structure', 'Selected questions', 'Question versions', 'Evaluation', 'Availability', 'Candidate instructions'];
  const opts = e.versions.map((v) => ({ value: String(v.v), label: `v${v.v} · ${v.status}` }));
  return (
    <div>
      <PageHead back={{ label: 'Version history', onClick: () => go({ page: 'em', view: 'versions', id: e.id }) }} title="Compare examination versions" description={ecur(e).cfg.basic.name} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="From" htmlFor="cv-a"><Select id="cv-a" value={String(a)} onChange={(v) => setA(Number(v))} options={opts} /></Field><Icon name="arrow-right" size={18} className="mb-2.5 text-ink-3" />
        <Field label="To" htmlFor="cv-b"><Select id="cv-b" value={String(b)} onChange={(v) => setB(Number(v))} options={opts} /></Field>
        <FSel label="Change type" value={only} onChange={setOnly} all="All changes" options={['Added', 'Removed', 'Modified'].map((k) => ({ value: k, label: k }))} />
        <span className="flex gap-2 pb-2 text-[12px]">{(['Added', 'Removed', 'Modified'] as const).map((k) => <Badge key={k} tone={KTONE[k]}>{k} {A && B ? diff(A.cfg, B.cfg, qv).filter((r) => r.kind === k).length : 0}</Badge>)}</span>
      </div>
      {a === b ? <Alert tone="info" title="Choose two different versions" /> : !rows.length ? <Panel><EmptyState compact icon="check" title="No differences" body="These versions have the same configuration." /></Panel> : (
        <div className="space-y-4">{areas.map((area) => { const rs = rows.filter((r) => r.area === area); if (!rs.length) return null; return (
          <Panel key={area} title={area} pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[14px]"><thead className="bg-surface-2 text-[12px] uppercase tracking-wide text-ink-3"><tr><th className="w-48 px-4 py-2 text-start">Field</th><th className="px-3 py-2 text-start">v{a}</th><th className="px-3 py-2 text-start">v{b}</th><th className="w-28 px-3 py-2 text-start">Change</th></tr></thead>
            <tbody>{rs.map((r, i) => <tr key={i} className="border-t border-line align-top"><td className="px-4 py-2.5 font-medium">{r.field}</td><td className={cx('px-3 py-2.5 text-[13px]', r.kind !== 'Added' && 'bg-error-50/50 text-ink-2', r.kind === 'Removed' && 'line-through')}>{r.a}</td><td className={cx('px-3 py-2.5 text-[13px]', r.kind !== 'Removed' && 'bg-success-50/50')}>{r.b}</td><td className="px-3 py-2.5"><Badge tone={KTONE[r.kind]}>{r.kind}</Badge></td></tr>)}</tbody></table></div></Panel>); })}</div>)}
      <p className="mt-3 text-[12px] text-ink-3">Comparing never changes either version.</p>
    </div>
  );
}

/* ======================= 38 · Create new version ======================= */
export function NewVersionPage({ id }: { id?: string }) {
  const { examById, go, can, setExams, meId, toast, logE, questions } = useEm();
  const e = examById(id);
  const [summary, setSummary] = useState(''); const [tried, setTried] = useState(false);
  const [areas, setAreas] = useState<string[]>([]);
  const [upd, setUpd] = useState<string[]>([]);
  if (!e) return <EmptyState icon="clipboard" title="Examination not found" />;
  if (!can.create) return <><PageHead title="Create new version" /><NoPermission perm="exam.create" what="create examination versions" /></>;
  const base = ecur(e); const live = elive(e);
  const draftExists = ['Draft', 'Changes Requested', 'In Review'].includes(base.status);
  const nv = base.v + 1;
  const newer = base.cfg.items.map((i) => { const q = questions.find((x) => x.id === i.qid); const lv = q && liveVersion(q); return { i, lv }; }).filter((x) => x.lv && x.lv.v > x.i.v);
  const create = () => { setTried(true); if (summary.trim().length < 10) return;
    const cfg: Config = { ...base.cfg, previewed: false, items: base.cfg.items.map((i) => (upd.includes(i.qid) ? { ...i, v: newer.find((x) => x.i.qid === i.qid)!.lv!.v } : i)) };
    const ver: EVersion = { v: nv, status: 'Draft', authorId: meId, created: TODAY, summary: summary.trim(), cfg };
    setExams((xs) => xs.map((x) => (x.id === e.id ? { ...x, status: 'Draft', updated: TODAY, versions: [...x.versions, ver], review: [{ id: `ER-${Date.now() % 100000}`, at: NOW, kind: 'New version', by: meId, v: nv, note: summary.trim() }, ...x.review] } : x)));
    logE({ kind: 'version', text: `created version ${nv} of ${e.id}`, ref: e.id });
    toast({ tone: 'success', title: `Draft v${nv} created (simulated)`, body: `v${base.v} is unchanged${live ? ' and stays live' : ''}.` });
    go({ page: 'em', view: 'edit', id: e.id, filter: { step: areas.includes('evaluation') ? 'eval' : areas.includes('availability') ? 'availability' : upd.length || areas.includes('questions') ? 'snapshot' : 'basic' } }); };
  if (draftExists) return <><PageHead back={{ label: e.id, onClick: () => go({ page: 'em', view: 'exam', id: e.id }) }} title="Create new version" /><Panel><EmptyState icon="layers" title={`v${base.v} is already an unpublished version`} body="Finish, submit or withdraw the current draft before starting another." action={<Button onClick={() => go({ page: 'em', view: 'edit', id: e.id, filter: { step: 'basic' } })}>Open v{base.v}</Button>} /></Panel></>;
  return (
    <div>
      <PageHead back={{ label: e.id, onClick: () => go({ page: 'em', view: 'exam', id: e.id }) }} title="Create new examination version" description={base.cfg.basic.name} />
      <Alert tone="info" title={`v${base.v} stays exactly as it is`}>The new draft copies v{base.v}. Existing published versions are never overwritten. The new version must pass validation and review before it can be published.</Alert>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title={`Current version · v${base.v}`}><DL cols={1} rows={[['Status', <EBadge s={base.status} />], ['Published', base.published ? fmtD(base.published) : '—'], ['Questions', `${totals(base.cfg).questions} · ${totals(base.cfg).marks} marks`], ['Evaluation', evalMethod(base.cfg.evaluation.method).label], ['Availability', base.cfg.availability.mode === 'immediate' ? 'Immediate' : fmtDT(base.cfg.availability.start)]]} /></Panel>
        <Panel title={`New draft · v${nv}`}><DL cols={1} rows={[['Status', <EBadge s="Draft" />], ['Author', pname(meId)], ['Starts from', `A copy of v${base.v}`], ['Next steps', 'Edit → validate → submit for review → approve → publish']]} /></Panel>
      </div>
      <Panel title="Change summary" className="mt-4"><Field label="What will change in this version?" htmlFor="nv-s" required error={tried && summary.trim().length < 10 ? 'Describe the change in at least 10 characters.' : undefined}><Textarea id="nv-s" rows={3} invalid={tried && summary.trim().length < 10} value={summary} onChange={(x) => setSummary(x.target.value)} placeholder="e.g. Update three questions to their latest approved versions and raise the pass mark to 72%." /></Field>
        <p className="mb-2 mt-4 text-[13px] font-medium">Areas you plan to change</p><div className="flex flex-wrap gap-4">{[['questions', 'Questions'], ['evaluation', 'Evaluation'], ['availability', 'Availability'], ['structure', 'Structure'], ['basic', 'Basic information']].map(([k, l]) => <Checkbox key={k} checked={areas.includes(k)} onChange={(on) => setAreas((x) => (on ? [...x, k] : x.filter((y) => y !== k)))} label={l} />)}</div></Panel>
      <Panel title={`Questions available for update (${newer.length})`} className="mt-4">
        {newer.length ? <ul className="divide-y divide-line">{newer.map(({ i, lv }) => <li key={i.qid} className="flex flex-wrap items-center gap-3 py-2.5"><Checkbox checked={upd.includes(i.qid)} onChange={(on) => setUpd((x) => (on ? [...x, i.qid] : x.filter((y) => y !== i.qid)))} label={<span><span className="font-mono text-[13px]">{i.qid}</span> v{i.v} → <b>v{lv!.v}</b></span>} /><span className="text-[12px] text-ink-3">{lv!.summary}</span></li>)}</ul> : <p className="text-[13px] text-ink-3">All pinned questions are on their latest approved version.</p>}
        <p className="mt-2 text-[12px] text-ink-3">Only the questions you tick are updated in v{nv}. v{base.v} keeps its original snapshot.</p>
      </Panel>
      <Panel title="Evaluation and availability changes" className="mt-4"><p className="text-[13px] text-ink-2">Evaluation: {evalMethod(base.cfg.evaluation.method).label}, pass {base.cfg.evaluation.passPct}%. Availability: {base.cfg.availability.mode}. {areas.includes('evaluation') || areas.includes('availability') ? 'You’ll go straight to those steps after creating the draft.' : 'No changes planned yet — you can still change them in the wizard.'}</p></Panel>
      <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => go({ page: 'em', view: 'exam', id: e.id })}>Cancel</Button><Button leftIcon="layers" onClick={create}>Create draft v{nv}</Button></div>
    </div>
  );
}
