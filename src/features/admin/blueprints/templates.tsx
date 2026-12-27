/* Certification Management — Examination Templates, real backend only.
   "Examination Template" = the AI Blueprint Discovery request/draft-version
   family for a platform-owned certification (academyId: null) — the real
   schema's reusable, versioned exam-structure research, via
   GET/POST /platform-admin/ai/blueprint-discovery. There is no separate
   "Examination" row here: a real Examination requires a real Academy owner
   (none exist yet), so this page only ever shows the research/template
   side, never a live offered exam. */
import { useEffect, useState } from 'react';
import { Badge, Button, EmptyState, Modal, Textarea, cx, focusRing } from '@/components/ui';
import { Alert } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { KpiTile } from '@/features/admin/operations/kit';
import { apiPost, apiPostForm } from '@/services/auth/apiClient';
import { apiGet } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import type { Authority, Certification } from './catalogue';
import { BLUEPRINT_LABEL, BLUEPRINT_TONE, BpTabs, BlueprintStatusBadge, FieldBadge, FieldValue, type BlueprintApiStatus, type RealField, useBpNav } from './kit';

type DiscoverySource = { id: string; fileName: string; mimeType: string; sizeBytes: number; sourceType: string; extractionStatus: string; createdAt: string };
type DiscoveryTopic = { id: string; code: string; title: string };
type DiscoveryDomain = {
  id: string; code: string; name: string; description: RealField<string>; weight: RealField<number>;
  topics: DiscoveryTopic[]; topicsEvidenceIds: string[]; recommendedMockQuestionCount: RealField<number>;
};
type DiscoveryVersion = {
  id: string; versionNumber: number; status: BlueprintApiStatus; domains: DiscoveryDomain[]; weightingComplete: boolean;
  weightingTotal: string | null; flags: string[]; supersedesVersionId: string | null; reviewNote: string | null;
  reviewedAt: string | null; createdAt: string; updatedAt: string;
};
type DiscoveryRequest = {
  id: string; certificationId: string; status: BlueprintApiStatus; currentVersionId: string | null;
  createdAt: string; updatedAt: string; sources?: DiscoverySource[]; versions?: DiscoveryVersion[];
};

function fmtBytes(n: number) { return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`; }

export function TemplatesPage() {
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp } = useBpNav();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [requests, setRequests] = useState<DiscoveryRequest[]>([]);
  const [certs, setCerts] = useState<Certification[]>([]);
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [status, setStatus] = useState<'' | BlueprintApiStatus>('');

  const load = () => {
    setState('loading');
    Promise.all([
      apiGet<DiscoveryRequest[]>('/platform-admin/ai/blueprint-discovery', token),
      apiGet<{ data: Certification[] }>('/platform-admin/certifications?pageSize=100', token),
      apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token),
    ])
      .then(([reqs, certResult, authResult]) => { setRequests(reqs); setCerts(certResult.data); setAuthorities(authResult.data); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const certOf = (r: DiscoveryRequest) => certs.find((c) => c.id === r.certificationId);
  const authOf = (r: DiscoveryRequest) => authorities.find((a) => a.id === certOf(r)?.authorityId);
  const n = (s: BlueprintApiStatus) => requests.filter((r) => r.status === s).length;
  const rows = status ? requests.filter((r) => r.status === status) : requests;

  return (
    <>
      <AdminHeader title="Examination Templates" description="The researched structure of each certification's examination — domains, topics and weights. Templates never contain exam questions." actions={<Button variant="outline" leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new')}>Research a certification</Button>} />
      <BpTabs value="bp-templates" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiTile label="Total" value={requests.length} icon="layers" tone="brand" onClick={() => setStatus('')} />
        <KpiTile label="Draft" value={n('draft')} icon="edit" tone="neutral" onClick={() => setStatus('draft')} />
        <KpiTile label="Research result" value={n('generated')} icon="sparkle" tone="brand" onClick={() => setStatus('generated')} />
        <KpiTile label="Under review" value={n('under_review')} icon="eye" tone="warning" onClick={() => setStatus('under_review')} />
        <KpiTile label="Approved" value={n('approved')} icon="badge-check" tone="success" onClick={() => setStatus('approved')} />
        <KpiTile label="Archived" value={n('archived')} icon="folder" tone="neutral" onClick={() => setStatus('archived')} />
      </div>
      <Panel className="mt-5" pad={false} title="Templates" actions={<span className="text-[12px] text-ink-3">{rows.length} of {requests.length}</span>}>
        {state === 'loading' ? <TableSkeleton cols={5} /> : state === 'error' ? <LoadError what="examination templates" onRetry={load} /> : rows.length === 0 ? (
          <EmptyState icon="layers" title={requests.length ? 'No templates match' : 'No examination templates yet'} body={requests.length ? 'Change the filter.' : 'Research a certification to start one.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Certification', 'Authority', 'Status', 'Versions', 'Sources', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{rows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2 cursor-pointer" onClick={() => goBp('bp-templates', 'request', { id: r.id })}>
                  <td className="px-4 py-3"><button onClick={(e) => { e.stopPropagation(); goBp('bp-templates', 'request', { id: r.id }); }} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{certOf(r)?.name ?? r.certificationId}</button></td>
                  <td className="px-4 py-3">{authOf(r)?.shortName ?? authOf(r)?.name ?? '—'}</td>
                  <td className="px-4 py-3"><BlueprintStatusBadge s={r.status} /></td>
                  <td className="px-4 py-3 tabular">{r.versions?.length ?? 0}</td>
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

function DomainCard({ d }: { d: DiscoveryDomain }) {
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[12px] text-ink-3">{d.code}</span>
        <span className="text-[14px] font-semibold text-ink">{d.name}</span>
        <FieldValue field={d.weight} unit="%" />
        <FieldBadge field={d.weight} />
      </div>
      {d.description.state === 'known' && d.description.value && <p className="mt-1.5 text-[13px] text-ink-2">{d.description.value}</p>}
      {d.topics.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">{d.topics.map((t) => <li key={t.id} className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[12px] text-ink-2">{t.code} {t.title}</li>)}</ul>
      )}
    </li>
  );
}

function ReviewDialog({ kind, onClose, onConfirm }: { kind: 'approve' | 'reject' | 'archive'; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState('');
  const copy = { approve: ['Approve this version', 'success', 'Approve'], reject: ['Reject this version', 'error', 'Reject'], archive: ['Archive this version', 'neutral', 'Archive'] }[kind] as [string, 'success' | 'error' | 'neutral', string];
  return (
    <Modal open onClose={onClose} size="md" icon="badge-check" title={copy[0]}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => onConfirm(note)}>{copy[2]}</Button></>}>
      <label className="mb-1.5 block text-[13px] font-medium text-ink">Note (recorded in the audit log, optional)</label>
      <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
    </Modal>
  );
}

export function TemplateDetailPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rid } = useBpNav();
  const [req, setReq] = useState<DiscoveryRequest | null>(null);
  const [cert, setCert] = useState<Certification | null>(null);
  const [authority, setAuthority] = useState<Authority | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [reviewDlg, setReviewDlg] = useState<{ kind: 'approve' | 'reject' | 'archive'; versionId: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = () => {
    if (!rid) return;
    setState('loading');
    apiGet<DiscoveryRequest>(`/platform-admin/ai/blueprint-discovery/${rid}`, token)
      .then((r) => {
        setReq(r);
        setSelectedVersionId((prev) => prev ?? r.currentVersionId ?? r.versions?.[0]?.id ?? null);
        return apiGet<Certification>(`/platform-admin/certifications/${r.certificationId}`, token);
      })
      .then((c) => {
        setCert(c);
        return apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token);
      })
      .then((authResult) => { setAuthority(authResult.data.find((a) => a.id === cert?.authorityId) ?? null); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <><AdminHeader title="Loading…" back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }} /><TableSkeleton cols={4} /></>;
  if (state === 'error' || !req) return <><AdminHeader title="Template not found" back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }} /><EmptyState icon="layers" title="This research request does not exist" /></>;

  const versions = [...(req.versions ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
  const selected = versions.find((v) => v.id === selectedVersionId) ?? versions[0];
  const sources = req.sources ?? [];

  const onUpload = (file: File) => {
    setUploading(true);
    const form = new FormData();
    form.append('sourceType', 'official');
    form.append('file', file);
    apiPostForm(`/platform-admin/ai/blueprint-discovery/${req.id}/sources`, token, form)
      .then(() => { toast({ tone: 'success', title: 'Source uploaded' }); load(); })
      .catch((e) => toast({ tone: 'error', title: 'Upload failed', body: e instanceof Error ? e.message : String(e) }))
      .finally(() => setUploading(false));
  };

  const doReview = (note: string) => {
    if (!reviewDlg) return;
    const { kind, versionId } = reviewDlg;
    const call = kind === 'archive'
      ? apiPost(`/platform-admin/ai/blueprint-discovery/${req.id}/versions/${versionId}/archive`, token, note ? { note } : undefined)
      : apiPost(`/platform-admin/ai/blueprint-discovery/${req.id}/versions/${versionId}/review`, token, { decision: kind, note: note || undefined });
    call
      .then(() => { toast({ tone: 'success', title: kind === 'approve' ? 'Version approved' : kind === 'reject' ? 'Version rejected' : 'Version archived' }); setReviewDlg(null); load(); })
      .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
  };

  const submitForReview = (versionId: string) => {
    apiPost(`/platform-admin/ai/blueprint-discovery/${req.id}/versions/${versionId}/submit-for-review`, token)
      .then(() => { toast({ tone: 'success', title: 'Submitted for review' }); load(); })
      .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
  };

  const startResearch = () => {
    apiPost(`/platform-admin/ai/blueprint-discovery/${req.id}/start`, token)
      .then(() => { toast({ tone: 'success', title: 'Discovery started' }); load(); })
      .catch((e) => toast({ tone: 'error', title: 'Could not start', body: e instanceof Error ? e.message : String(e) }));
  };

  return (
    <>
      <AdminHeader title={cert?.name ?? req.certificationId} back={{ label: 'Examination templates', onClick: () => goBp('bp-templates') }}
        meta={<><BlueprintStatusBadge s={req.status} /><IdText>{req.id}</IdText></>}
        description={authority ? `${authority.name} · researched exam structure` : undefined}
        actions={req.status === 'draft' && sources.length > 0 ? <Button leftIcon="sparkle" onClick={startResearch}>Start research</Button> : undefined} />
      {req.status === 'draft' && sources.length === 0 && <div className="mb-4"><Alert tone="info" title="Upload at least one source document">Upload the authority's own exam content outline or topics page before starting research.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Panel title="Versions" pad={false}>
            {!versions.length ? <EmptyState icon="layers" title="No versions yet" body="Start research once a source document is uploaded." /> : (
              <ul className="divide-y divide-line">{versions.map((v) => (
                <li key={v.id} className={cx('flex flex-wrap items-center gap-3 px-5 py-3', v.id === selected?.id && 'bg-surface-2')}>
                  <button onClick={() => setSelectedVersionId(v.id)} className={cx('min-w-0 flex-1 text-start cursor-pointer', focusRing)}>
                    <span className="text-[14px] font-semibold text-ink">Version {v.versionNumber}</span>
                    <span className="ml-2 text-[12px] text-ink-3">{v.weightingComplete ? `${v.weightingTotal}% weighting` : 'Weighting incomplete'}</span>
                  </button>
                  <BlueprintStatusBadge s={v.status} />
                  {v.status === 'generated' && <Button size="sm" variant="outline" onClick={() => submitForReview(v.id)}>Submit for review</Button>}
                  {v.status === 'under_review' && <><Button size="sm" variant="outline" onClick={() => setReviewDlg({ kind: 'reject', versionId: v.id })}>Reject</Button><Button size="sm" onClick={() => setReviewDlg({ kind: 'approve', versionId: v.id })}>Approve</Button></>}
                  {v.status === 'approved' && <Button size="sm" variant="outline" onClick={() => setReviewDlg({ kind: 'archive', versionId: v.id })}>Archive</Button>}
                </li>
              ))}</ul>
            )}
          </Panel>
          {selected && (
            <Panel title={`Domains — version ${selected.versionNumber}`} pad={false} actions={!selected.weightingComplete && <Badge tone="warning">Weighting incomplete</Badge>}>
              {!selected.domains.length ? <EmptyState icon="layers" title="No domains recorded" /> : <ul className="divide-y divide-line">{selected.domains.map((d) => <DomainCard key={d.id} d={d} />)}</ul>}
              {selected.flags.length > 0 && (
                <div className="border-t border-line px-5 py-3"><p className="mb-1 text-[12px] font-medium text-ink-3">Flags</p><ul className="list-inside list-disc text-[13px] text-ink-2">{selected.flags.map((f, i) => <li key={i}>{f}</li>)}</ul></div>
              )}
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-5">
          <Panel title="Details">
            <DL cols={1} rows={[
              ['Certification', cert ? <button key="c" onClick={() => goBp('bp-catalog', 'cert', { id: cert.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{cert.name}</button> : '—'],
              ['Authority', authority ? <button key="a" onClick={() => goBp('bp-authorities', 'authority', { id: authority.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{authority.name}</button> : '—'],
              ['Created', req.createdAt?.replace('T', ' ').slice(0, 16) ?? '—'], ['Last updated', req.updatedAt?.replace('T', ' ').slice(0, 16) ?? '—'],
            ]} />
          </Panel>
          <Panel title="Source documents" pad={false} actions={
            <label className={cx('cursor-pointer text-[12px] font-medium text-brand-dark hover:underline', uploading && 'pointer-events-none opacity-60')}>
              {uploading ? 'Uploading…' : 'Upload source'}
              <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ''; }} />
            </label>
          }>
            {!sources.length ? <p className="px-5 py-4 text-[13px] text-ink-3">No source documents uploaded yet.</p> : (
              <ul className="divide-y divide-line">{sources.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{s.fileName}</span><span className="text-[12px] text-ink-3">{fmtBytes(s.sizeBytes)} · {s.sourceType}</span></span>
                  <Badge tone={s.extractionStatus === 'processed' ? 'success' : s.extractionStatus === 'failed' ? 'error' : 'neutral'}>{s.extractionStatus}</Badge>
                </li>
              ))}</ul>
            )}
          </Panel>
        </div>
      </div>
      {reviewDlg && <ReviewDialog kind={reviewDlg.kind} onClose={() => setReviewDlg(null)} onConfirm={doReview} />}
    </>
  );
}
