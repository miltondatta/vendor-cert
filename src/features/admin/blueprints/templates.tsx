/* Certification Management — Examination Templates, real backend only.
   "Examination Template" = the AI Blueprint Discovery request/draft-version
   family for a platform-owned certification (academyId: null) — the real
   schema's reusable, versioned exam-structure research, via
   GET/POST /platform-admin/ai/blueprint-discovery. There is no separate
   "Examination" row here: a real Examination requires a real Academy owner
   (none exist yet), so this page only ever shows the research/template
   side, never a live offered exam. */
import { useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Select, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, DL, IdText, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { accessFor } from '@/services/auth/access';
import { ApiError, apiGet, apiPost, apiPostForm } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { BLUEPRINT_LABEL, BpTabs, BlueprintStatusBadge, type BlueprintApiStatus, useBpNav } from './kit';
import { BlueprintResultView, resultOf, weightingLabel, type StoredResult } from './result';
import { APPROVAL_CHECKS, SOURCE_TYPE_LABEL, STATE_HELP, can, canUpload, errorText, researchAction, versionActions, type SourceType, type Viewer } from './workflow';

type DiscoverySource = { id: string; fileName: string; mimeType: string; sizeBytes: number; sourceType: SourceType; extractionStatus: string; createdAt: string };
type DiscoveryVersion = StoredResult & {
  id: string; versionNumber: number; status: BlueprintApiStatus; reviewNote: string | null; preparedByUserIds?: string[];
  reviewedAt: string | null; createdAt: string; updatedAt: string;
};
type DiscoveryRequest = {
  id: string; certificationId: string; status: BlueprintApiStatus; currentVersionId: string | null;
  createdAt: string; updatedAt: string; sources?: DiscoverySource[]; versions?: DiscoveryVersion[]; versionCount?: number;
  certification?: { id: string; name: string; authority: { id: string; name: string; shortName: string | null } | null } | null;
  sourcePolicy?: { processing: 'manual' | 'automated'; reason: string };
};

const useViewer = (): Viewer => {
  const { me, contexts } = useRealAuth();
  return { userId: me?.id, permissions: contexts?.platformPermissions ?? [] };
};

function fmtBytes(n: number) { return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`; }

export function TemplatesPage() {
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp } = useBpNav();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [requests, setRequests] = useState<DiscoveryRequest[]>([]);
  const viewer = useViewer();
  const [status, setStatus] = useState<'' | BlueprintApiStatus>('');

  const load = () => {
    setState('loading');
    apiGet<DiscoveryRequest[]>('/platform-admin/ai/blueprint-discovery', token)
      .then((reqs) => { setRequests(reqs); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = (s: BlueprintApiStatus) => requests.filter((r) => r.status === s).length;
  const rows = status ? requests.filter((r) => r.status === status) : requests;

  return (
    <>
      <AdminHeader title="AI Research Requests" description="Requests to research an exam, and their raw results. These are not exam blueprints: an approved result is still not published, and Academies never see it." actions={can(viewer, 'create') && <Button variant="outline" leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new')}>Research a certification</Button>} />
      <BpTabs value="bp-templates" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="Total" value={requests.length} icon="layers" tone="brand" onClick={() => setStatus('')} />
        <KpiTile label="Draft" value={n('draft')} icon="edit" tone="neutral" onClick={() => setStatus('draft')} />
        <KpiTile label="Research result" value={n('generated')} icon="sparkle" tone="brand" onClick={() => setStatus('generated')} />
        <KpiTile label="Under review" value={n('under_review')} icon="eye" tone="warning" onClick={() => setStatus('under_review')} />
        <KpiTile label="Approved" value={n('approved')} icon="badge-check" tone="success" onClick={() => setStatus('approved')} />
        <KpiTile label="Archived" value={n('archived')} icon="folder" tone="neutral" onClick={() => setStatus('archived')} />
      </div>
      <Panel className="mt-5" pad={false} title="Requests" actions={<span className="text-[12px] text-ink-3">{rows.length} of {requests.length}</span>}>
        {state === 'loading' ? <TableSkeleton cols={5} /> : state === 'error' ? <LoadError what="research requests" onRetry={load} /> : rows.length === 0 ? (
          <EmptyState icon="layers" title={requests.length ? 'No requests match' : 'No research requests yet'} body={requests.length ? 'Change the filter.' : 'Research a certification to start one.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Certification', 'Authority', 'Status', 'Versions', 'Sources', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2 cursor-pointer" onClick={() => goBp('bp-templates', 'request', { id: r.id })}>
                  <td className="px-4 py-3"><button onClick={(e) => { e.stopPropagation(); goBp('bp-templates', 'request', { id: r.id }); }} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{r.certification?.name ?? r.certificationId}</button></td>
                  <td className="px-4 py-3">{r.certification?.authority?.shortName ?? r.certification?.authority?.name ?? '—'}</td>
                  <td className="px-4 py-3"><BlueprintStatusBadge s={r.status} /></td>
                  <td className="px-4 py-3 tabular">{r.versionCount ?? '—'}</td>
                  <td className="px-4 py-3 tabular">{r.sources?.length ?? 0}</td>
                  <td className="px-4 py-3 text-ink-3">{r.updatedAt?.slice(0, 10) ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

type ReviewKind = 'approve' | 'reject' | 'archive';
const REVIEW_COPY: Record<ReviewKind, { title: string; confirm: string; note: string; done: string }> = {
  approve: { title: 'Verify and approve', confirm: 'Approve', note: 'Note', done: 'Version approved' },
  reject: { title: 'Reject', confirm: 'Reject', note: 'Reason', done: 'Version rejected' },
  archive: { title: 'Archive', confirm: 'Archive', note: 'Reason', done: 'Version archived' },
};

function ReviewDialog({ kind, versionNumber, onClose, onConfirm }: { kind: ReviewKind; versionNumber: number; onClose: () => void; onConfirm: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState<boolean[]>(APPROVAL_CHECKS.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const copy = REVIEW_COPY[kind];
  const needsNote = kind === 'archive';
  const ready = (kind !== 'approve' || checked.every(Boolean)) && (!needsNote || note.trim() !== '');
  const confirm = () => {
    setBusy(true); setError('');
    onConfirm(note.trim()).catch((e) => { setError(errorText(e)); setBusy(false); });
  };
  return (
    <Modal open onClose={onClose} size="md" icon="badge-check" title={`${copy.title} — version ${versionNumber}`}
      description={kind === 'approve' ? 'Approval records that this version was verified. It does not publish it.' : kind === 'archive' ? 'The version stays in the history but is no longer in use. An archived version can’t be changed again.' : undefined}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={confirm} loading={busy} disabled={!ready}>{copy.confirm}</Button></>}>
      <div className="flex flex-col gap-4">
        {error && <Alert tone="error" title="Not changed">{error}</Alert>}
        {kind === 'approve' && (
          <fieldset className="flex flex-col gap-2.5"><legend className="mb-2 text-[13px] font-medium text-ink">Confirm each point before approving</legend>
            {APPROVAL_CHECKS.map((label, i) => <Checkbox key={label} label={label} checked={checked[i]} onChange={(v) => setChecked((prev) => prev.map((c, k) => (k === i ? v : c)))} />)}
          </fieldset>
        )}
        <Field label={copy.note} required={needsNote} optional={!needsNote} hint="Recorded in the audit log.">
          <Textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function UploadSource({ onUpload, busy }: { onUpload: (file: File, sourceType: SourceType) => void; busy: boolean }) {
  const [sourceType, setSourceType] = useState<SourceType | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-3 border-b border-line px-5 py-4">
      <Field label="Type of document" htmlFor="src-type" required hint="Choose “Official” only for a document issued by the certification authority itself.">
        <Select id="src-type" value={sourceType} onChange={(v) => setSourceType(v as SourceType)} placeholder="Choose a type…"
          options={(Object.keys(SOURCE_TYPE_LABEL) as SourceType[]).map((value) => ({ value, label: SOURCE_TYPE_LABEL[value] }))} />
      </Field>
      <div>
        <Button size="sm" variant="outline" disabled={!sourceType} loading={busy} onClick={() => input.current?.click()}>Choose a file and upload</Button>
        <input ref={input} type="file" accept=".pdf,.docx,.txt" className="hidden" aria-label="Source document"
          onChange={(e) => { const f = e.target.files?.[0]; if (f && sourceType) { onUpload(f, sourceType); setSourceType(null); } e.target.value = ''; }} />
      </div>
    </div>
  );
}

export function TemplateDetailPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rid } = useBpNav();
  const viewer = useViewer();
  const { contexts } = useRealAuth();
  const canOpen = (section: string) => !!contexts && accessFor(contexts).canSeeAdminSection(section);
  const [req, setReq] = useState<DiscoveryRequest | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [reviewDlg, setReviewDlg] = useState<{ kind: ReviewKind; version: DiscoveryVersion } | null>(null);
  const [busy, setBusy] = useState<'upload' | 'research' | 'submit' | null>(null);

  const load = () => {
    if (!rid) return;
    setState('loading');
    apiGet<DiscoveryRequest>(`/platform-admin/ai/blueprint-discovery/${rid}`, token)
      .then((r) => { setReq(r); setSelectedVersionId((prev) => prev ?? r.currentVersionId ?? r.versions?.[0]?.id ?? null); setState('ready'); })
      .catch((e) => setState(e instanceof ApiError && e.status === 404 ? 'missing' : 'error'));
  };
  useEffect(() => { if (token) load(); }, [token, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = { label: 'Examination templates', onClick: () => goBp('bp-templates') };
  if (state === 'loading') return <><AdminHeader title="Loading…" back={back} /><TableSkeleton cols={4} /></>;
  if (state === 'error') return <><AdminHeader title="Examination template" back={back} /><LoadError what="examination template" onRetry={load} /></>;
  if (state === 'missing' || !req) return <><AdminHeader title="Template not found" back={back} /><EmptyState icon="layers" title="This research request does not exist" /></>;

  const versions = [...(req.versions ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
  const selected = versions.find((v) => v.id === selectedVersionId) ?? versions[0];
  const sources = req.sources ?? [];

  const { certification: cert } = req;
  const authority = cert?.authority;
  const research = researchAction(req, viewer);
  const base = `/platform-admin/ai/blueprint-discovery/${req.id}`;

  const act = (what: NonNullable<typeof busy>, call: Promise<unknown>, done: string, failed: string) => {
    setBusy(what);
    call
      .then(() => { toast({ tone: 'success', title: done }); load(); })
      .catch((e) => toast({ tone: 'error', title: failed, body: errorText(e) }))
      .finally(() => setBusy(null));
  };
  const onUpload = (file: File, sourceType: SourceType) => {
    const form = new FormData();
    form.append('sourceType', sourceType);
    form.append('file', file);
    act('upload', apiPostForm(`${base}/sources`, token, form), 'Source uploaded', 'Upload failed');
  };
  const submitForReview = (versionId: string) => act('submit', apiPost(`${base}/versions/${versionId}/submit-for-review`, token), 'Submitted for review', 'Not submitted');
  const doReview = async (note: string) => {
    if (!reviewDlg) return;
    const { kind, version } = reviewDlg;
    await apiPost(`${base}/versions/${version.id}/${kind === 'archive' ? 'archive' : 'review'}`, token, { ...(kind === 'archive' ? {} : { decision: kind }), note: note || undefined });
    toast({ tone: 'success', title: REVIEW_COPY[kind].done });
    setReviewDlg(null);
    load();
  };

  return (
    <>
      <AdminHeader title={cert?.name ?? req.certificationId} back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }}
        meta={<><BlueprintStatusBadge s={req.status} /><IdText>{req.id}</IdText></>}
        description={authority ? `${authority.name} · researched exam structure` : 'No certification authority recorded'}
        actions={<>
          {req.status === 'processing' && <Button variant="outline" onClick={load}>Refresh</Button>}
          {research && <Button leftIcon="sparkle" disabled={!!research.blocked} loading={busy === 'research'} onClick={() => act('research', apiPost(`${base}/${research.path}`, token), 'Research started', 'Could not start')}>{research.label}</Button>}
        </>} />
      <div className="mb-4 flex flex-col gap-3">
        <Alert tone={req.status === 'failed' ? 'error' : 'info'} title={`Status: ${BLUEPRINT_LABEL[req.status]}`}>{STATE_HELP[req.status]}</Alert>
        {research?.blocked && <Alert tone="warning" title={`“${research.label}” is not available`}>{research.blocked}</Alert>}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Panel title="Versions" pad={false}>
            {!versions.length ? <EmptyState icon="layers" title="No versions yet" body="The structure appears here once it has been researched or entered." /> : (
              <ul className="divide-y divide-line">{versions.map((v) => { const may = versionActions(req, v, viewer); return (
                <li key={v.id} className={cx('flex flex-wrap items-center gap-3 px-5 py-3', v.id === selected?.id && 'bg-surface-2')}>
                  <button onClick={() => setSelectedVersionId(v.id)} className={cx('min-w-0 flex-1 text-start cursor-pointer', focusRing)}>
                    <span className="text-[14px] font-semibold text-ink">Version {v.versionNumber}</span>
                    <span className="ml-2 text-[12px] text-ink-3">{weightingLabel(resultOf(v))}</span>
                  </button>
                  <BlueprintStatusBadge s={v.status} />
                  {may.submit && <Button size="sm" variant="outline" disabled={busy !== null || resultOf(v).state !== 'valid'} onClick={() => submitForReview(v.id)}>Submit for review</Button>}
                  {may.review && <><Button size="sm" variant="outline" onClick={() => setReviewDlg({ kind: 'reject', version: v })}>Reject</Button><Button size="sm" onClick={() => setReviewDlg({ kind: 'approve', version: v })}>Approve</Button></>}
                  {may.archive && <Button size="sm" variant="outline" onClick={() => setReviewDlg({ kind: 'archive', version: v })}>Archive</Button>}
                  {may.note && <p className="basis-full text-[12px] text-ink-3">{may.note}</p>}
                  {v.reviewNote && <p className="basis-full text-[12px] text-ink-2">Review note: {v.reviewNote}</p>}
                </li>
              ); })}</ul>
            )}
          </Panel>
          {selected && (
            <Panel title={`Domains — version ${selected.versionNumber}`} pad={false} actions={resultOf(selected).state === 'valid' && !resultOf(selected).weightingComplete && <Badge tone="warning">Weighting incomplete</Badge>}>
              <BlueprintResultView version={selected} />
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Details">
            <DL cols={1} rows={[
              ['Certification', cert && !canOpen('bp-catalog') ? cert.name : cert ? <button key="c" onClick={() => goBp('bp-catalog', 'cert', { id: cert.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{cert.name}</button> : '—'],
              ['Authority', authority && !canOpen('bp-authorities') ? authority.name : authority ? <button key="a" onClick={() => goBp('bp-authorities', 'authority', { id: authority.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{authority.name}</button> : '—'],
              ['Created', req.createdAt?.replace('T', ' ').slice(0, 16) ?? '—'], ['Last updated', req.updatedAt?.replace('T', ' ').slice(0, 16) ?? '—'],
            ]} />
          </Panel>
          <Panel title="Source documents" pad={false}>
            {canUpload(req, viewer) && <UploadSource onUpload={onUpload} busy={busy === 'upload'} />}
            {!sources.length ? <p className="px-5 py-4 text-[13px] text-ink-3">No source documents uploaded yet.</p> : (
              <ul className="divide-y divide-line">{sources.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{s.fileName}</span><span className="text-[12px] text-ink-3">{fmtBytes(s.sizeBytes)} · {SOURCE_TYPE_LABEL[s.sourceType] ?? s.sourceType}</span></span>
                  <Badge tone={s.extractionStatus === 'processed' ? 'success' : s.extractionStatus === 'failed' ? 'error' : 'neutral'}>{s.extractionStatus}</Badge>
                </li>
              ))}</ul>
            )}
          </Panel>
        </div>
      </div>
      {reviewDlg && <ReviewDialog kind={reviewDlg.kind} versionNumber={reviewDlg.version.versionNumber} onClose={() => setReviewDlg(null)} onConfirm={doReview} />}
    </>
  );
}
