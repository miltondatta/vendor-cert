/* Certification Management — Research Workspace, real backend only. Starts
   a new AI Blueprint Discovery request for a platform-owned certification
   (POST /platform-admin/ai/blueprint-discovery) and lists requests still in
   "draft" (no source documents started yet). Once a request exists, its
   own detail page (templates.tsx's TemplateDetailPage) handles uploading
   sources, starting research, and the review workflow. */
import { useEffect, useState } from 'react';
import { Button, Field, Select, cx, focusRing } from '@/components/ui';
import { AdminHeader, LoadError, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { apiGet, apiPost } from '@/services/auth/apiClient';
import { useRealAuth } from '@/services/auth/AuthProvider';
import type { Authority, Certification } from './catalogue';
import { BpTabs, BlueprintStatusBadge, type BlueprintApiStatus, useBpNav } from './kit';
import { errorText } from './workflow';

type DiscoveryRequest = { id: string; certificationId: string; status: BlueprintApiStatus; createdAt: string; sources?: unknown[] };

export function DiscoveryHome() {
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp } = useBpNav();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [requests, setRequests] = useState<DiscoveryRequest[]>([]);
  const [certs, setCerts] = useState<Certification[]>([]);

  const load = () => {
    setState('loading');
    Promise.all([
      apiGet<DiscoveryRequest[]>('/platform-admin/ai/blueprint-discovery', token),
      apiGet<{ data: Certification[] }>('/platform-admin/certifications?pageSize=100', token),
    ])
      .then(([reqs, certResult]) => { setRequests(reqs); setCerts(certResult.data); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(() => { if (token) load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const researched = new Set(requests.map((r) => r.certificationId));
  const unresearched = certs.filter((c) => !researched.has(c.id) && c.status !== 'archived');
  const draft = requests.filter((r) => r.status === 'draft');
  const certOf = (id: string) => certs.find((c) => c.id === id);

  return (
    <>
      <AdminHeader title="Research Workspace" description="Open a research request for a certification and collect its source documents. Sources are processed by a person: automated research is switched off for every authority." actions={<Button leftIcon="plus" onClick={() => goBp('bp-discovery', 'new')}>Research a certification</Button>} />
      <BpTabs value="bp-discovery" />
      {state === 'loading' ? <TableSkeleton cols={3} /> : state === 'error' ? <LoadError what="research workspace" onRetry={load} /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Panel title="Awaiting source documents" pad={false}>
            {!draft.length ? <p className="px-5 py-4 text-[13px] text-ink-3">No request is waiting on source documents.</p> : (
              <ul className="divide-y divide-line">{draft.map((r) => (
                <li key={r.id}><button onClick={() => goBp('bp-templates', 'request', { id: r.id })} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
                  <span className="min-w-0 flex-1 text-[13px] font-medium text-ink">{certOf(r.certificationId)?.name ?? r.certificationId}</span>
                  <BlueprintStatusBadge s={r.status} />
                </button></li>
              ))}</ul>
            )}
          </Panel>
          <Panel title="Certifications with no research yet" pad={false}>
            {!unresearched.length ? <p className="px-5 py-4 text-[13px] text-ink-3">Every active certification already has a research request.</p> : (
              <ul className="divide-y divide-line">{unresearched.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="min-w-0 flex-1 font-medium text-ink">{c.name}</span>
                  <Button size="sm" variant="outline" onClick={() => goBp('bp-discovery', 'new', { filter: { cert: c.id } })}>Research</Button>
                </li>
              ))}</ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

export function NewResearchPage() {
  const { toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token ?? '';
  const { goBp, rfilter } = useBpNav();
  const [certs, setCerts] = useState<Certification[]>([]);
  const [authorities, setAuthorities] = useState<Authority[]>([]);
  const [certificationId, setCertificationId] = useState(rfilter?.cert ?? '');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!token) return;
    Promise.all([
      apiGet<{ data: Certification[] }>('/platform-admin/certifications?pageSize=100', token),
      apiGet<{ data: Authority[] }>('/certification-authorities?pageSize=100', token),
    ])
      .then(([certResult, authResult]) => { setCerts(certResult.data); setAuthorities(authResult.data); setState('ready'); })
      .catch(() => setState('error'));
  }, [token]);

  const authorityName = (id: string | null) => authorities.find((a) => a.id === id)?.name ?? '—';

  const create = () => {
    if (!certificationId) return;
    setCreating(true);
    apiPost<{ id: string }>('/platform-admin/ai/blueprint-discovery', token, { certificationId })
      .then((r) => { toast({ tone: 'success', title: 'Research request created' }); goBp('bp-templates', 'request', { id: r.id }); })
      .catch((e) => { toast({ tone: 'error', title: 'Could not create the request', body: errorText(e) }); setCreating(false); });
  };

  return (
    <>
      <AdminHeader title="Research a certification" back={{ label: 'Research Workspace', onClick: () => goBp('bp-discovery') }} description="Creates a Blueprint Discovery request for a platform-owned certification. The next step uploads the authority's own source documents." />
      {state === 'loading' ? <TableSkeleton cols={2} /> : state === 'error' ? <LoadError what="certifications" onRetry={() => setState('loading')} /> : (
        <Panel title="Certification">
          <Field label="Choose a certification" htmlFor="nr-c" required>
            <Select id="nr-c" options={[{ value: '', label: 'Select…' }, ...certs.map((c) => ({ value: c.id, label: `${c.name} (${authorityName(c.authorityId)})` }))]} value={certificationId} onChange={setCertificationId} />
          </Field>
          <div className="mt-4"><Button leftIcon="sparkle" disabled={!certificationId || creating} onClick={create}>{creating ? 'Creating…' : 'Create research request'}</Button></div>
        </Panel>
      )}
    </>
  );
}
