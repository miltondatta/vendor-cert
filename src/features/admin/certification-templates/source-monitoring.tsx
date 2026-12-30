/* Phase 5B §11 — the Platform Admin source-monitoring dashboard: approved sources and their
   check status, and the review-task queue a possible source change creates. A possible change is
   never treated as proof and never itself touches the official template — only a reviewer's own
   "start a draft" does that, through the ordinary, governed draft-creation path. Real backend only. */
import { useState } from 'react';
import { Alert, Badge, Button, EmptyState, Field, KpiCard, Modal, Pagination, Select, TextInput, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { TplTabs, when } from './kit';

type CollectionMode = 'manual_only' | 'api' | 'approved_fetch';
const COLLECTION_LABEL: Record<CollectionMode, string> = { manual_only: 'Manual only', api: 'API', approved_fetch: 'Approved fetch' };

type CheckResult = 'unchanged' | 'possible_change' | 'unavailable' | 'access_denied' | 'invalid_response' | 'policy_expired' | 'monitoring_disabled';
const RESULT_TONE: Record<CheckResult, Tone> = {
  unchanged: 'success', possible_change: 'warning', unavailable: 'error', access_denied: 'error',
  invalid_response: 'error', policy_expired: 'neutral', monitoring_disabled: 'neutral',
};
const RESULT_LABEL: Record<CheckResult, string> = {
  unchanged: 'Unchanged', possible_change: 'Possible change', unavailable: 'Unavailable', access_denied: 'Access denied',
  invalid_response: 'Invalid response', policy_expired: 'Policy expired', monitoring_disabled: 'Monitoring disabled',
};

type TaskStatus = 'open' | 'relevant' | 'irrelevant' | 'investigating' | 'draft_started' | 'closed';
const TASK_TONE: Record<TaskStatus, Tone> = { open: 'warning', investigating: 'info', relevant: 'brand', irrelevant: 'neutral', draft_started: 'success', closed: 'neutral' };
const TASK_LABEL: Record<TaskStatus, string> = { open: 'Open', investigating: 'Investigating', relevant: 'Relevant', irrelevant: 'Irrelevant', draft_started: 'Draft started', closed: 'Closed' };

type Summary = {
  approvedSources: number; disabledSources: number; expiredPolicies: number;
  possibleChanges: number; unavailable: number; openReviewTasks: number; resolvedReviewTasks: number;
};
type SourceRow = {
  authorityId: string; authorityName: string | null; monitoringAllowed: boolean; collectionMode: CollectionMode;
  monitoringFrequencyHours: number | null; policyExpiresOn: string | null;
  lastCheckedAt: string | null; lastCheckResult: CheckResult | null; nextCheckDue: string | null;
};
type TaskRow = {
  id: string; templateId: string; templateTitle: string | null; authorityId: string | null; authorityName: string | null;
  checkedAt: string | null; checkResult: CheckResult | null; status: TaskStatus; reviewerUserId: string | null;
  reviewNote: string | null; linkedChangeReportId: string | null; resultingVersionId: string | null; createdAt: string;
};
type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
const message = (e: unknown) => (e instanceof Error ? e.message : 'The request failed.');
const PAGE = 20;

function useAuthToken() {
  const { user } = useRealAuth();
  return { token: user?.access_token ?? '' };
}

function SourcesPanel({ sources, onChecked }: { sources: ReturnType<typeof useApi<SourceRow[]>>; onChecked: () => void }) {
  const { token } = useAuthToken();
  const { toast } = useAdmin();
  const [checking, setChecking] = useState<string | null>(null);
  const checkNow = async (authorityId: string) => {
    setChecking(authorityId);
    try {
      const result = await apiPost<{ result: CheckResult } | null>(`/platform-admin/source-monitoring/authorities/${authorityId}/check-now`, token);
      toast({ tone: 'success', title: result ? `Check recorded: ${RESULT_LABEL[result.result]}` : 'Check recorded (duplicate of today\'s scheduled check, skipped)' });
      onChecked();
    } catch (e) {
      toast({ tone: 'error', title: 'Check not run', body: message(e) });
    } finally {
      setChecking(null);
    }
  };
  return (
    <Panel pad={false} title="Approved sources" className="mt-5">
      {sources.error ? <LoadError what="sources" onRetry={() => void sources.reload()} /> : !sources.data ? <TableSkeleton cols={5} /> : sources.data.length === 0 ? (
        <EmptyState icon="globe" title="No source policy has been authored yet" body="Every authority is manual-only by default. Set a policy's monitoring fields from its Certification Authorities page to enable a check." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Authority', 'Mode', 'Monitoring', 'Last check', 'Next due', ''].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{sources.data.map((s) => {
              const expired = !!s.policyExpiresOn && new Date(s.policyExpiresOn) < new Date();
              return (
                <tr key={s.authorityId} className="hover:bg-surface-2">
                  <td className="px-4 py-3 font-semibold text-ink">{s.authorityName ?? s.authorityId}</td>
                  <td className="px-4 py-3">{COLLECTION_LABEL[s.collectionMode]}</td>
                  <td className="px-4 py-3">
                    {expired ? <Badge tone="error">Authorization expired</Badge> : s.monitoringAllowed ? <Badge tone="success">Enabled</Badge> : <Badge tone="neutral">Disabled</Badge>}
                    {s.monitoringFrequencyHours && <span className="ms-2 text-[12px] text-ink-3">every {s.monitoringFrequencyHours}h</span>}
                  </td>
                  <td className="px-4 py-3">{s.lastCheckedAt ? <>{when(s.lastCheckedAt)} <Badge tone={RESULT_TONE[s.lastCheckResult!]}>{RESULT_LABEL[s.lastCheckResult!]}</Badge></> : '—'}</td>
                  <td className="px-4 py-3 text-ink-3">{s.nextCheckDue ? when(s.nextCheckDue) : '—'}</td>
                  <td className="px-4 py-3 text-end">
                    <Button size="sm" variant="outline" loading={checking === s.authorityId} disabled={!s.monitoringAllowed || expired} onClick={() => void checkNow(s.authorityId)}>Check now</Button>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function LinkReportDialog({ task, onClose, onDone }: { task: TaskRow; onClose: () => void; onDone: () => void }) {
  const { token } = useAuthToken();
  const [changeReportId, setChangeReportId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!changeReportId.trim()) { setError('Enter the change report\'s id.'); return; }
    setBusy(true); setError(null);
    try {
      await apiPost(`/platform-admin/source-monitoring/review-tasks/${task.id}/link-change-report`, token, { changeReportId: changeReportId.trim() });
      onDone();
    } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} icon="link" title="Link to an existing change report"
      description="Associates this task with an Academy report it corroborates. Never changes that report, and never shows this task's source evidence to any Academy."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Link</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not linked">{error}</Alert></div>}
      <Field label="Change report id" htmlFor="srt-cr" required><TextInput id="srt-cr" value={changeReportId} onChange={(e) => setChangeReportId(e.target.value)} /></Field>
    </Modal>
  );
}

type DecideAction = 'mark-relevant' | 'mark-irrelevant' | 'mark-investigating' | 'close' | 'create-draft';
const DECIDE_SPEC: Record<DecideAction, { title: string; body: string }> = {
  'mark-relevant': { title: 'Mark relevant', body: 'This possible source change is worth acting on.' },
  'mark-irrelevant': { title: 'Mark irrelevant', body: 'This possible change does not concern the certification itself.' },
  'mark-investigating': { title: 'Start investigating', body: 'More looking is needed before deciding.' },
  close: { title: 'Close this task', body: 'Use this once the matter is settled.' },
  'create-draft': { title: 'Start a new draft version', body: 'This starts an ordinary new draft of the template — the same action as from the template page. The published version is not touched. You still verify and publish it through the usual review.' },
};

function DecideDialog({ task, action, onClose, onDone }: { task: TaskRow; action: DecideAction; onClose: () => void; onDone: () => void }) {
  const { token } = useAuthToken();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spec = DECIDE_SPEC[action];
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await apiPost(`/platform-admin/source-monitoring/review-tasks/${task.id}/${action}`, token, action === 'create-draft' ? undefined : { note: note.trim() || undefined });
      onDone();
    } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} icon="globe" title={spec.title} description={spec.body}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>{spec.title}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not saved">{error}</Alert></div>}
      {action !== 'create-draft' && <Field label="Note" htmlFor="srt-note" optional><Textarea id="srt-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
    </Modal>
  );
}

function TaskDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const detail = useApi<TaskRow>(`/platform-admin/source-monitoring/review-tasks/${id}`);
  const [acting, setActing] = useState<DecideAction | null>(null);
  const [linking, setLinking] = useState(false);
  const t = detail.data;
  const open = t ? ['open', 'investigating', 'relevant'].includes(t.status) : false;
  return (
    <Modal open onClose={onClose} size="lg" icon="globe" title="Source review task"
      footer={t && (
        <>
          <Button variant="outline" onClick={onClose}>Close</Button>
          {open && t.status !== 'investigating' && <Button variant="outline" onClick={() => setActing('mark-investigating')}>Investigate</Button>}
          {open && <Button variant="outline" onClick={() => setActing('mark-irrelevant')}>Irrelevant</Button>}
          {open && <Button onClick={() => setActing('mark-relevant')}>Relevant</Button>}
          {open && <Button variant="outline" onClick={() => setLinking(true)}>Link report</Button>}
          {open && <Button leftIcon="plus" onClick={() => setActing('create-draft')}>Start a draft</Button>}
          {t.status !== 'closed' && t.status !== 'draft_started' && <Button variant="outline" onClick={() => setActing('close')}>Close task</Button>}
        </>
      )}>
      {detail.error ? <LoadError what="this task" onRetry={() => void detail.reload()} /> : !t ? <TableSkeleton cols={2} /> : (
        <div className="flex flex-col gap-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TASK_TONE[t.status]}>{TASK_LABEL[t.status]}</Badge>
            {t.checkResult && <Badge tone={RESULT_TONE[t.checkResult]}>{RESULT_LABEL[t.checkResult]}</Badge>}
          </div>
          <p><span className="font-medium text-ink">Template: </span>{t.templateTitle ?? t.templateId}</p>
          <p><span className="font-medium text-ink">Authority: </span>{t.authorityName ?? t.authorityId ?? '—'}</p>
          {t.checkedAt && <p className="text-ink-3">Source checked {when(t.checkedAt)}</p>}
          {t.linkedChangeReportId && <p><span className="font-medium text-ink">Linked change report: </span>{t.linkedChangeReportId}</p>}
          {t.reviewNote && <><p className="font-medium text-ink">Review note</p><p className="whitespace-pre-wrap text-ink-2">{t.reviewNote}</p></>}
          {t.resultingVersionId && <p className="text-ink-3">A draft version was started from this task.</p>}
          <p className="text-ink-3">Created {when(t.createdAt)}</p>
        </div>
      )}
      {acting && t && <DecideDialog task={t} action={acting} onClose={() => setActing(null)} onDone={() => { setActing(null); void detail.reload(); onChanged(); }} />}
      {linking && t && <LinkReportDialog task={t} onClose={() => setLinking(false)} onDone={() => { setLinking(false); void detail.reload(); onChanged(); }} />}
    </Modal>
  );
}

export function SourceMonitoringPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const summary = useApi<Summary>('/platform-admin/source-monitoring/summary');
  const sources = useApi<SourceRow[]>('/platform-admin/source-monitoring/sources');
  const taskParams = new URLSearchParams({ page: String(page), limit: String(PAGE) });
  if (status) taskParams.set('status', status);
  const tasks = useApi<Paginated<TaskRow>>(`/platform-admin/source-monitoring/review-tasks?${taskParams}`);
  const s = summary.data;
  const reloadAll = () => { void summary.reload(); void sources.reload(); void tasks.reload(); };

  return (
    <>
      <AdminHeader title="Source Monitoring" description="Approved official sources and what their checks have found. A possible change is never treated as proof, and nothing here ever modifies, suspends, retires or publishes a template on its own — only a reviewer's own decision does that." />
      <TplTabs value="tpl-sources" />

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <KpiCard label="Approved sources" value={String(s?.approvedSources ?? '—')} icon="globe" />
        <KpiCard label="Disabled" value={String(s?.disabledSources ?? '—')} icon="lock" />
        <KpiCard label="Expired policies" value={String(s?.expiredPolicies ?? '—')} icon="alert" invert />
        <KpiCard label="Possible changes" value={String(s?.possibleChanges ?? '—')} icon="flag" invert />
        <KpiCard label="Unavailable" value={String(s?.unavailable ?? '—')} icon="alert" invert />
        <KpiCard label="Open review tasks" value={String(s?.openReviewTasks ?? '—')} icon="clock" invert />
        <KpiCard label="Resolved" value={String(s?.resolvedReviewTasks ?? '—')} icon="badge-check" />
      </div>

      <SourcesPanel sources={sources} onChecked={reloadAll} />

      <Panel className="mt-5" pad={false} title="Review tasks">
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-3">
          <div className="w-56">
            <Select id="srt-status" placeholder="Every status" value={status} onChange={(v) => { setStatus(v); setPage(1); }}
              options={(Object.keys(TASK_LABEL) as TaskStatus[]).map((v) => ({ value: v, label: TASK_LABEL[v] }))} />
          </div>
        </div>
        {tasks.error ? <LoadError what="review tasks" onRetry={() => void tasks.reload()} /> : !tasks.data ? <TableSkeleton cols={4} /> : tasks.data.data.length === 0 ? (
          <EmptyState icon="globe" title="Nothing matches these filters" />
        ) : (
          <ul className="divide-y divide-line">{tasks.data.data.map((t) => (
            <li key={t.id}>
              <button onClick={() => setOpening(t.id)} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
                <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{t.templateTitle ?? t.templateId}</span><span className="ms-2 text-[12px] text-ink-3">{t.authorityName ?? t.authorityId ?? '—'}</span></span>
                {t.checkResult && <Badge tone={RESULT_TONE[t.checkResult]}>{RESULT_LABEL[t.checkResult]}</Badge>}
                <Badge tone={TASK_TONE[t.status]}>{TASK_LABEL[t.status]}</Badge>
                <span className="text-[12px] text-ink-3">{when(t.createdAt)}</span>
              </button>
            </li>
          ))}</ul>
        )}
        {!!tasks.data && tasks.data.pagination.total > PAGE && <Pagination page={page} pageCount={tasks.data.pagination.totalPages} total={tasks.data.pagination.total} pageSize={PAGE} onPage={setPage} />}
      </Panel>
      {opening && <TaskDetail id={opening} onClose={() => setOpening(null)} onChanged={reloadAll} />}
    </>
  );
}
