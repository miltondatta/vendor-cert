/* Phase 5A §9 — the Platform Admin queue over Academy-submitted change reports. A report is never
   treated as proof: deciding on it never itself modifies or retires the official template; starting
   a draft from it goes through the ordinary, governed draft-creation path. Real backend only. */
import { useState } from 'react';
import { Alert, Badge, Button, EmptyState, Field, Modal, Pagination, Select, Textarea, cx, focusRing, type Tone } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { apiDownload, apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { useApi } from '@/services/auth/useApi';
import { TplTabs, useTplNav, when } from './kit';

type Status = 'submitted' | 'clarification_requested' | 'accepted' | 'rejected' | 'draft_created' | 'closed';
const CATEGORY_LABEL: Record<string, string> = {
  requirement_changed: 'Requirement changed', exam_structure_changed: 'Exam structure changed',
  retirement_suspected: 'Retirement suspected', inconsistency: 'Inconsistency', incorrect_value: 'Incorrect value',
};
const STATUS_TONE: Record<Status, Tone> = { submitted: 'warning', clarification_requested: 'info', accepted: 'brand', rejected: 'error', draft_created: 'success', closed: 'neutral' };
const STATUS_LABEL: Record<Status, string> = { submitted: 'Submitted', clarification_requested: 'Clarification requested', accepted: 'Accepted', rejected: 'Rejected', draft_created: 'Draft started', closed: 'Closed' };
type Row = {
  id: string; templateId: string; templateTitle: string | null; templateVersionId: string;
  academyId: string; academyName: string | null; category: string; description: string;
  referenceNote: string | null; documentName: string | null; status: Status;
  reviewerUserId: string | null; reviewNote: string | null; resultingVersionId: string | null;
  createdAt: string; updatedAt: string;
};
type Paginated = { data: Row[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
const message = (e: unknown) => (e instanceof Error ? e.message : 'The request failed.');
const PAGE = 20;

type DecideAction = 'request-clarification' | 'accept' | 'reject' | 'close' | 'create-draft';
const DECIDE_SPEC: Record<DecideAction, { title: string; body: string; needsNote?: boolean }> = {
  'request-clarification': { title: 'Ask for more detail', body: 'The Academy will see this note and can add to their report.', needsNote: true },
  accept: { title: 'Accept for investigation', body: 'This does not itself change the official template.' },
  reject: { title: 'Reject this report', body: 'The Academy will see the reason.', needsNote: true },
  close: { title: 'Close this report', body: 'Use this once the matter is settled.' },
  'create-draft': { title: 'Start a new draft version', body: 'This starts an ordinary new draft of the template — the same action as from the template page. The published version is not touched. You still verify and publish it through the usual review.' },
};

function DecideDialog({ report, action, onClose, onDone }: {
  report: Row; action: DecideAction; onClose: () => void; onDone: () => void;
}) {
  const { token } = useAuthToken();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spec = DECIDE_SPEC[action];
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await apiPost(`/platform-admin/certification-templates/change-reports/${report.id}/${action}`, token, action === 'create-draft' ? undefined : { note: note.trim() || undefined });
      onDone();
    } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} icon="flag" title={spec.title} description={spec.body}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>{spec.title}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not saved">{error}</Alert></div>}
      {spec.needsNote && <Field label="Note" htmlFor="cr-note" required><Textarea id="cr-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
    </Modal>
  );
}

function useAuthToken() {
  const { user } = useRealAuth();
  return { token: user?.access_token ?? '' };
}

function ReportDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { token } = useAuthToken();
  const { toast } = useAdmin();
  const detail = useApi<Row>(`/platform-admin/certification-templates/change-reports/${id}`);
  const [acting, setActing] = useState<DecideAction | null>(null);
  const r = detail.data;
  const download = async () => {
    if (!r?.documentName) return;
    try {
      const blob = await apiDownload(`/platform-admin/certification-templates/change-reports/${r.id}/document`, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = r.documentName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { toast({ tone: 'error', title: 'Not downloaded', body: message(e) }); }
  };
  const open = r ? ['submitted', 'clarification_requested'].includes(r.status) : false;
  return (
    <Modal open onClose={onClose} size="lg" icon="flag" title="Change report"
      footer={r && (
        <>
          <Button variant="outline" onClick={onClose}>Close</Button>
          {open && <Button variant="outline" onClick={() => setActing('request-clarification')}>Ask for detail</Button>}
          {open && <Button variant="outline" onClick={() => setActing('reject')}>Reject</Button>}
          {open && <Button onClick={() => setActing('accept')}>Accept</Button>}
          {(open || r.status === 'accepted') && <Button leftIcon="plus" onClick={() => setActing('create-draft')}>Start a draft</Button>}
          {r.status !== 'closed' && r.status !== 'draft_created' && <Button variant="outline" onClick={() => setActing('close')}>Close</Button>}
        </>
      )}>
      {detail.error ? <LoadError what="this report" onRetry={() => void detail.reload()} /> : !r ? <TableSkeleton cols={2} /> : (
        <div className="flex flex-col gap-3 text-[13px]">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge><span className="text-ink-3">{CATEGORY_LABEL[r.category] ?? r.category}</span></div>
          <p><span className="font-medium text-ink">Template: </span>{r.templateTitle ?? r.templateId}</p>
          <p><span className="font-medium text-ink">Reported by: </span>{r.academyName ?? r.academyId}</p>
          <p><span className="font-medium text-ink">Description</span></p>
          <p className="whitespace-pre-wrap text-ink-2">{r.description}</p>
          {r.referenceNote && <><p className="font-medium text-ink">Reference</p><p className="whitespace-pre-wrap text-ink-2">{r.referenceNote}</p></>}
          {r.documentName && <Button size="sm" variant="outline" leftIcon="download" onClick={() => void download()}>{r.documentName}</Button>}
          {r.reviewNote && <><p className="font-medium text-ink">Review note</p><p className="whitespace-pre-wrap text-ink-2">{r.reviewNote}</p></>}
          <p className="text-ink-3">Submitted {when(r.createdAt)}</p>
        </div>
      )}
      {acting && r && (
        <DecideDialog report={r} action={acting} onClose={() => setActing(null)} onDone={() => { setActing(null); void detail.reload(); onChanged(); }} />
      )}
    </Modal>
  );
}

export function ChangeReportsQueuePage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const params = new URLSearchParams({ page: String(page), limit: String(PAGE) });
  if (status) params.set('status', status);
  const list = useApi<Paginated>(`/platform-admin/certification-templates/change-reports?${params}`);
  return (
    <>
      <AdminHeader title="Change Reports" description="What Academies have reported about official templates. Accepting or rejecting a report never itself changes or retires the template — only review and verification do that." />
      <TplTabs value="tpl-reports" />
      <Panel className="mt-5" pad={false} title="Reports">
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-3">
          <div className="w-56">
            <Select id="cr-status" placeholder="Every status" value={status} onChange={(v) => { setStatus(v); setPage(1); }}
              options={(Object.keys(STATUS_LABEL) as Status[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
          </div>
        </div>
        {list.error ? <LoadError what="the queue" onRetry={() => void list.reload()} /> : !list.data ? <TableSkeleton cols={4} /> : list.data.data.length === 0 ? (
          <EmptyState icon="flag" title="Nothing matches these filters" />
        ) : (
          <ul className="divide-y divide-line">{list.data.data.map((r) => (
            <li key={r.id}>
              <button onClick={() => setOpening(r.id)} className={cx('flex w-full flex-wrap items-center gap-3 px-5 py-3 text-start cursor-pointer hover:bg-surface-2', focusRing)}>
                <span className="min-w-0 flex-1"><span className="font-semibold text-ink">{r.templateTitle ?? r.templateId}</span><span className="ms-2 text-[12px] text-ink-3">{r.academyName ?? r.academyId} · {CATEGORY_LABEL[r.category] ?? r.category}</span></span>
                <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                <span className="text-[12px] text-ink-3">{when(r.createdAt)}</span>
              </button>
            </li>
          ))}</ul>
        )}
        {!!list.data && list.data.pagination.total > PAGE && <Pagination page={page} pageCount={list.data.pagination.totalPages} total={list.data.pagination.total} pageSize={PAGE} onPage={setPage} />}
      </Panel>
      {opening && <ReportDetail id={opening} onClose={() => setOpening(null)} onChanged={() => void list.reload()} />}
    </>
  );
}
