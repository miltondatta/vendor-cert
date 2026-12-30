/* Certification Management — Certification Authorities, real backend only.
   Every row here is a real `certification_authorities` row: list/search via
   GET /certification-authorities, detail via GET /certification-authorities/:id
   and /:id/certifications, create/edit via POST and PATCH, lifecycle via
   /:id/activate and /:id/deactivate. */
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Checkbox, DatePicker, EmptyState, Field, Modal, SearchField, Select, TextInput, Textarea, cx, focusRing } from '@/components/ui';
import { AdminHeader, ConfirmDialog, DL, IdText, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { apiGet, apiPatch, apiPost, apiPut } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { AuthorityStatusBadge, BpTabs, CertStatusBadge, type AuthorityApiStatus, useBpNav } from './kit';

type Authority = {
  id: string; code: string; name: string; shortName: string | null; type: string | null;
  description: string | null; officialWebsite: string | null; country: string | null;
  contactEmail: string | null; contactPhone: string | null; status: AuthorityApiStatus;
  createdAt: string; updatedAt: string;
};
type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
type CertSummary = { id: string; name: string; code: string | null; status: string };

type CollectionMode = 'manual_only' | 'api' | 'approved_fetch';
type AiMode = 'not_allowed' | 'allowed' | 'with_permission';
type SourcePolicy = {
  id: string; authorityId: string; webDomain: string | null; collectionMode: CollectionMode;
  aiExtractionMode: AiMode; aiQuestionGenMode: AiMode; monitoringAllowed: boolean;
  permissionReference: string | null; licenceNote: string | null; termsLink: string | null;
  termsCheckedOn: string | null; nextCheckDue: string | null;
  /** Phase 5B §3/§6 — the monitoring-specific half of the authorization gate. */
  monitoringSourceUrl: string | null; monitoringFrequencyHours: number | null;
  processingRegion: string | null; contentStorageAllowed: boolean; policyExpiresOn: string | null;
};
type EffectivePolicy = { collectionMode: CollectionMode; aiExtractionMode: AiMode; aiQuestionGenMode: AiMode; monitoringAllowed: boolean; hasExplicitPolicy: boolean };
const COLLECTION_LABEL: Record<CollectionMode, string> = { manual_only: 'Manual only', api: 'API', approved_fetch: 'Approved fetch' };
const AI_LABEL: Record<AiMode, string> = { not_allowed: 'Not allowed', allowed: 'Allowed', with_permission: 'With permission' };

function SourcePolicyDialog({ policy, token, authorityId, onClose, onSaved }: {
  policy: SourcePolicy | null; token: string; authorityId: string; onClose: () => void; onSaved: (p: SourcePolicy) => void;
}) {
  const [d, setD] = useState({
    webDomain: policy?.webDomain ?? '', collectionMode: policy?.collectionMode ?? 'manual_only',
    aiExtractionMode: policy?.aiExtractionMode ?? 'not_allowed', aiQuestionGenMode: policy?.aiQuestionGenMode ?? 'not_allowed',
    monitoringAllowed: policy?.monitoringAllowed ?? false, permissionReference: policy?.permissionReference ?? '',
    licenceNote: policy?.licenceNote ?? '', termsLink: policy?.termsLink ?? '',
    monitoringSourceUrl: policy?.monitoringSourceUrl ?? '', monitoringFrequencyHours: policy?.monitoringFrequencyHours?.toString() ?? '',
    processingRegion: policy?.processingRegion ?? '', contentStorageAllowed: policy?.contentStorageAllowed ?? false,
    policyExpiresOn: policy?.policyExpiresOn?.slice(0, 10) ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (d.monitoringAllowed && d.monitoringSourceUrl.trim() && !/^https:\/\//i.test(d.monitoringSourceUrl.trim())) {
      setError('The monitoring source URL must start with https://.');
      return;
    }
    setSaving(true); setError(null);
    try {
      const saved = await apiPut<SourcePolicy>(`/platform-admin/certification-authorities/${authorityId}/source-policy`, token, {
        webDomain: d.webDomain.trim() || undefined, collectionMode: d.collectionMode, aiExtractionMode: d.aiExtractionMode,
        aiQuestionGenMode: d.aiQuestionGenMode, monitoringAllowed: d.monitoringAllowed,
        permissionReference: d.permissionReference.trim() || undefined, licenceNote: d.licenceNote.trim() || undefined,
        termsLink: d.termsLink.trim() || undefined,
        monitoringSourceUrl: d.monitoringSourceUrl.trim() || undefined,
        monitoringFrequencyHours: d.monitoringFrequencyHours ? Number(d.monitoringFrequencyHours) : undefined,
        processingRegion: d.processingRegion.trim() || undefined, contentStorageAllowed: d.contentStorageAllowed,
        policyExpiresOn: d.policyExpiresOn || undefined,
      });
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the source policy.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="shield" title="Source policy" description="What the platform may do with this authority's material. A missing policy never means permission."
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save policy'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not save">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Collection mode" htmlFor="sp-c" required><Select id="sp-c" options={(Object.keys(COLLECTION_LABEL) as CollectionMode[]).map((m) => ({ value: m, label: COLLECTION_LABEL[m] }))} value={d.collectionMode} onChange={(x) => setD({ ...d, collectionMode: x as CollectionMode })} /></Field>
        <Field label="Web domain" htmlFor="sp-w" optional><TextInput id="sp-w" value={d.webDomain} onChange={(e) => setD({ ...d, webDomain: e.target.value })} /></Field>
        <Field label="AI extraction" htmlFor="sp-e" required><Select id="sp-e" options={(Object.keys(AI_LABEL) as AiMode[]).map((m) => ({ value: m, label: AI_LABEL[m] }))} value={d.aiExtractionMode} onChange={(x) => setD({ ...d, aiExtractionMode: x as AiMode })} /></Field>
        <Field label="AI question generation" htmlFor="sp-q" required><Select id="sp-q" options={(Object.keys(AI_LABEL) as AiMode[]).map((m) => ({ value: m, label: AI_LABEL[m] }))} value={d.aiQuestionGenMode} onChange={(x) => setD({ ...d, aiQuestionGenMode: x as AiMode })} /></Field>
        <div className="sm:col-span-2"><Checkbox checked={d.monitoringAllowed} onChange={(v) => setD({ ...d, monitoringAllowed: v })} label="Monitoring allowed" description="The platform may periodically check this authority's published material for changes." /></div>
        <Field label="Permission on record" htmlFor="sp-r" optional hint="What was granted, by whom and when." className="sm:col-span-2"><Textarea id="sp-r" rows={2} value={d.permissionReference} onChange={(e) => setD({ ...d, permissionReference: e.target.value })} /></Field>
        <Field label="Licence note" htmlFor="sp-l" optional className="sm:col-span-2"><Textarea id="sp-l" rows={2} value={d.licenceNote} onChange={(e) => setD({ ...d, licenceNote: e.target.value })} /></Field>
        <Field label="Terms link" htmlFor="sp-t" optional className="sm:col-span-2"><TextInput id="sp-t" value={d.termsLink} placeholder="https://" onChange={(e) => setD({ ...d, termsLink: e.target.value })} /></Field>
        <div className="sm:col-span-2 border-t border-line pt-3"><p className="mb-2 text-[12px] font-medium text-ink-3">Monitoring (Phase 5B)</p></div>
        <Field label="Monitoring source URL" htmlFor="sp-msu" optional hint="The exact page checked. Must start with https://." className="sm:col-span-2"><TextInput id="sp-msu" value={d.monitoringSourceUrl} placeholder="https://" onChange={(e) => setD({ ...d, monitoringSourceUrl: e.target.value })} /></Field>
        <Field label="Check frequency (hours)" htmlFor="sp-mf" optional><TextInput id="sp-mf" type="number" min={1} value={d.monitoringFrequencyHours} onChange={(e) => setD({ ...d, monitoringFrequencyHours: e.target.value })} /></Field>
        <Field label="Processing region" htmlFor="sp-pr" optional><TextInput id="sp-pr" value={d.processingRegion} onChange={(e) => setD({ ...d, processingRegion: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Checkbox checked={d.contentStorageAllowed} onChange={(v) => setD({ ...d, contentStorageAllowed: v })} label="Content storage allowed" description="A fingerprint of the source may be kept to detect a change later. Without this, a check can only confirm the source is reachable." /></div>
        <Field label="Authorization expires on" htmlFor="sp-exp" optional hint="Past this date, monitoring is disabled regardless of the setting above." className="sm:col-span-2"><DatePicker id="sp-exp" value={d.policyExpiresOn ? new Date(d.policyExpiresOn) : null} onChange={(v) => setD({ ...d, policyExpiresOn: v.toISOString().slice(0, 10) })} /></Field>
      </div>
    </Modal>
  );
}

function SourcePolicyPanel({ authorityId, token }: { authorityId: string; token: string }) {
  const { toast } = useAdmin();
  const [policy, setPolicy] = useState<SourcePolicy | null>(null);
  const [effective, setEffective] = useState<EffectivePolicy | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [editing, setEditing] = useState(false);

  const load = () => {
    setState('loading');
    apiGet<{ policy: SourcePolicy | null; effective: EffectivePolicy }>(`/platform-admin/certification-authorities/${authorityId}/source-policy`, token)
      .then((r) => { setPolicy(r.policy); setEffective(r.effective); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, authorityId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Panel title="Source policy" actions={<Button size="sm" variant="outline" leftIcon="edit" onClick={() => setEditing(true)}>Edit</Button>}>
      {state === 'loading' ? <TableSkeleton cols={1} /> : state === 'error' || !effective ? <LoadError what="the source policy" onRetry={load} /> : (
        <>
          {!effective.hasExplicitPolicy && <div className="mb-3"><Alert tone="warning" title="No policy on record">Manual-only, AI-disabled default in force. A missing policy never means permission.</Alert></div>}
          <DL cols={1} rows={[
            ['Collection mode', COLLECTION_LABEL[effective.collectionMode]], ['AI extraction', AI_LABEL[effective.aiExtractionMode]],
            ['AI question generation', AI_LABEL[effective.aiQuestionGenMode]], ['Monitoring allowed', effective.monitoringAllowed ? 'Yes' : 'No'],
            ['Permission on record', policy?.permissionReference ?? 'None'],
            ['Monitoring source URL', policy?.monitoringSourceUrl ?? '—'],
            ['Check frequency', policy?.monitoringFrequencyHours ? `Every ${policy.monitoringFrequencyHours}h` : '—'],
            ['Content storage allowed', policy?.contentStorageAllowed ? 'Yes' : 'No'],
            ['Authorization expires', policy?.policyExpiresOn?.slice(0, 10) ?? 'No expiry set'],
          ]} />
          {effective.monitoringAllowed && !policy?.monitoringSourceUrl && (
            <div className="mt-3"><Alert tone="warning" title="Monitoring is allowed but not yet fully configured">A source URL and check frequency are also required before any check can run.</Alert></div>
          )}
          {policy?.policyExpiresOn && new Date(policy.policyExpiresOn) < new Date() && (
            <div className="mt-3"><Badge tone="error">Authorization expired {policy.policyExpiresOn.slice(0, 10)}</Badge></div>
          )}
        </>
      )}
      {editing && (
        <SourcePolicyDialog policy={policy} token={token} authorityId={authorityId} onClose={() => setEditing(false)}
          onSaved={() => { toast({ tone: 'success', title: 'Source policy saved' }); setEditing(false); load(); }} />
      )}
    </Panel>
  );
}

const TYPES = ['professional_body', 'technology_vendor', 'certification_body', 'standards_org'] as const;
const TYPE_LABEL: Record<(typeof TYPES)[number], string> = { professional_body: 'Professional body', technology_vendor: 'Technology vendor', certification_body: 'Certification body', standards_org: 'Standards organization' };

function AuthorityDialog({ authority: a, onClose, onSaved, token }: { authority?: Authority; onClose: () => void; onSaved: (a: Authority) => void; token: string }) {
  const [d, setD] = useState({
    name: a?.name ?? '', shortName: a?.shortName ?? '', code: a?.code ?? '', type: a?.type ?? 'certification_body',
    officialWebsite: a?.officialWebsite ?? '', description: a?.description ?? '', country: a?.country ?? '',
    contactEmail: a?.contactEmail ?? '', contactPhone: a?.contactPhone ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!d.name.trim() || !d.code.trim()) { setError('Enter a name and a code.'); return; }
    setSaving(true); setError(null);
    try {
      const body = {
        name: d.name.trim(), code: d.code.trim().toUpperCase(), shortName: d.shortName.trim() || undefined,
        type: d.type, officialWebsite: d.officialWebsite.trim() || undefined, description: d.description.trim() || undefined,
        country: d.country.trim() || undefined, contactEmail: d.contactEmail.trim() || undefined, contactPhone: d.contactPhone.trim() || undefined,
      };
      const saved = a
        ? await apiPatch<Authority>(`/certification-authorities/${a.id}`, token, body)
        : await apiPost<Authority>('/certification-authorities', token, body);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the authority.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} size="lg" icon="landmark" title={a ? 'Edit certification authority' : 'Create certification authority'}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Saving…' : a ? 'Save' : 'Create authority'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Could not save">{error}</Alert></div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Authority name" htmlFor="af-n" required className="sm:col-span-2"><TextInput id="af-n" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
        <Field label="Short name" htmlFor="af-s" optional><TextInput id="af-s" value={d.shortName} onChange={(e) => setD({ ...d, shortName: e.target.value })} /></Field>
        <Field label="Code" htmlFor="af-c" required hint="Unique, e.g. PMI, AWS."><TextInput id="af-c" value={d.code} disabled={!!a} onChange={(e) => setD({ ...d, code: e.target.value })} /></Field>
        <Field label="Type" htmlFor="af-t" required><Select id="af-t" options={TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))} value={d.type} onChange={(x) => setD({ ...d, type: x })} /></Field>
        <Field label="Country" htmlFor="af-co" optional><TextInput id="af-co" value={d.country} onChange={(e) => setD({ ...d, country: e.target.value })} /></Field>
        <Field label="Official website" htmlFor="af-w" optional className="sm:col-span-2"><TextInput id="af-w" value={d.officialWebsite} placeholder="https://" onChange={(e) => setD({ ...d, officialWebsite: e.target.value })} /></Field>
        <Field label="Contact email" htmlFor="af-e" optional><TextInput id="af-e" value={d.contactEmail} onChange={(e) => setD({ ...d, contactEmail: e.target.value })} /></Field>
        <Field label="Contact phone" htmlFor="af-p" optional><TextInput id="af-p" value={d.contactPhone} onChange={(e) => setD({ ...d, contactPhone: e.target.value })} /></Field>
        <Field label="Description" htmlFor="af-x" optional className="sm:col-span-2"><Textarea id="af-x" rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function AuthoritiesPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp } = useBpNav();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [result, setResult] = useState<Paginated<Authority> | null>(null);
  const [creating, setCreating] = useState(false);

  const load = () => {
    setState('loading');
    const params = new URLSearchParams({ pageSize: '100' });
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    apiGet<Paginated<Authority>>(`/certification-authorities?${params}`, token)
      .then((r) => { setResult(r); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, q, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = result?.data ?? [];
  const create = <Button leftIcon="plus" onClick={() => setCreating(true)}>Create authority</Button>;

  return (
    <>
      <AdminHeader title="Certification Authorities" description="The organizations that own certifications and publish their examination standards." actions={create} />
      <BpTabs value="bp-authorities" />
      <Panel pad={false} title="Authorities" actions={<span className="text-[12px] text-ink-3">{list.length} of {result?.pagination.total ?? 0}</span>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <SearchField value={q} onChange={setQ} placeholder="Search name or code" className="w-full sm:w-72" />
          <div className="w-44"><Select options={[{ value: '', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} value={status} onChange={setStatus} /></div>
          {(q || status) && <Button variant="ghost" size="sm" onClick={() => { setQ(''); setStatus(''); }}>Clear</Button>}
        </div>
        {state === 'loading' ? <TableSkeleton cols={5} /> : state === 'error' ? <LoadError what="certification authorities" onRetry={load} /> : list.length === 0 ? (
          <EmptyState icon="landmark" title="No certification authorities yet" body="Create the first authority, then add its certifications." action={create} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Authority', 'Code', 'Type', 'Status', 'Last updated'].map((h) => <th key={h} className="px-4 py-2.5 text-start font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{list.map((a) => (
                <tr key={a.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3"><button onClick={() => goBp('bp-authorities', 'authority', { id: a.id })} className={cx('text-start font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{a.name}</button></td>
                  <td className="px-4 py-3 font-mono text-[12px]">{a.code}</td>
                  <td className="px-4 py-3">{a.type ? TYPE_LABEL[a.type as (typeof TYPES)[number]] ?? a.type : '—'}</td>
                  <td className="px-4 py-3"><AuthorityStatusBadge s={a.status} /></td>
                  <td className="px-4 py-3 text-ink-3">{a.updatedAt?.slice(0, 10) ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
      {creating && (
        <AuthorityDialog token={token} onClose={() => setCreating(false)} onSaved={(a) => { toast({ tone: 'success', title: 'Authority created' }); setCreating(false); goBp('bp-authorities', 'authority', { id: a.id }); }} />
      )}
    </>
  );
}

export function AuthorityPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rid } = useBpNav();
  const [a, setA] = useState<Authority | null>(null);
  const [certs, setCerts] = useState<CertSummary[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dlg, setDlg] = useState<null | 'edit' | 'status'>(null);

  const load = () => {
    if (!rid) return;
    setState('loading');
    Promise.all([
      apiGet<Authority>(`/certification-authorities/${rid}`, token),
      apiGet<CertSummary[]>(`/certification-authorities/${rid}/certifications`, token),
    ])
      .then(([authority, list]) => { setA(authority); setCerts(list); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'loading') return <><AdminHeader title="Loading…" back={{ label: 'Certification authorities', onClick: () => goBp('bp-authorities') }} /><TableSkeleton cols={4} /></>;
  if (state === 'error' || !a) return <><AdminHeader title="Authority not found" back={{ label: 'Certification authorities', onClick: () => goBp('bp-authorities') }} /><EmptyState icon="landmark" title="This authority does not exist" /></>;

  const inactive = a.status === 'inactive';
  return (
    <>
      <AdminHeader title={a.name} back={{ label: 'Certification authorities', onClick: () => goBp('bp-authorities') }}
        meta={<><AuthorityStatusBadge s={a.status} /><IdText>{a.id}</IdText></>} description={a.description ?? undefined}
        actions={<><Button variant="outline" onClick={() => setDlg('status')}>{inactive ? 'Activate' : 'Deactivate'}</Button><Button leftIcon="edit" onClick={() => setDlg('edit')}>Edit</Button></>} />
      {inactive && <div className="mb-4"><Alert tone="warning" title="This authority is inactive">Its certifications can't be used for new examination work until it is reactivated.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Certifications" pad={false}>
          {!certs.length ? <EmptyState icon="award" title="No certifications yet" /> : (
            <ul className="divide-y divide-line">{certs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
                <span className="min-w-0 flex-1">
                  <button onClick={() => goBp('bp-catalog', 'cert', { id: c.id })} className={cx('text-start font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{c.name}</button>
                  <span className="block text-[12px] text-ink-3">{c.code || 'No code recorded'}</span>
                </span>
                <CertStatusBadge s={c.status as 'draft' | 'active' | 'inactive' | 'archived'} />
              </li>
            ))}</ul>
          )}
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel title="Details">
            <DL cols={1} rows={[
              ['Code', a.code], ['Short name', a.shortName ?? '—'], ['Type', a.type ? TYPE_LABEL[a.type as (typeof TYPES)[number]] ?? a.type : '—'],
              ['Country', a.country ?? '—'], ['Official website', a.officialWebsite ? <a key="w" href={a.officialWebsite} target="_blank" rel="noreferrer" className="text-brand-dark hover:underline">{a.officialWebsite.replace(/^https?:\/\//, '')}</a> : '—'],
              ['Contact email', a.contactEmail ?? '—'], ['Contact phone', a.contactPhone ?? '—'],
              ['Created', a.createdAt?.replace('T', ' ').slice(0, 16) ?? '—'], ['Last updated', a.updatedAt?.replace('T', ' ').slice(0, 16) ?? '—'],
            ]} />
          </Panel>
          <SourcePolicyPanel authorityId={a.id} token={token} />
        </div>
      </div>
      {dlg === 'edit' && <AuthorityDialog token={token} authority={a} onClose={() => setDlg(null)} onSaved={() => { toast({ tone: 'success', title: 'Authority saved' }); setDlg(null); load(); }} />}
      <ConfirmDialog open={dlg === 'status'} onClose={() => setDlg(null)}
        onConfirm={() => {
          apiPost<Authority>(`/certification-authorities/${a.id}/${inactive ? 'activate' : 'deactivate'}`, token)
            .then(() => { toast({ tone: 'success', title: inactive ? 'Authority activated' : 'Authority deactivated' }); setDlg(null); load(); })
            .catch((e) => toast({ tone: 'error', title: 'Not changed', body: e instanceof Error ? e.message : String(e) }));
        }}
        title={inactive ? 'Activate authority' : 'Deactivate authority'} icon="landmark" tone={inactive ? 'success' : 'warning'} confirmLabel={inactive ? 'Activate' : 'Deactivate'} body={a.name}
        consequences={inactive ? ['Its certifications can be used again.'] : [`Its ${certs.length} certification${certs.length === 1 ? '' : 's'} can't be used for new examination work.`, 'Certifications and existing examinations are kept.']} />
    </>
  );
}
