/* Certification Management — Certifications, real backend only. Every row
   is a real `certifications` row (ownerType: platform): list/search via
   GET /platform-admin/certifications, detail via GET .../:id, .../:id/history,
   create/edit via POST and PATCH, lifecycle via activate/deactivate/archive. */
import { useEffect, useState } from 'react';
import { Badge, Button, EmptyState, Field, Modal, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { Alert } from '@/components/ui';
import { ActivityList, AdminHeader, ConfirmDialog, DL, IdText, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { apiGet, apiPatch, apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { BLUEPRINT_LABEL, BLUEPRINT_TONE, BpTabs, CERT_LABEL, CertStatusBadge, type CertApiStatus, ExamStatusBadge, type ExamApiStatus, useBpNav } from './kit';

export type Authority = { id: string; name: string; shortName: string | null; status: 'active' | 'inactive' };
export type Certification = {
  id: string; ownerType: string; name: string; code: string | null; authorityId: string | null; categoryId: string | null;
  level: string | null; certificationType: string | null; description: string | null; officialUrl: string | null;
  officialExamUrl: string | null; validityInfo: string | null; prerequisites: string | null; skills: string[];
  status: CertApiStatus; createdAt: string; updatedAt: string;
};
type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
type Category = { id: string; name: string };
type DiscoveryRequest = { id: string; status: string; certificationId: string };
type AuditEntry = { id: string; action: string; createdAt: string; actorUserId: string | null; metadata: unknown };
type CertificationExam = {
  id: string; certificationId: string; name: string; code: string | null; variantLabel: string | null;
  status: ExamApiStatus; availableFrom: string | null; retiresOn: string | null; officialExamUrl: string | null;
};

function ExamDialog({ certificationId, token, onClose, onSaved }: { certificationId: string; token: string; onClose: () => void; onSaved: (e: CertificationExam) => void }) {
  const [d, setD] = useState({ name: '', code: '', variantLabel: '', officialExamUrl: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!d.name.trim()) { setError('Enter a name.'); return; }
    setSaving(true); setError(null);
    try {
      const saved = await apiPost<CertificationExam>(`/platform-admin/certifications/${certificationId}/exams`, token, {
        name: d.name.trim(), code: d.code.trim() || undefined, variantLabel: d.variantLabel.trim() || undefined,
        officialExamUrl: d.officialExamUrl.trim() || undefined,
      });
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the exam.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="md" icon="layers" title="Create exam" description="Starts as planned; activate it once it is ready to be referenced."
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Creating…' : 'Create exam'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not create">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Exam name" htmlFor="ef-n" required className="sm:col-span-2"><TextInput id="ef-n" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Exam code" htmlFor="ef-c" optional hint="e.g. 200-301."><TextInput id="ef-c" value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} /></Field>
        <Field label="Variant" htmlFor="ef-v" optional hint="e.g. Core 1."><TextInput id="ef-v" value={d.variantLabel} onChange={(e) => setD({ ...d, variantLabel: e.target.value })} /></Field>
        <Field label="Official exam page" htmlFor="ef-u" optional className="sm:col-span-2"><TextInput id="ef-u" value={d.officialExamUrl} placeholder="https://" onChange={(e) => setD({ ...d, officialExamUrl: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function ExamsPanel({ certificationId, token }: { certificationId: string; token: string }) {
  const { toast } = useAdmin();
  const [exams, setExams] = useState<CertificationExam[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [creating, setCreating] = useState(false);

  const load = () => {
    setState('loading');
    apiGet<Paginated<CertificationExam>>(`/platform-admin/certifications/${certificationId}/exams?pageSize=100`, token)
      .then((r) => { setExams(r.data); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, certificationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const nextAction: Partial<Record<ExamApiStatus, { action: string; label: string }>> = {
    planned: { action: 'activate', label: 'Activate' },
    active: { action: 'start-retiring', label: 'Start retiring' },
    retiring: { action: 'retire', label: 'Retire' },
  };
  const run = (examId: string, action: string) => {
    apiPost<CertificationExam>(`/platform-admin/certifications/${certificationId}/exams/${examId}/${action}`, token)
      .then(() => { toast({ tone: 'success', title: 'Exam updated' }); load(); })
      .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
  };

  return (
    <Panel title="Exams" pad={false} actions={<Button size="sm" leftIcon="plus" onClick={() => setCreating(true)}>Add exam</Button>}>
      {state === 'loading' ? <TableSkeleton cols={3} /> : state === 'error' ? <LoadError what="exams" onRetry={load} /> : exams.length === 0 ? (
        <EmptyState icon="layers" title="No exams recorded yet" body="A certification can hold several exams, each with its own code and dates." />
      ) : (
        <ul className="divide-y divide-line">{exams.map((e) => {
          const next = nextAction[e.status];
          return (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-ink">{e.name}</span>
                {e.variantLabel && <span className="ml-1.5 text-ink-3">({e.variantLabel})</span>}
                <span className="block text-[12px] text-ink-3">{e.code ?? 'No code recorded'}</span>
              </span>
              <ExamStatusBadge s={e.status} />
              {next && <Button size="sm" variant="outline" onClick={() => run(e.id, next.action)}>{next.label}</Button>}
            </li>
          );
        })}</ul>
      )}
      {creating && (
        <ExamDialog certificationId={certificationId} token={token} onClose={() => setCreating(false)}
          onSaved={() => { toast({ tone: 'success', title: 'Exam created' }); setCreating(false); load(); }} />
      )}
    </Panel>
  );
}

const STATUSES: CertApiStatus[] = ['draft', 'active', 'inactive', 'archived'];
const Link = ({ href }: { href: string | null }) => href ? <a href={href} target="_blank" rel="noreferrer" className="break-all text-brand-dark hover:underline">{href.replace(/^https?:\/\//, '')}</a> : <span className="text-ink-3">—</span>;

function CertificationDialog({ cert: c, authorities, categories, token, authorityId, onClose, onSaved }: {
  cert?: Certification; authorities: Authority[]; categories: Category[]; token: string; authorityId?: string; onClose: () => void; onSaved: (c: Certification) => void;
}) {
  const [d, setD] = useState({
    authorityId: c?.authorityId ?? authorityId ?? '', name: c?.name ?? '', code: c?.code ?? '', categoryId: c?.categoryId ?? '',
    level: c?.level ?? '', certificationType: c?.certificationType ?? '', description: c?.description ?? '',
    officialUrl: c?.officialUrl ?? '', officialExamUrl: c?.officialExamUrl ?? '', validityInfo: c?.validityInfo ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!d.name.trim() || !d.authorityId) { setError('Choose an authority and enter a name.'); return; }
    setSaving(true); setError(null);
    try {
      const body = {
        name: d.name.trim(), authorityId: d.authorityId, code: d.code.trim() || undefined, categoryId: d.categoryId || undefined,
        level: d.level.trim() || undefined, certificationType: d.certificationType.trim() || undefined, description: d.description.trim() || undefined,
        officialUrl: d.officialUrl.trim() || undefined, officialExamUrl: d.officialExamUrl.trim() || undefined, validityInfo: d.validityInfo.trim() || undefined,
      };
      const saved = c
        ? await apiPatch<Certification>(`/platform-admin/certifications/${c.id}`, token, body)
        : await apiPost<Certification>('/platform-admin/certifications', token, body);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the certification.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="award" title={c ? 'Edit certification' : 'Create certification'} description={c ? undefined : 'Creates the catalogue record only; starts as a draft.'}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Saving…' : c ? 'Save' : 'Create certification'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not save">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Certification authority" htmlFor="cf-a" required className="sm:col-span-2"><Select id="cf-a" options={authorities.map((a) => ({ value: a.id, label: a.name }))} value={d.authorityId} onChange={(x) => setD({ ...d, authorityId: x })} /></Field>
        <Field label="Certification name" htmlFor="cf-n" required className="sm:col-span-2"><TextInput id="cf-n" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Certification code" htmlFor="cf-c" optional hint="As the authority prints it."><TextInput id="cf-c" value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} /></Field>
        <Field label="Level" htmlFor="cf-l" optional><TextInput id="cf-l" value={d.level} onChange={(e) => setD({ ...d, level: e.target.value })} /></Field>
        <Field label="Category" htmlFor="cf-g" optional><Select id="cf-g" options={[{ value: '', label: 'None' }, ...categories.map((x) => ({ value: x.id, label: x.name }))]} value={d.categoryId} onChange={(x) => setD({ ...d, categoryId: x })} /></Field>
        <Field label="Credential type" htmlFor="cf-y" optional><TextInput id="cf-y" value={d.certificationType} onChange={(e) => setD({ ...d, certificationType: e.target.value })} /></Field>
        <Field label="Official website" htmlFor="cf-w" optional className="sm:col-span-2"><TextInput id="cf-w" value={d.officialUrl} placeholder="https://" onChange={(e) => setD({ ...d, officialUrl: e.target.value })} /></Field>
        <Field label="Official examination guide" htmlFor="cf-u" optional className="sm:col-span-2"><TextInput id="cf-u" value={d.officialExamUrl} placeholder="https://" onChange={(e) => setD({ ...d, officialExamUrl: e.target.value })} /></Field>
        <Field label="Validity / renewal" htmlFor="cf-v" optional className="sm:col-span-2"><TextInput id="cf-v" value={d.validityInfo} onChange={(e) => setD({ ...d, validityInfo: e.target.value })} /></Field>
        <Field label="Description" htmlFor="cf-d" optional className="sm:col-span-2"><Textarea id="cf-d" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function CertificationsPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rfilter } = useBpNav();
  const [q, setQ] = useState('');
  const [authorityId, setAuthorityId] = useState(rfilter?.authority ?? '');
  const [status, setStatus] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [result, setResult] = useState<Paginated<Certification> | null>(null);
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [creating, setCreating] = useState(false);

  const load = () => {
    setState('loading');
    const params = new URLSearchParams({ pageSize: '100' });
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    if (authorityId) params.set('authorityId', authorityId);
    Promise.all([
      apiGet<Paginated<Certification>>(`/platform-admin/certifications?${params}`, token),
      apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token),
      apiGet<Category[]>('/certification-categories', token).catch(() => []),
    ])
      .then(([certs, auth, cats]) => { setResult(certs); setAuthorities(auth.data); setCategories(cats); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, q, status, authorityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = result?.data ?? [];
  const authorityName = (id: string | null) => authorities.find((a) => a.id === id)?.shortName ?? authorities.find((a) => a.id === id)?.name ?? '—';
  const create = <Button leftIcon="plus" onClick={() => setCreating(true)}>Create certification</Button>;

  return (
    <>
      <AdminHeader title="Certifications" description="The certifications each authority issues. A certification can exist without an examination template." actions={create} />
      <BpTabs value="bp-catalog" />
      <Panel pad={false} title="Certifications" actions={<span className="text-[12px] text-ink-3">{list.length} of {result?.pagination.total ?? 0}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search name or code" className="w-full sm:w-72" />
          <div className="w-52"><Select options={[{ value: '', label: 'All authorities' }, ...authorities.map((a) => ({ value: a.id, label: a.shortName ?? a.name }))]} value={authorityId} onChange={setAuthorityId} /></div>
          <div className="w-40"><Select options={[{ value: '', label: 'Any status' }, ...STATUSES.map((s) => ({ value: s, label: CERT_LABEL[s] }))]} value={status} onChange={setStatus} /></div>
          {(q || authorityId || status) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setAuthorityId(''); setStatus(''); }}>Clear</Button>}
        </div>
        {state === 'loading' ? <TableSkeleton cols={5} /> : state === 'error' ? <LoadError what="certifications" onRetry={load} /> : list.length === 0 ? (
          <EmptyState icon="award" title="No certifications yet" body="Create the first certification." action={create} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Certification', 'Code', 'Authority', 'Status', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{list.map((c) => (
                <tr key={c.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><button onClick={() => goBp('bp-catalog', 'cert', { id: c.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.name}</button><div className="text-[12px] text-ink-3">{c.level ?? 'Level not recorded'}</div></td>
                  <td className="px-4 py-3 font-mono text-[12px]">{c.code || '—'}</td>
                  <td className="px-4 py-3">{authorityName(c.authorityId)}</td>
                  <td className="px-4 py-3"><CertStatusBadge s={c.status} /></td>
                  <td className="px-4 py-3 text-ink-3">{c.updatedAt?.slice(0, 10) ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      {creating && (
        <CertificationDialog token={token} authorities={authorities} categories={categories} authorityId={authorityId || undefined}
          onClose={() => setCreating(false)} onSaved={(c) => { toast({ tone: 'success', title: 'Certification created' }); setCreating(false); goBp('bp-catalog', 'cert', { id: c.id }); }} />
      )}
    </>
  );
}

export function CertificationPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rid } = useBpNav();
  const [c, setC] = useState<Certification | null>(null);
  const [authority, setAuthority] = useState<Authority | null>(null);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [requests, setRequests] = useState<DiscoveryRequest[]>([]);
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dlg, setDlg] = useState<null | 'edit' | 'status' | 'archive'>(null);

  const load = () => {
    if (!rid) return;
    setState('loading');
    Promise.all([
      apiGet<Certification>(`/platform-admin/certifications/${rid}`, token),
      apiGet<AuditEntry[]>(`/platform-admin/certifications/${rid}/history`, token).catch(() => []),
      apiGet<DiscoveryRequest[]>('/platform-admin/ai/blueprint-discovery', token).catch(() => []),
      apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token),
      apiGet<Category[]>('/certification-categories', token).catch(() => []),
    ])
      .then(([cert, hist, allRequests, auth, cats]) => {
        setC(cert); setHistory(hist); setRequests(allRequests.filter((r) => r.certificationId === rid));
        setAuthorities(auth.data); setAuthority(auth.data.find((a) => a.id === cert.authorityId) ?? null); setCategories(cats);
        setState('ready');
      })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <><AdminHeader title="Loading…" back={{ label: 'Certifications', onClick: () => goBp('bp-catalog') }} /><TableSkeleton cols={4} /></>;
  if (state === 'error' || !c) return <><AdminHeader title="Certification not found" back={{ label: 'Certifications', onClick: () => goBp('bp-catalog') }} /><EmptyState icon="award" title="This certification is not in the catalogue" /></>;

  const request = requests[0];
  const isActive = c.status === 'active';
  const isArchived = c.status === 'archived';
  return (
    <>
      <AdminHeader title={c.name} back={{ label: 'Certifications', onClick: () => goBp('bp-catalog') }}
        meta={<><CertStatusBadge s={c.status} /><IdText>{c.id}</IdText></>} description={c.description ?? undefined}
        actions={<>
          {!isArchived && <Button variant="outline" onClick={() => setDlg('status')}>{isActive ? 'Deactivate' : 'Activate'}</Button>}
          {!isArchived && <Button variant="outline" leftIcon="edit" onClick={() => setDlg('edit')}>Edit</Button>}
          {!isArchived && <Button variant="outline" leftIcon="archive" onClick={() => setDlg('archive')}>Archive</Button>}
          <Button leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Research</Button>
        </>} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Examination template" pad={false} actions={request && <Button size="sm" variant="outline" onClick={() => goBp('bp-templates', 'request', { id: request.id })}>Open template</Button>}>
          {!request ? <EmptyState icon="layers" title="No examination template yet" body="Start research against the official documentation." action={<Button leftIcon="sparkle" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Research a certification</Button>} /> : (
            <div className="flex items-center gap-3 px-5 py-3.5 text-[13px]">
              <span className="min-w-0 flex-1"><button onClick={() => goBp('bp-templates', 'request', { id: request.id })} className={cx('text-start font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>Open the research workspace</button></span>
              <Badge tone={BLUEPRINT_TONE[request.status as keyof typeof BLUEPRINT_TONE] ?? 'neutral'}>{BLUEPRINT_LABEL[request.status as keyof typeof BLUEPRINT_LABEL] ?? request.status}</Badge>
            </div>
          )}
        </Panel>
        <div className="flex flex-col gap-5">
          <ExamsPanel certificationId={c.id} token={token} />
          <Panel title="Details">
            <DL cols={1} rows={[
              ['Certification authority', authority ? <button key="a" onClick={() => goBp('bp-authorities', 'authority', { id: authority.id })} className={cx('text-start text-brand-dark hover:underline cursor-pointer', focusRing)}>{authority.name}</button> : '—'],
              ['Code', c.code ?? 'Not recorded'], ['Level', c.level ?? 'Not recorded'], ['Credential type', c.certificationType ?? 'Not recorded'],
              ['Official website', <Link key="w" href={c.officialUrl} />], ['Official examination guide', <Link key="g" href={c.officialExamUrl} />],
              ['Validity / renewal', c.validityInfo ?? 'Not recorded'], ['Last updated', c.updatedAt?.replace('T', ' ').slice(0, 16) ?? '—'],
            ]} />
          </Panel>
          <Panel title="Audit history" pad={false}>
            <div className="px-5 py-3"><ActivityList items={history.map((h) => ({ id: h.id, at: h.createdAt, actor: h.actorUserId ?? 'System', text: h.action, kind: 'admin' as const }))} empty="No activity recorded yet." compact /></div>
          </Panel>
        </div>
      </div>
      {dlg === 'edit' && <CertificationDialog token={token} cert={c} authorities={authorities} categories={categories} onClose={() => setDlg(null)} onSaved={() => { toast({ tone: 'success', title: 'Certification saved' }); setDlg(null); load(); }} />}
      <ConfirmDialog open={dlg === 'status'} onClose={() => setDlg(null)}
        onConfirm={() => {
          apiPost<Certification>(`/platform-admin/certifications/${c.id}/${isActive ? 'deactivate' : 'activate'}`, token)
            .then(() => { toast({ tone: 'success', title: isActive ? 'Certification deactivated' : 'Certification activated' }); setDlg(null); load(); })
            .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
        }}
        title={isActive ? 'Deactivate certification' : 'Activate certification'} icon="award" tone={isActive ? 'warning' : 'success'} confirmLabel={isActive ? 'Deactivate' : 'Activate'} body={c.name}
        consequences={isActive ? ['It can\u2019t be used for new examination work.', 'Its template and existing examinations are kept.'] : ['It can be used for examination work again.']} />
      <ConfirmDialog open={dlg === 'archive'} onClose={() => setDlg(null)} destructive
        onConfirm={() => {
          apiPost<Certification>(`/platform-admin/certifications/${c.id}/archive`, token)
            .then(() => { toast({ tone: 'success', title: 'Certification archived' }); setDlg(null); load(); })
            .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
        }}
        title="Archive certification" icon="archive" tone="error" confirmLabel="Archive" body={c.name}
        consequences={['Terminal — an archived certification cannot be reactivated.', 'Its template and existing examinations are kept.']} />
    </>
  );
}
