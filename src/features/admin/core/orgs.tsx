/* VCS · Organization Management — real backend only.
   Academy and Corporate are two separate real tenant resources on the
   backend (GET/POST /platform-admin/academies..., /platform-admin/corporate...;
   backend/src/modules/platform-administration, backend/src/modules/corporate),
   each with its own status lifecycle — this page keeps them as two tabs
   rather than inventing one merged list the backend doesn't actually have.
   Candidates are individual users and are managed in User Management. */
import { useCallback, useEffect, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, EmptyState, Field, Menu, Pagination, SearchField, Stepper, TextInput, cx, focusRing, type MenuItem } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiGet, apiPost } from '@/services/auth/apiClient';
import { AccountBadge, AdminHeader, ConfirmDialog, DL, IdText, LoadError, NoResults, OrgBadge, OrgLogo, Panel, StatStrip, TabStrip, TableSkeleton, useAdmin, type OrgDialog, type OrgFilters, type OrgTab } from '@/features/admin/core/kit';
import type { OrgStatus } from '@/types/admin';

/* ---------------- real shapes & status vocabulary ---------------- */
type AcademyApiStatus = 'pending' | 'active' | 'suspended' | 'rejected' | 'terminated';
type CorpApiStatus = 'pending_approval' | 'active' | 'suspended' | 'inactive' | 'terminated';
type AppApiStatus = 'pending_review' | 'under_review' | 'more_info_required' | 'approved' | 'rejected';
const ACADEMY_LABEL: Record<AcademyApiStatus, OrgStatus> = { pending: 'Pending', active: 'Active', suspended: 'Suspended', rejected: 'Rejected', terminated: 'Terminated' };
const CORP_LABEL: Record<CorpApiStatus, OrgStatus> = { pending_approval: 'Pending', active: 'Active', suspended: 'Suspended', inactive: 'Inactive', terminated: 'Terminated' };
const ACADEMY_STATUSES: AcademyApiStatus[] = ['pending', 'active', 'suspended', 'rejected', 'terminated'];
const CORP_STATUSES: CorpApiStatus[] = ['pending_approval', 'active', 'suspended', 'inactive', 'terminated'];

type Academy = { id: string; name: string; academyType: string | null; website: string | null; contactEmail: string | null; contactPhone: string | null; primaryContactName: string | null; country: string | null; status: AcademyApiStatus; createdAt: string };
type AcademyDoc = { id: string; name: string; category: string | null };
type AcademyApplication = { id: string; status: AppApiStatus; applicantUserId: string | null; contactName: string | null; contactEmail: string | null; decisionReason: string | null; submittedAt: string; decidedAt: string | null; documents: AcademyDoc[] };
type AcademyDetail = Academy & { applications: AcademyApplication[] };
type Corporate = { id: string; code: string; legalName: string; displayName: string | null; contactEmail: string | null; contactPhone: string | null; country: string | null; industryId: string | null; organizationSize: string | null; status: CorpApiStatus; createdAt: string };
type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
type MemberApiStatus = 'active' | 'pending' | 'suspended' | 'inactive';
type MemberRow = { id: string; email: string; firstName: string | null; lastName: string | null; displayName: string | null; status: MemberApiStatus; lastLoginAt: string | null };
const MEMBER_STATUS_LABEL: Record<MemberApiStatus, 'Active' | 'Pending' | 'Suspended' | 'Inactive'> = { active: 'Active', pending: 'Pending', suspended: 'Suspended', inactive: 'Inactive' };
type AuditEntry = { id: string; action: string; createdAt: string; metadata: unknown };
type AppEvent = { id: string; kind: string; text: string | null; at: string };
type FoundUser = { id: string; email: string; firstName: string | null; lastName: string | null };

const nameOf = (u: { firstName: string | null; lastName: string | null; displayName?: string | null; email: string }) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
const fmtDateTime = (iso: string) => `${fmtDate(iso)} · ${new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
const actionLabel = (action: string) => action.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const EMPTY_OF: OrgFilters = { q: '', type: 'Academy', status: [] };

/* ================= list ================= */
export function OrgsPage({ filter }: { filter?: Partial<OrgFilters> }) {
  const { go } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token;
  const [f, setF] = useState<OrgFilters>({ ...EMPTY_OF, ...filter, type: filter?.type || 'Academy' });
  const [showFilters, setShowFilters] = useState(!!filter && !!filter.status?.length);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [academies, setAcademies] = useState<Paginated<Academy> | null>(null);
  const [corpAll, setCorpAll] = useState<Corporate[] | null>(null);
  const [overview, setOverview] = useState<{ academies: { total: number; pending: number; active: number; suspended: number; rejected: number; terminated: number }; corporateTotal: number } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialog, setDialog] = useState<{ kind: OrgDialog; org: Academy | Corporate; appId?: string } | null>(null);
  const isAcademy = f.type === 'Academy';

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const [ov, corp] = await Promise.all([
        apiGet<{ academies: { total: number; pending: number; active: number; suspended: number; rejected: number; terminated: number; pendingApplications: number } }>('/platform-admin/dashboard/overview', token),
        apiGet<Paginated<Corporate>>('/platform-admin/corporate?page=1&pageSize=100', token),
      ]);
      setOverview({ academies: ov.academies, corporateTotal: corp.pagination.total });
      setCorpAll(corp.data);
      if (isAcademy) {
        const params = new URLSearchParams({ page: String(page), pageSize: String(size) });
        if (f.q.trim()) params.set('q', f.q.trim());
        if (f.status.length === 1) params.set('status', f.status[0] as string);
        const ac = await apiGet<Paginated<Academy>>(`/platform-admin/academies?${params}`, token);
        setAcademies(ac);
      }
      setState('ready');
    } catch {
      setState('error');
    }
  }, [token, page, size, f.q, f.status, isAcademy]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [f.q, f.status, f.type, size]);

  // Corporate has no q/status query support on the backend (its admin list
  // endpoint only validates page/pageSize) — filtered and paginated here
  // instead, over the page fetched above.
  const corpFiltered = (corpAll ?? []).filter((c) => (!f.q.trim() || `${c.legalName} ${c.code} ${c.id}`.toLowerCase().includes(f.q.trim().toLowerCase())) && (!f.status.length || f.status.includes(c.status)));
  const corpPage = corpFiltered.slice((page - 1) * size, page * size);
  const corpPages = Math.max(1, Math.ceil(corpFiltered.length / size));

  const rows: { id: string; name: string; status: OrgStatus; createdAt: string; contact: string | null; raw: Academy | Corporate }[] = isAcademy
    ? (academies?.data ?? []).map((a) => ({ id: a.id, name: a.name, status: ACADEMY_LABEL[a.status], createdAt: a.createdAt, contact: a.contactEmail ?? a.primaryContactName, raw: a }))
    : corpPage.map((c) => ({ id: c.id, name: c.legalName, status: CORP_LABEL[c.status], createdAt: c.createdAt, contact: c.contactEmail, raw: c }));
  const total = isAcademy ? academies?.pagination.total ?? 0 : corpFiltered.length;
  const pageCount = isAcademy ? academies?.pagination.totalPages ?? 1 : corpPages;
  const filterCount = f.status.length;
  const statusOptions: OrgStatus[] = isAcademy ? ACADEMY_STATUSES.map((s) => ACADEMY_LABEL[s]) : CORP_STATUSES.map((s) => CORP_LABEL[s]);
  const statusApiFor = (label: OrgStatus): string => isAcademy ? (Object.entries(ACADEMY_LABEL).find(([, v]) => v === label)?.[0] ?? '') : (Object.entries(CORP_LABEL).find(([, v]) => v === label)?.[0] ?? '');
  const toggleStatus = (label: OrgStatus) => setF({ ...f, status: f.status.length === 1 && f.status[0] === statusApiFor(label) ? [] : [statusApiFor(label)] });

  const menu = (r: (typeof rows)[number]): MenuItem[] => {
    const items: MenuItem[] = [{ label: 'View details', icon: 'eye', onSelect: () => go({ name: 'org', id: r.id, type: f.type as 'Academy' | 'Corporate' }) }];
    if (isAcademy) {
      const a = r.raw as Academy;
      if (a.status === 'pending') items.push({ label: '', divider: true }, { label: 'Open to review application', icon: 'badge-check', onSelect: () => go({ name: 'org', id: r.id, type: 'Academy', tab: 'application' }) });
      if (a.status === 'active') items.push({ label: '', divider: true }, { label: 'Suspend', icon: 'lock', danger: true, onSelect: () => setDialog({ kind: 'suspend', org: a }) });
      if (a.status === 'suspended') items.push({ label: '', divider: true }, { label: 'Activate', icon: 'refresh', onSelect: () => setDialog({ kind: 'activate', org: a }) });
    } else {
      const c = r.raw as Corporate;
      if (c.status === 'pending_approval') items.push({ label: '', divider: true }, { label: 'Approve', icon: 'badge-check', onSelect: () => setDialog({ kind: 'approve', org: c }) });
      if (c.status === 'active') items.push({ label: '', divider: true }, { label: 'Suspend', icon: 'lock', danger: true, onSelect: () => setDialog({ kind: 'suspend', org: c }) });
      if (c.status === 'suspended') items.push({ label: '', divider: true }, { label: 'Reactivate', icon: 'refresh', onSelect: () => setDialog({ kind: 'reactivate', org: c }) });
      if (c.status === 'inactive') items.push({ label: '', divider: true }, { label: 'Activate', icon: 'refresh', onSelect: () => setDialog({ kind: 'activate', org: c }) });
    }
    return items;
  };

  if (state === 'error' && !overview) return <><AdminHeader title="Organization Management" /><LoadError what="organizations" onRetry={load} /></>;
  const isInitialLoading = state === 'loading' && !overview;

  return (
    <>
      <AdminHeader title="Organization Management" description="Academy and Corporate organizations on VCS. Candidates are individual users, managed in User Management."
        actions={<Button leftIcon="plus" onClick={() => go({ name: 'org-new' })}>Register organization</Button>} />

      {state === 'error' && overview && <div className="mb-4"><Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={load}>Retry</Button>}>Showing the last data loaded successfully.</Alert></div>}

      <StatStrip loading={isInitialLoading} items={[
        { label: 'Academies', value: overview?.academies.total ?? 0, icon: 'store', onClick: () => setF({ ...EMPTY_OF, type: 'Academy' }), active: f.type === 'Academy' && !filterCount },
        { label: 'Academy · Active', value: overview?.academies.active ?? 0, icon: 'check-circle', tone: 'bg-success-50 text-success-700', onClick: () => setF({ ...EMPTY_OF, type: 'Academy', status: ['active'] }) },
        { label: 'Academy · Pending', value: overview?.academies.pending ?? 0, icon: 'clock', tone: 'bg-warning-50 text-warning-700', onClick: () => setF({ ...EMPTY_OF, type: 'Academy', status: ['pending'] }) },
        { label: 'Corporate organizations', value: overview?.corporateTotal ?? 0, icon: 'briefcase', tone: 'bg-info-50 text-info-700', onClick: () => setF({ ...EMPTY_OF, type: 'Corporate' }), active: f.type === 'Corporate' && !filterCount },
      ]} />

      <div className="mt-5 inline-flex rounded-control border border-line bg-surface p-1" role="tablist" aria-label="Organization type">
        {(['Academy', 'Corporate'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={f.type === t} onClick={() => setF({ ...EMPTY_OF, type: t })} className={cx('rounded-control px-4 py-1.5 text-[13px] font-medium cursor-pointer', focusRing, f.type === t ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{t}</button>
        ))}
      </div>

      <section className="mt-3 rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder={`Search ${isAcademy ? 'academy' : 'corporate'} name or ID`} className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button variant={showFilters ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters{filterCount > 0 && <Badge tone="brand" className="ms-1">{filterCount}</Badge>}</Button>
          </div>
        </div>
        {showFilters && (
          <div className="border-b border-line bg-surface-2 p-3">
            <fieldset><legend className="mb-1.5 text-[13px] font-medium">Status</legend><div className="flex flex-wrap gap-1.5">{statusOptions.map((s) => { const on = f.status.includes(statusApiFor(s)); return (
              <button key={s} type="button" aria-pressed={on} onClick={() => toggleStatus(s)} className={cx('inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium cursor-pointer', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2')}>{on && <Icon name="check" size={12} strokeWidth={2.5} />}{s}</button>
            ); })}</div></fieldset>
          </div>
        )}
        {isInitialLoading ? <TableSkeleton />
          : !rows.length ? (f.q || filterCount ? <NoResults q={f.q} filtered={filterCount > 0} onClear={() => setF({ ...EMPTY_OF, type: f.type })} /> : <EmptyState icon="building" title={`No ${isAcademy ? 'academies' : 'corporate organizations'} yet`} body="They appear here once registered." action={<Button leftIcon="plus" onClick={() => go({ name: 'org-new' })}>Register organization</Button>} />)
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[840px]">
                <thead className="border-b border-line bg-surface-2"><tr>{['Organization', 'Contact', 'Status', 'Registered'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}<th className="w-12"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-surface-2">
                      <td className="px-3 py-2.5"><button onClick={() => go({ name: 'org', id: r.id, type: f.type as 'Academy' | 'Corporate' })} className={cx('group flex items-center gap-2.5 text-start cursor-pointer', focusRing)}><OrgLogo o={{ initials: r.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(), tone: 'bg-brand-dark text-white' }} size={32} /><span><span title={r.name} className="block max-w-[220px] truncate text-[14px] font-medium group-hover:text-brand-dark group-hover:underline">{r.name}</span><IdText>{r.id}</IdText></span></button></td>
                      <td className="px-3 text-[13px] text-ink-2">{r.contact ?? '—'}</td>
                      <td className="px-3"><OrgBadge s={r.status} /></td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{fmtDate(r.createdAt)}</td>
                      <td className="px-2 text-end"><Menu items={menu(r)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${r.name}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></td>
                    </tr>))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex gap-3 p-3">
                  <button onClick={() => go({ name: 'org', id: r.id, type: f.type as 'Academy' | 'Corporate' })} className={cx('flex min-w-0 flex-1 gap-3 text-start cursor-pointer', focusRing)}><OrgLogo o={{ initials: r.name.slice(0, 2).toUpperCase(), tone: 'bg-brand-dark text-white' }} size={40} />
                    <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{r.name}</span><span className="mt-1.5 inline-block"><OrgBadge s={r.status} /></span></span></button>
                  <Menu items={menu(r)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${r.name}`} className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={18} /></button>} />
                </li>))}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={pageCount} onPage={setPage} total={total} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      <p className="mt-3 text-[12px] text-ink-3">Live data · {total.toLocaleString()} {isAcademy ? 'academies' : 'corporate organizations'}.</p>
      {dialog && token && <OrgActionDialog kind={dialog.kind} org={dialog.org} type={f.type as 'Academy' | 'Corporate'} token={token} onDone={load} onClose={() => setDialog(null)} />}
    </>
  );
}

/* ================= shared lifecycle/decision dialog ================= */
const LIFECYCLE_COPY: Record<'activate' | 'suspend' | 'terminate' | 'reactivate' | 'approve', { title: string; icon: IconName; tone: 'error' | 'warning' | 'success' | 'info'; destructive?: boolean; confirmLabel: string; reason: 'required' | 'optional'; consequences: string[] }> = {
  approve: { title: 'Approve organization?', icon: 'badge-check', tone: 'success', confirmLabel: 'Approve', reason: 'optional', consequences: ['The organization becomes Active and its owner can sign in and start inviting their team.'] },
  activate: { title: 'Activate organization?', icon: 'refresh', tone: 'success', confirmLabel: 'Activate', reason: 'optional', consequences: ['Members regain access to the organization workspace.'] },
  suspend: { title: 'Suspend organization?', icon: 'lock', tone: 'error', destructive: true, confirmLabel: 'Suspend', reason: 'optional', consequences: ['Members lose access to this organization’s workspace until it’s reactivated.', 'Members’ personal VCS accounts are not suspended.', 'All data and history are kept.'] },
  reactivate: { title: 'Reactivate organization?', icon: 'refresh', tone: 'success', confirmLabel: 'Reactivate', reason: 'optional', consequences: ['Members with an active membership regain workspace access immediately.'] },
  terminate: { title: 'Terminate organization?', icon: 'x-circle', tone: 'error', destructive: true, confirmLabel: 'Terminate', reason: 'optional', consequences: ['This is terminal — the organization can’t be reactivated afterwards.', 'Historical data is preserved, not deleted.'] },
};
const APP_COPY: Record<'mark_under_review' | 'approve' | 'reject' | 'request_information', { title: string; icon: IconName; tone: 'error' | 'warning' | 'success' | 'info'; destructive?: boolean; confirmLabel: string; reason: 'required' | 'optional'; reasonHint?: string; consequences: string[] }> = {
  mark_under_review: { title: 'Mark application under review?', icon: 'clock', tone: 'info', confirmLabel: 'Mark under review', reason: 'optional', consequences: ['Claims the application for review — no access changes yet.'] },
  approve: { title: 'Approve application?', icon: 'badge-check', tone: 'success', confirmLabel: 'Approve application', reason: 'optional', consequences: ['The application is approved. This does not itself activate the organization — use Activate afterwards.', 'The applicant is notified.'] },
  reject: { title: 'Reject application?', icon: 'x-circle', tone: 'error', destructive: true, confirmLabel: 'Reject application', reason: 'required', reasonHint: 'Shown to the applicant.', consequences: ['The organization is closed as Rejected.', 'The applicant’s personal VCS account is unaffected.'] },
  request_information: { title: 'Request more information?', icon: 'mail', tone: 'warning', confirmLabel: 'Request information', reason: 'optional', consequences: ['Sends the application back to the applicant for more detail.'] },
};
const APP_URL: Record<'mark_under_review' | 'approve' | 'reject' | 'request_information', string> = { mark_under_review: 'mark-under-review', approve: 'approve', reject: 'reject', request_information: 'request-information' };

function OrgActionDialog({ kind, org, type, token, onDone, onClose }: { kind: OrgDialog; org: Academy | Corporate; type: 'Academy' | 'Corporate'; token: string; onDone: () => void; onClose: () => void }) {
  const { toast } = useAdmin();
  if (kind === 'edit') return null;
  const isAppDecision = kind === 'mark_under_review' || kind === 'approve' || kind === 'reject' || kind === 'request_information';
  const name = type === 'Academy' ? (org as Academy).name : (org as Corporate).legalName;
  const base = type === 'Academy' ? '/platform-admin/academies' : '/platform-admin/corporate';
  const run = async (reason: string) => {
    const path = isAppDecision ? `${base}/${org.id}/${APP_URL[kind as keyof typeof APP_URL]}` : `${base}/${org.id}/${kind}`;
    await apiPost(path, token, reason ? { reason } : {});
    toast({ tone: 'success', title: `${name} updated`, body: 'Saved to the real organization record.' });
    onDone();
    onClose();
  };
  const copy = isAppDecision ? APP_COPY[kind as keyof typeof APP_COPY] : LIFECYCLE_COPY[kind as keyof typeof LIFECYCLE_COPY];
  return (
    <ConfirmDialog open onClose={onClose} title={copy.title} icon={copy.icon} tone={copy.tone} destructive={copy.destructive} confirmLabel={copy.confirmLabel}
      reason={copy.reason} reasonLabel={kind === 'reject' ? 'Reason shared with the applicant' : 'Reason (recorded in the audit log)'} reasonHint={kind === 'reject' ? APP_COPY.reject.reasonHint : undefined}
      body={<>You’re about to update <b className="font-semibold text-ink">{name}</b>.</>} consequences={copy.consequences} onConfirm={run} />
  );
}

/* ================= details ================= */
export function OrgDetailPage({ id, type, tab = 'overview', dialog: d0 }: { id: string; type: 'Academy' | 'Corporate'; tab?: OrgTab; dialog?: OrgDialog }) {
  return type === 'Academy' ? <AcademyDetailPage id={id} tab={tab} dialog={d0} /> : <CorporateDetailPage id={id} tab={tab} dialog={d0} />;
}

function AcademyDetailPage({ id, tab, dialog: d0 }: { id: string; tab: OrgTab; dialog?: OrgDialog }) {
  const { go } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token;
  const [a, setA] = useState<AcademyDetail | null>(null);
  const [history, setHistory] = useState<{ applicationEvents: AppEvent[]; auditEntries: AuditEntry[] } | null>(null);
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialog, setDialog] = useState<OrgDialog | null>(d0 ?? null);

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const [detail, hist, mem] = await Promise.all([
        apiGet<AcademyDetail>(`/platform-admin/academies/${id}`, token),
        apiGet<{ applicationEvents: AppEvent[]; auditEntries: AuditEntry[] }>(`/platform-admin/academies/${id}/history`, token),
        apiGet<Paginated<MemberRow>>(`/platform-admin/users?academyId=${id}&pageSize=100`, token),
      ]);
      setA(detail); setHistory(hist); setMembers(mem.data); setState('ready');
    } catch {
      setState('error');
    }
  }, [token, id]);
  useEffect(() => { load(); }, [load]);

  if (state === 'error') return <><AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Academy" /><LoadError what="this organization" onRetry={load} /></>;
  if (state === 'loading' || !a) return <><AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Academy" /><TableSkeleton rows={4} /></>;

  const app = a.applications[0] as AcademyApplication | undefined;
  const setTab = (t: OrgTab) => go({ name: 'org', id, type: 'Academy', tab: t });
  const appActions: ('mark_under_review' | 'approve' | 'reject' | 'request_information')[] = app?.status === 'pending_review' ? ['mark_under_review', 'approve', 'reject'] : app?.status === 'under_review' ? ['approve', 'reject', 'request_information'] : app?.status === 'more_info_required' ? ['approve', 'reject'] : [];
  const lifecycle: ('activate' | 'suspend' | 'terminate')[] = a.status === 'pending' && app?.status === 'approved' ? ['activate'] : a.status === 'active' ? ['suspend', 'terminate'] : a.status === 'suspended' ? ['activate', 'terminate'] : [];
  const LABEL: Record<string, string> = { mark_under_review: 'Mark under review', approve: 'Approve application', reject: 'Reject application', request_information: 'Request information', activate: 'Activate organization', suspend: 'Suspend organization', terminate: 'Terminate organization' };
  const actions: MenuItem[] = [...appActions, ...lifecycle].map((k) => ({ label: LABEL[k], icon: k === 'reject' || k === 'suspend' || k === 'terminate' ? 'x-circle' : 'badge-check', danger: k === 'reject' || k === 'suspend' || k === 'terminate', onSelect: () => setDialog(k as OrgDialog) }));

  return (
    <>
      <AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }}
        title={<span className="flex items-center gap-3"><OrgLogo o={{ initials: a.name.slice(0, 2).toUpperCase(), tone: 'bg-brand-dark text-white' }} size={44} />{a.name}</span>}
        meta={<OrgBadge s={ACADEMY_LABEL[a.status]} />} description={<IdText>{a.id}</IdText>}
        actions={actions.length > 0 ? <Menu items={actions} trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Actions</Button>} /> : undefined} />
      {a.status === 'pending' && app && app.status !== 'approved' && <div className="mb-4"><Alert tone="warning" title="Application awaiting review" action={<Button size="sm" variant="outline" onClick={() => setTab('application')}>Review</Button>}>Submitted {fmtDate(app.submittedAt)}. No Academy permissions are active until approved and activated.</Alert></div>}
      {a.status === 'suspended' && <div className="mb-4"><Alert tone="error" title="Organization suspended">Members can’t open this workspace.</Alert></div>}
      <TabStrip label="Organization details" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'building' }, { value: 'members', label: 'Members', icon: 'users', count: members?.length ?? 0 }, { value: 'application', label: 'Application', icon: 'badge-check' }, { value: 'activity', label: 'Activity', icon: 'clock' }]} />
      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Panel title="Organization profile"><DL rows={[['Name', a.name], ['Type', a.academyType ?? '—'], ['Website', a.website ?? '—'], ['Country', a.country ?? '—'], ['Status', <OrgBadge s={ACADEMY_LABEL[a.status]} />], ['Organization ID', <span className="font-mono text-[13px]">{a.id}</span>], ['Registered', fmtDate(a.createdAt)]]} /></Panel>
            <Panel title="Primary contact"><DL cols={1} rows={[['Name', a.primaryContactName ?? '—'], ['Email', a.contactEmail ?? '—'], ['Phone', a.contactPhone ?? '—']]} /></Panel>
          </div>
        )}
        {tab === 'members' && (
          <Panel pad={false} title="Members" actions={<span className="text-[12px] text-ink-3">Active memberships</span>}>
            {!members?.length ? <EmptyState compact icon="users" title="No members yet" /> : (
              <ul className="divide-y divide-line">{members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3"><button onClick={() => go({ name: 'user', id: m.id })} className={cx('flex min-w-0 flex-1 items-center gap-2.5 text-start cursor-pointer', focusRing)}><Avatar name={nameOf(m)} size={30} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium hover:text-brand-dark hover:underline">{nameOf(m)}</span><span className="block truncate text-[12px] text-ink-3">{m.email}</span></span></button><AccountBadge s={MEMBER_STATUS_LABEL[m.status]} /></li>
              ))}</ul>
            )}
          </Panel>
        )}
        {tab === 'application' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {!app ? <Panel><EmptyState compact icon="badge-check" title="No application on record" /></Panel> : (
              <Panel title="Academy application" actions={<Badge tone={app.status === 'approved' ? 'success' : app.status === 'rejected' ? 'error' : 'warning'} dot>{actionLabel(app.status)}</Badge>}>
                <DL rows={[['Applicant contact', app.contactName ?? '—'], ['Contact email', app.contactEmail ?? '—'], ['Submitted', fmtDate(app.submittedAt)], ['Decided', fmtDate(app.decidedAt)], ['Decision reason', app.decisionReason ?? '—']]} />
                {app.documents.length > 0 && <><h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-ink-3">Documents</h3><ul className="mt-2 space-y-2">{app.documents.map((d) => <li key={d.id} className="flex items-center gap-3 rounded-control border border-line p-3 text-[14px]"><Icon name="file" size={16} className="text-ink-3" />{d.name}</li>)}</ul></>}
              </Panel>
            )}
            <aside className="space-y-3">{appActions.length > 0 && <Panel title="Decision needed"><div className="flex flex-col gap-2">{appActions.map((k) => <Button key={k} variant={k === 'approve' ? 'primary' : k === 'reject' ? 'outline' : 'outline'} onClick={() => setDialog(k as OrgDialog)}>{LABEL[k]}</Button>)}</div></Panel>}</aside>
          </div>
        )}
        {tab === 'activity' && (
          <Panel title="Organization activity">
            {!history?.auditEntries.length && !history?.applicationEvents.length ? <EmptyState compact icon="clock" title="No activity recorded yet" /> : (
              <ul className="divide-y divide-line -m-5">
                {[...(history?.applicationEvents ?? []).map((e) => ({ id: e.id, text: `Application ${actionLabel(e.kind)}${e.text ? ` — “${e.text}”` : ''}`, at: e.at })), ...(history?.auditEntries ?? []).map((e) => ({ id: e.id, text: actionLabel(e.action), at: e.createdAt }))].sort((x, y) => (x.at < y.at ? 1 : -1)).map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-5 py-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-3"><Icon name="activity" size={14} /></span><span className="min-w-0 flex-1 text-[13px]">{e.text}</span><span className="shrink-0 text-[11px] text-ink-3">{fmtDateTime(e.at)}</span></li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
      {dialog && token && <OrgActionDialog kind={dialog} org={a} type="Academy" token={token} onDone={load} onClose={() => setDialog(null)} />}
    </>
  );
}

function CorporateDetailPage({ id, tab, dialog: d0 }: { id: string; tab: OrgTab; dialog?: OrgDialog }) {
  const { go } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token;
  const [c, setC] = useState<Corporate | null>(null);
  const [history, setHistory] = useState<AuditEntry[] | null>(null);
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialog, setDialog] = useState<OrgDialog | null>(d0 ?? null);

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const [detail, hist, mem] = await Promise.all([
        apiGet<Corporate>(`/platform-admin/corporate/${id}`, token),
        apiGet<AuditEntry[]>(`/platform-admin/corporate/${id}/history`, token),
        apiGet<Paginated<MemberRow>>(`/platform-admin/users?corporateId=${id}&pageSize=100`, token),
      ]);
      setC(detail); setHistory(hist); setMembers(mem.data); setState('ready');
    } catch {
      setState('error');
    }
  }, [token, id]);
  useEffect(() => { load(); }, [load]);

  if (state === 'error') return <><AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Corporate" /><LoadError what="this organization" onRetry={load} /></>;
  if (state === 'loading' || !c) return <><AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Corporate" /><TableSkeleton rows={4} /></>;

  const setTab = (t: OrgTab) => go({ name: 'org', id, type: 'Corporate', tab: t });
  const lifecycle: ('approve' | 'activate' | 'suspend' | 'reactivate' | 'terminate')[] = c.status === 'pending_approval' ? ['approve'] : c.status === 'active' ? ['suspend', 'terminate'] : c.status === 'suspended' ? ['reactivate', 'terminate'] : c.status === 'inactive' ? ['activate', 'terminate'] : [];
  const LABEL: Record<string, string> = { approve: 'Approve organization', activate: 'Activate organization', suspend: 'Suspend organization', reactivate: 'Reactivate organization', terminate: 'Terminate organization' };
  const actions: MenuItem[] = lifecycle.map((k) => ({ label: LABEL[k], icon: k === 'suspend' || k === 'terminate' ? 'x-circle' : 'badge-check', danger: k === 'suspend' || k === 'terminate', onSelect: () => setDialog(k) }));

  return (
    <>
      <AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }}
        title={<span className="flex items-center gap-3"><OrgLogo o={{ initials: c.legalName.slice(0, 2).toUpperCase(), tone: 'bg-info-700 text-white' }} size={44} />{c.legalName}</span>}
        meta={<OrgBadge s={CORP_LABEL[c.status]} />} description={<span className="flex flex-wrap items-center gap-x-3"><IdText>{c.id}</IdText><span>Code {c.code}</span></span>}
        actions={actions.length > 0 ? <Menu items={actions} trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Actions</Button>} /> : undefined} />
      {c.status === 'pending_approval' && <div className="mb-4"><Alert tone="warning" title="Awaiting approval" action={<Button size="sm" variant="outline" onClick={() => setDialog('approve')}>Approve</Button>}>Registered {fmtDate(c.createdAt)}. No workspace access until approved.</Alert></div>}
      {c.status === 'suspended' && <div className="mb-4"><Alert tone="error" title="Organization suspended">Employees can’t open this workspace.</Alert></div>}
      <TabStrip label="Organization details" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'building' }, { value: 'members', label: 'Members', icon: 'users', count: members?.length ?? 0 }, { value: 'activity', label: 'Activity', icon: 'clock' }]} />
      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Panel title="Organization profile"><DL rows={[['Legal name', c.legalName], ['Display name', c.displayName ?? '—'], ['Code', c.code], ['Country', c.country ?? '—'], ['Organization size', c.organizationSize ?? '—'], ['Status', <OrgBadge s={CORP_LABEL[c.status]} />], ['Organization ID', <span className="font-mono text-[13px]">{c.id}</span>], ['Registered', fmtDate(c.createdAt)]]} /></Panel>
            <Panel title="Primary contact"><DL cols={1} rows={[['Email', c.contactEmail ?? '—'], ['Phone', c.contactPhone ?? '—']]} /></Panel>
          </div>
        )}
        {(tab === 'members' || tab === 'application') && (
          <Panel pad={false} title="Members" actions={<span className="text-[12px] text-ink-3">Active employees</span>}>
            {!members?.length ? <EmptyState compact icon="users" title="No members yet" /> : (
              <ul className="divide-y divide-line">{members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3"><button onClick={() => go({ name: 'user', id: m.id })} className={cx('flex min-w-0 flex-1 items-center gap-2.5 text-start cursor-pointer', focusRing)}><Avatar name={nameOf(m)} size={30} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium hover:text-brand-dark hover:underline">{nameOf(m)}</span><span className="block truncate text-[12px] text-ink-3">{m.email}</span></span></button><AccountBadge s={MEMBER_STATUS_LABEL[m.status]} /></li>
              ))}</ul>
            )}
          </Panel>
        )}
        {tab === 'activity' && (
          <Panel title="Organization activity">
            {!history?.length ? <EmptyState compact icon="clock" title="No activity recorded yet" /> : (
              <ul className="divide-y divide-line -m-5">{history.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-5 py-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-3"><Icon name="activity" size={14} /></span><span className="min-w-0 flex-1 text-[13px]">{actionLabel(e.action)}</span><span className="shrink-0 text-[11px] text-ink-3">{fmtDateTime(e.createdAt)}</span></li>
              ))}</ul>
            )}
          </Panel>
        )}
      </div>
      {dialog && token && <OrgActionDialog kind={dialog} org={c} type="Corporate" token={token} onDone={load} onClose={() => setDialog(null)} />}
    </>
  );
}

/* ================= register (create) ================= */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function CreateOrgPage({ step: s0 = 0 }: { step?: number }) {
  const { go, toast } = useAdmin();
  const { user } = useRealAuth();
  const token = user?.access_token;
  const [step, setStep] = useState(s0);
  const [max, setMax] = useState(s0);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [f, setF] = useState({ type: 'Academy' as 'Academy' | 'Corporate', name: '', code: '', country: '', website: '', contactName: '', contactEmail: '', contactPhone: '' });
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicant, setApplicant] = useState<FoundUser | null>(null);
  const [looking, setLooking] = useState(false);
  const errs = [{}, { name: f.name.trim().length < 2 ? 'Enter the organization name' : '', code: f.type === 'Corporate' && f.code.trim().length < 2 ? 'Enter a unique organization code' : '' }, { contactEmail: f.contactEmail && !EMAIL_RE.test(f.contactEmail) ? 'Enter a valid email address' : '' }, {}] as Record<string, string>[];
  const t = (k: string) => (touched && errs[step][k] ? errs[step][k] : undefined);
  const to = (i: number) => { setStep(i); setMax(Math.max(max, i)); setTouched(false); };
  const next = () => { if (Object.values(errs[step]).some(Boolean)) { setTouched(true); return; } to(step + 1); };
  const lookup = async () => {
    if (!token || !EMAIL_RE.test(applicantEmail)) return;
    setLooking(true);
    try {
      const res = await apiGet<{ data: FoundUser[] }>(`/platform-admin/users?q=${encodeURIComponent(applicantEmail.trim())}&pageSize=1`, token);
      setApplicant(res.data[0] ?? null);
    } finally {
      setLooking(false);
    }
  };
  const submit = async () => {
    if (!token) return;
    setBusy(true); setError('');
    try {
      if (f.type === 'Academy') {
        await apiPost('/platform-admin/academies', token, { name: f.name.trim(), contactName: f.contactName || undefined, contactEmail: f.contactEmail || undefined, contactPhone: f.contactPhone || undefined, country: f.country || undefined, website: f.website || undefined, applicantUserId: applicant?.id });
      } else {
        await apiPost('/platform-admin/corporate', token, { code: f.code.trim(), legalName: f.name.trim(), contactEmail: f.contactEmail || undefined, contactPhone: f.contactPhone || undefined, country: f.country || undefined, primaryAdminUserId: applicant?.id });
      }
      toast({ tone: 'success', title: 'Organization registered', body: applicant ? `${applicant.email} is linked as the applicant.` : 'No VCS account was linked yet — assign an owner once one exists.' });
      go({ name: 'orgs', filter: { type: f.type } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not register the organization.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Register organization" description="Creates a real Academy or Corporate workspace on the backend." />
      <div className="hidden sm:block"><Stepper steps={[{ label: 'Type' }, { label: 'Information' }, { label: 'Contact' }, { label: 'Review' }]} current={step} onStep={(i) => i <= max && to(i)} /></div>
      <section className="mt-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        {error && <div className="mb-4"><Alert tone="error" title="Couldn’t register">{error}</Alert></div>}
        {step === 0 && (
          <fieldset><legend className="text-h3 font-semibold">Organization type</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Organization type">
              {(['Academy', 'Corporate'] as const).map((v) => (
                <button key={v} role="radio" aria-checked={f.type === v} onClick={() => setF({ ...f, type: v })} className={cx('flex flex-col items-start gap-2 rounded-card border p-4 text-start cursor-pointer', focusRing, f.type === v ? 'border-brand bg-brand-50 ring-1 ring-brand/30' : 'border-line hover:border-line-strong')}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-control bg-surface text-brand-dark ring-1 ring-line"><Icon name={v === 'Academy' ? 'store' : 'briefcase'} size={20} /></span>
                  <span className="text-[15px] font-semibold">{v} organization</span>
                </button>))}
            </div>
          </fieldset>
        )}
        {step === 1 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><h2 className="text-h3 font-semibold sm:col-span-2">Organization information</h2>
            <Field label="Organization name" htmlFor="co-name" required error={t('name')}><TextInput id="co-name" value={f.name} invalid={!!t('name')} onChange={(x) => setF({ ...f, name: x.target.value })} /></Field>
            {f.type === 'Corporate' && <Field label="Organization code" htmlFor="co-code" required error={t('code')} hint="Unique — used as the Corporate account's own identifier."><TextInput id="co-code" value={f.code} invalid={!!t('code')} onChange={(x) => setF({ ...f, code: x.target.value })} /></Field>}
            <Field label="Website" htmlFor="co-web" optional><TextInput id="co-web" dir="ltr" placeholder="https://" value={f.website} onChange={(x) => setF({ ...f, website: x.target.value })} /></Field>
            <Field label="Country" htmlFor="co-country" optional><TextInput id="co-country" value={f.country} onChange={(x) => setF({ ...f, country: x.target.value })} /></Field>
          </div>
        )}
        {step === 2 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><h2 className="text-h3 font-semibold">Contact</h2><p className="mt-1 text-[14px] text-ink-3">Free-text contact details for now. Optionally link an existing VCS account as the applicant — they’re bootstrapped as owner once the organization is approved and activated.</p></div>
            {f.type === 'Academy' && <Field label="Contact name" htmlFor="co-cname" optional><TextInput id="co-cname" value={f.contactName} onChange={(x) => setF({ ...f, contactName: x.target.value })} /></Field>}
            <Field label="Contact email" htmlFor="co-cemail" optional error={t('contactEmail')}><TextInput id="co-cemail" type="email" value={f.contactEmail} invalid={!!t('contactEmail')} onChange={(x) => setF({ ...f, contactEmail: x.target.value })} /></Field>
            <Field label="Contact phone" htmlFor="co-cphone" optional><TextInput id="co-cphone" type="tel" dir="ltr" value={f.contactPhone} onChange={(x) => setF({ ...f, contactPhone: x.target.value })} /></Field>
            <div className="rounded-control border border-line bg-surface-2 p-4 sm:col-span-2">
              <Field label="Link an existing VCS account as applicant (optional)" htmlFor="co-applicant"><div className="flex gap-2"><TextInput id="co-applicant" type="email" placeholder="person@example.com" value={applicantEmail} onChange={(x) => { setApplicantEmail(x.target.value); setApplicant(null); }} /><Button type="button" variant="outline" loading={looking} onClick={lookup}>Look up</Button></div></Field>
              {applicant && <div className="mt-2 flex items-center gap-3 rounded-control border border-success/40 bg-success-50 p-3"><Avatar name={nameOf(applicant)} size={32} /><div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-ink">{nameOf(applicant)} <IdText>{applicant.id}</IdText></p><p className="text-[12px] text-success-700">Found — will be linked as applicant / primary admin.</p></div></div>}
              {!applicant && applicantEmail && !looking && <p className="mt-2 text-[12px] text-ink-3">No match looked up yet, or none found — the organization is created without an owner until one is assigned later.</p>}
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-4"><h2 className="text-h3 font-semibold">Review and register</h2>
            <DL rows={[['Type', f.type], ['Name', f.name], ...(f.type === 'Corporate' ? [['Code', f.code] as [string, string]] : []), ['Website', f.website || '—'], ['Country', f.country || '—'], ['Contact email', f.contactEmail || '—'], ['Contact phone', f.contactPhone || '—'], ['Applicant account', applicant ? `${nameOf(applicant)} (${applicant.id})` : 'None — can be assigned later']]} />
            <Alert tone="info" title="What happens next">{f.type === 'Academy' ? 'The academy is created as Pending, with its application pending review. Approve and activate it from its Application tab.' : 'The corporate workspace is created as Pending. Approve it to make it Active.'}</Alert>
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
          {step > 0 ? <Button variant="outline" leftIcon="arrow-left" onClick={() => to(step - 1)}>Back</Button> : <Button variant="ghost" onClick={() => go({ name: 'orgs' })}>Cancel</Button>}
          <span className="sm:ms-auto" />
          {step < 3 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} leftIcon="check" onClick={submit}>{busy ? 'Registering…' : 'Register organization'}</Button>}
        </div>
      </section>
    </>
  );
}
