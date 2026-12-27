/* VCS · User Management — real backend only.
   Every person on VCS has one global Keycloak identity (GET/PATCH
   /platform-admin/users...; backend/src/modules/platform-administration).
   VCS never creates or deletes an account here — an account is provisioned
   automatically the first time someone signs in through Keycloak, and its
   email is owned by the identity provider, so it isn't editable from this
   screen. That is also why there is no "Create user" or "Import users" page:
   the backend has no admin-initiated account-creation endpoint to call. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, TextInput, cx, focusRing, type MenuItem } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiGet, apiPatch, apiPost } from '@/services/auth/apiClient';
import { AccountBadge, ActivityList, AdminHeader, ConfirmDialog, DL, IdText, LoadError, NoResults, Panel, StatStrip, TabStrip, TableSkeleton, VerifiedBadge, useAdmin, type UserDialog, type UserFilters, type UserTab } from '@/features/admin/core/kit';
import type { AccountStatus } from '@/types/admin';

/* ---------------- real shapes & formatting (not the demo seed data) ---------------- */
type ApiStatus = 'active' | 'pending' | 'suspended' | 'inactive';
const STATUS_LABEL: Record<ApiStatus, AccountStatus> = { active: 'Active', pending: 'Pending', suspended: 'Suspended', inactive: 'Inactive' };
const STATUS_API: Record<AccountStatus, ApiStatus> = { Active: 'active', Pending: 'pending', Suspended: 'suspended', Inactive: 'inactive' };
const STATUSES: AccountStatus[] = ['Active', 'Pending', 'Suspended', 'Inactive'];
type UserRow = { id: string; email: string; firstName: string | null; lastName: string | null; displayName: string | null; status: ApiStatus; lastLoginAt: string | null; createdAt: string };
type UserDetail = UserRow & { profileImageUrl: string | null; emailVerifiedAt: string | null; updatedAt: string };
type Paginated<T> = { data: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } };
type OverviewUsers = { total: number; active: number; inactive: number; suspended: number; pending: number; recentlyRegistered: number };
type Membership = { academyMembers: { id: string; status: string; invitationStatus: string; joinedAt: string | null; title: string | null; academy: { id: string; name: string; status: string } }[]; corporateEmployees: { id: string; status: string; invitationStatus: string; joinedAt: string | null; title: string | null; corporate: { id: string; legalName: string; status: string } }[] };
type Role = { id: string; roleId: string; roleName: string; scope: 'platform' | 'academy' | 'corporate'; academyId: string | null; corporateId: string | null };
type AuditEntry = { id: string; action: string; targetType: string | null; targetId: string | null; createdAt: string; actorUserId: string | null; metadata: unknown };

const nameOf = (u: { firstName: string | null; lastName: string | null; displayName: string | null; email: string }) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Never');
const fmtDateTime = (iso: string | null) => (iso ? `${fmtDate(iso)} · ${new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : 'Never');
const relDate = (iso: string | null) => {
  if (!iso) return 'Never';
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 30 ? `${days} days ago` : fmtDate(iso);
};
const actionLabel = (action: string) => action.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const EMPTY_UF: UserFilters = { q: '', status: [], registered: 'any' };

/* Real transitions UsersService.setStatus allows, by current status (backend/src/modules/identity/users.service.ts). */
const STATUS_ACTIONS: Record<ApiStatus, { action: 'activate' | 'deactivate' | 'suspend' | 'reactivate'; label: string; icon: IconName; danger?: boolean }[]> = {
  active: [{ action: 'deactivate', label: 'Deactivate account', icon: 'x-circle' }, { action: 'suspend', label: 'Suspend account', icon: 'lock', danger: true }],
  inactive: [{ action: 'activate', label: 'Activate account', icon: 'check-circle' }, { action: 'suspend', label: 'Suspend account', icon: 'lock', danger: true }],
  pending: [{ action: 'suspend', label: 'Suspend account', icon: 'lock', danger: true }],
  suspended: [{ action: 'reactivate', label: 'Reactivate account', icon: 'refresh' }],
};
const DIALOG_COPY: Record<'activate' | 'deactivate' | 'suspend' | 'reactivate', { title: (n: number) => string; icon: IconName; tone: 'error' | 'warning' | 'success' | 'info'; destructive?: boolean; confirmLabel: (n: number) => string; consequences: string[] }> = {
  activate: { title: () => 'Activate account?', icon: 'check-circle', tone: 'success', confirmLabel: () => 'Activate account', consequences: ['The account can sign in again.'] },
  deactivate: { title: () => 'Deactivate account?', icon: 'x-circle', tone: 'warning', confirmLabel: () => 'Deactivate account', consequences: ['The person can’t sign in; the account is marked Inactive.', 'Purchases, exam attempts, certificates and audit history are kept.', 'An administrator can activate the account again later.'] },
  suspend: { title: (n) => (n > 1 ? `Suspend ${n} accounts?` : 'Suspend account?'), icon: 'lock', tone: 'error', destructive: true, confirmLabel: (n) => (n > 1 ? `Suspend ${n} accounts` : 'Suspend account'), consequences: ['They can’t sign in to VCS or any organization workspace until reactivated.', 'Organization memberships, purchases and exam history are kept unchanged.'] },
  reactivate: { title: () => 'Reactivate account?', icon: 'refresh', tone: 'success', confirmLabel: () => 'Reactivate account', consequences: ['Sign-in is restored immediately.', 'Organization access still depends on each membership’s own status.'] },
};

function StatusActionDialog({ action, users, token, onDone, onClose }: { action: 'activate' | 'deactivate' | 'suspend' | 'reactivate'; users: UserRow[]; token: string; onDone: () => void; onClose: () => void }) {
  const { toast } = useAdmin();
  const copy = DIALOG_COPY[action];
  const who = users.length === 1 ? <b className="font-semibold text-ink">{nameOf(users[0])}</b> : <b className="font-semibold text-ink">{users.length} selected users</b>;
  const run = async (reason: string) => {
    await Promise.all(users.map((u) => apiPost(`/platform-admin/users/${u.id}/${action}`, token, reason ? { reason } : {})));
    toast({ tone: 'success', title: users.length > 1 ? `${users.length} accounts updated` : 'Account updated', body: 'Saved to the real account record.' });
    onDone();
    onClose();
  };
  return (
    <ConfirmDialog open onClose={onClose} title={copy.title(users.length)} icon={copy.icon} tone={copy.tone} destructive={copy.destructive} confirmLabel={copy.confirmLabel(users.length)}
      reason="optional" reasonLabel="Reason (recorded in the audit log)" body={<>You’re about to {action} {who}.</>} consequences={copy.consequences} onConfirm={run} />
  );
}

/* ================= list ================= */
export function UsersPage({ filter, select, bulk }: { filter?: Partial<UserFilters>; select?: string[]; bulk?: 'suspend' }) {
  const { go } = useAdmin();
  const { user, me } = useRealAuth();
  const token = user?.access_token;
  const [f, setF] = useState<UserFilters>({ ...EMPTY_UF, ...filter });
  const [showFilters, setShowFilters] = useState(!!filter && Object.keys(filter).some((k) => k !== 'q'));
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(select ?? []);
  const [result, setResult] = useState<Paginated<UserRow> | null>(null);
  const [overview, setOverview] = useState<OverviewUsers | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialog, setDialog] = useState<{ action: 'activate' | 'deactivate' | 'suspend' | 'reactivate'; ids: string[] } | null>(bulk ? { action: bulk, ids: select ?? [] } : null);

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(size) });
      if (f.q.trim()) params.set('q', f.q.trim());
      if (f.status.length === 1) params.set('status', STATUS_API[f.status[0]]);
      if (f.registered !== 'any') params.set('registeredFrom', new Date(Date.now() - Number(f.registered) * 86400000).toISOString());
      const [res, ov] = await Promise.all([
        apiGet<Paginated<UserRow>>(`/platform-admin/users?${params}`, token),
        apiGet<{ users: OverviewUsers }>('/platform-admin/dashboard/overview', token),
      ]);
      setResult(res);
      setOverview(ov.users);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [token, page, size, f.q, f.status, f.registered]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [f.q, f.status, f.registered, size]);

  const rows = result?.data ?? [];
  const allOn = rows.length > 0 && rows.every((u) => sel.includes(u.id));
  const someOn = rows.some((u) => sel.includes(u.id));
  const toggleStatus = (s: AccountStatus) => setF({ ...f, status: f.status.length === 1 && f.status[0] === s ? [] : [s] });
  const filterCount = f.status.length + (f.registered !== 'any' ? 1 : 0);

  if (state === 'error' && !result) return <><AdminHeader title="User Management" /><LoadError what="users" onRetry={load} /></>;
  const isInitialLoading = state === 'loading' && !result;

  return (
    <>
      <AdminHeader title="User Management" description="Every person on VCS has one global account, synchronized from Keycloak. Organization memberships and roles are attached to that account." />

      {state === 'error' && result && <div className="mb-4"><Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={load}>Retry</Button>}>Showing the last page loaded successfully.</Alert></div>}

      <StatStrip loading={isInitialLoading} items={[
        { label: 'Total users', value: overview?.total ?? 0, icon: 'users', onClick: () => setF(EMPTY_UF), active: !filterCount && !f.q },
        { label: 'Active', value: overview?.active ?? 0, icon: 'check-circle', tone: 'bg-success-50 text-success-700', onClick: () => toggleStatus('Active'), active: f.status.join() === 'Active' },
        { label: 'Pending', value: overview?.pending ?? 0, icon: 'mail', tone: 'bg-warning-50 text-warning-700', onClick: () => toggleStatus('Pending'), active: f.status.join() === 'Pending' },
        { label: 'Suspended', value: overview?.suspended ?? 0, icon: 'lock', tone: 'bg-error-50 text-error-700', onClick: () => toggleStatus('Suspended'), active: f.status.join() === 'Suspended' },
        { label: 'Inactive', value: overview?.inactive ?? 0, icon: 'minus', tone: 'bg-surface-2 text-ink-2', onClick: () => toggleStatus('Inactive'), active: f.status.join() === 'Inactive' },
      ]} />

      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search name, email or user ID" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button variant={showFilters ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters{filterCount > 0 && <Badge tone="brand" className="ms-1">{filterCount}</Badge>}</Button>
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <fieldset><legend className="mb-1.5 text-[13px] font-medium text-ink">Account status</legend>
              <div className="flex flex-wrap gap-1.5">{STATUSES.map((s) => { const on = f.status.includes(s); return (
                <button key={s} type="button" aria-pressed={on} onClick={() => toggleStatus(s)} className={cx('inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium cursor-pointer', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}>{on && <Icon name="check" size={12} strokeWidth={2.5} />}{s}</button>
              ); })}</div>
            </fieldset>
            <Field label="Registration date" htmlFor="f-reg"><Select id="f-reg" value={f.registered} onChange={(registered) => setF({ ...f, registered })} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '365', label: 'Last 12 months' }]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!filterCount} onClick={() => setF({ ...EMPTY_UF, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk actions">
            <p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p>
            <Button size="sm" variant="outline" leftIcon="lock" onClick={() => setDialog({ action: 'suspend', ids: sel })}>Suspend</Button>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear selection</Button>
          </div>
        )}

        {isInitialLoading ? <TableSkeleton />
          : !rows.length ? (f.q || filterCount ? <NoResults q={f.q} filtered={filterCount > 0} onClear={() => setF(filterCount ? { ...EMPTY_UF, q: f.q } : { ...f, q: '' })} /> : <EmptyState icon="users" title="No users yet" body="People appear here as soon as they sign in through Keycloak for the first time." />)
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[800px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && someOn} onChange={() => setSel(allOn ? sel.filter((id) => !rows.some((u) => u.id === id)) : [...new Set([...sel, ...rows.map((u) => u.id)])])} label={<span className="sr-only">Select all on this page</span>} /></th>
                  {['User', 'Email', 'Status', 'Registered', 'Last login'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}<th className="w-12"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((u) => { const on = sel.includes(u.id); const self = u.id === me?.id; return (
                    <tr key={u.id} className={cx('transition-colors', on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                      <td className="px-3 py-2.5"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} label={<span className="sr-only">Select {nameOf(u)}</span>} /></td>
                      <td className="px-3 py-2.5"><button onClick={() => go({ name: 'user', id: u.id })} className={cx('flex items-center gap-2.5 text-start cursor-pointer group', focusRing)}><Avatar name={nameOf(u)} size={32} /><span className="min-w-0"><span className="block whitespace-nowrap text-[14px] font-medium text-ink group-hover:text-brand-dark group-hover:underline">{nameOf(u)}{self && <Badge tone="brand" className="ms-1.5">You</Badge>}</span><IdText>{u.id}</IdText></span></button></td>
                      <td title={u.email} className="max-w-[200px] truncate px-3 text-[13px] text-ink-2">{u.email}</td>
                      <td className="px-3"><AccountBadge s={STATUS_LABEL[u.status]} /></td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-2">{fmtDate(u.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{relDate(u.lastLoginAt)}</td>
                      <td className="px-2 text-end">
                        <Menu items={[{ label: 'View details', icon: 'eye', onSelect: () => go({ name: 'user', id: u.id }) }, { label: '', divider: true },
                          ...STATUS_ACTIONS[u.status].map((a): MenuItem => ({ label: a.label, icon: a.icon, danger: a.danger, disabled: self, onSelect: () => setDialog({ action: a.action, ids: [u.id] }) }))]}
                          trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${nameOf(u)}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} />
                      </td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {rows.map((u) => { const on = sel.includes(u.id); return (
                <li key={u.id} className={cx('flex gap-3 p-3', on && 'bg-brand-50/60')}>
                  <Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} label={<span className="sr-only">Select {nameOf(u)}</span>} />
                  <button onClick={() => go({ name: 'user', id: u.id })} className={cx('min-w-0 flex-1 text-start cursor-pointer', focusRing)}>
                    <span className="flex items-center gap-2"><Avatar name={nameOf(u)} size={28} /><span className="truncate text-[14px] font-semibold">{nameOf(u)}</span></span>
                    <span className="mt-1 block truncate text-[12px] text-ink-3">{u.email}</span>
                    <span className="mt-2 flex flex-wrap items-center gap-2"><AccountBadge s={STATUS_LABEL[u.status]} /></span>
                  </button>
                </li>); })}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={result?.pagination.totalPages ?? 1} onPage={setPage} total={result?.pagination.total ?? 0} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      <p className="mt-3 text-[12px] text-ink-3">Live data · {result?.pagination.total.toLocaleString() ?? 0} accounts. Status changes apply to the real account immediately.</p>
      {dialog && token && <StatusActionDialog action={dialog.action} users={rows.filter((u) => dialog.ids.includes(u.id))} token={token} onDone={load} onClose={() => { setDialog(null); setSel([]); }} />}
    </>
  );
}

/* ================= details ================= */
export function UserDetailPage({ id, tab = 'overview', dialog: d0 }: { id: string; tab?: UserTab; dialog?: UserDialog }) {
  const { go, toast } = useAdmin();
  const { user, me } = useRealAuth();
  const token = user?.access_token;
  const [u, setU] = useState<UserDetail | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [history, setHistory] = useState<AuditEntry[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dialog, setDialog] = useState<UserDialog | null>(d0 ?? null);

  const load = useCallback(async () => {
    if (!token) return;
    setState('loading');
    try {
      const [detail, mem, rl, act] = await Promise.all([
        apiGet<UserDetail>(`/platform-admin/users/${id}`, token),
        apiGet<Membership>(`/platform-admin/users/${id}/memberships`, token),
        apiGet<Role[]>(`/platform-admin/users/${id}/roles`, token),
        apiGet<AuditEntry[]>(`/platform-admin/users/${id}/activity?take=30`, token),
      ]);
      setU(detail); setMembership(mem); setRoles(rl); setHistory(act); setState('ready');
    } catch {
      setState('error');
    }
  }, [token, id]);
  useEffect(() => { load(); }, [load]);

  if (state === 'error') return <><AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }} title="User" /><LoadError what="this user" onRetry={load} /></>;
  if (state === 'loading' || !u) return <><AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }} title="User" /><TableSkeleton rows={4} /></>;

  const self = u.id === me?.id;
  const setTab = (t: UserTab) => go({ name: 'user', id, tab: t });
  const memberCount = (membership?.academyMembers.length ?? 0) + (membership?.corporateEmployees.length ?? 0);
  const tabs: { value: UserTab; label: string; icon: IconName; count?: number }[] = [
    { value: 'overview', label: 'Overview', icon: 'user' }, { value: 'access', label: 'Organizations & roles', icon: 'building', count: memberCount + (roles?.length ?? 0) },
    { value: 'activity', label: 'Activity history', icon: 'clock' }, { value: 'security', label: 'Account security', icon: 'shield' },
  ];
  const more: MenuItem[] = STATUS_ACTIONS[u.status].map((a) => ({ label: a.label, icon: a.icon, danger: a.danger, disabled: self, onSelect: () => setDialog(a.action) }));

  return (
    <>
      <AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }}
        title={<span className="flex items-center gap-3"><Avatar name={nameOf(u)} size={44} />{nameOf(u)}</span>}
        meta={<AccountBadge s={STATUS_LABEL[u.status]} />}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><IdText>{u.id}</IdText><span>{u.email}</span>{self && <Badge tone="brand">This is you</Badge>}</span>}
        actions={<><Button variant="outline" leftIcon="edit" onClick={() => setDialog('edit')}>Edit user</Button>{more.length > 0 && <Menu items={more} trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Account actions</Button>} />}</>} />
      {u.status === 'suspended' && <div className="mb-4"><Alert tone="error" title="This account is suspended">The person can’t sign in anywhere on VCS. Their organization memberships keep their own status.</Alert></div>}
      <TabStrip label="User details" tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
            <Panel><div className="flex flex-col items-center text-center"><Avatar name={nameOf(u)} size={96} /><p className="mt-3 text-h3 font-semibold">{nameOf(u)}</p><div className="mt-3"><AccountBadge s={STATUS_LABEL[u.status]} /></div></div></Panel>
            <Panel title="Global account" actions={<span className="text-[12px] text-ink-3">Synchronized from Keycloak</span>}>
              <DL rows={[['Full name', nameOf(u)], ['Email', u.email], ['User ID', <span className="inline-flex items-center gap-1.5 font-mono text-[13px]">{u.id}<Icon name="lock" size={12} className="text-ink-3" /></span>], ['Account status', <AccountBadge s={STATUS_LABEL[u.status]} />], ['Email verification', <VerifiedBadge v={!!u.emailVerifiedAt} />], ['Registered', fmtDate(u.createdAt)], ['Last login', fmtDateTime(u.lastLoginAt)], ['Last updated', fmtDateTime(u.updatedAt)]]} />
            </Panel>
          </div>
        )}
        {tab === 'access' && (
          <div className="space-y-5">
            <Panel pad={false} title="Organization memberships" actions={<span className="text-[12px] text-ink-3">{memberCount} total</span>}>
              {!memberCount ? <EmptyState compact icon="building" title="No organization memberships" body="This account isn’t a member of any Academy or Corporate workspace." /> : (
                <ul className="divide-y divide-line">
                  {membership!.academyMembers.map((m) => (
                    <li key={m.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1"><button onClick={() => go({ name: 'org', id: m.academy.id, type: 'Academy' })} className={cx('text-[14px] font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{m.academy.name}</button>
                        <p className="text-[13px] text-ink-3">Academy · {m.title ?? 'Member'} · Joined {fmtDate(m.joinedAt)}</p></div>
                      <Badge tone={m.status === 'active' ? 'success' : 'neutral'} dot>{m.status}</Badge>
                    </li>))}
                  {membership!.corporateEmployees.map((m) => (
                    <li key={m.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1"><button onClick={() => go({ name: 'org', id: m.corporate.id, type: 'Corporate' })} className={cx('text-[14px] font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{m.corporate.legalName}</button>
                        <p className="text-[13px] text-ink-3">Corporate · {m.title ?? 'Employee'} · Joined {fmtDate(m.joinedAt)}</p></div>
                      <Badge tone={m.status === 'active' ? 'success' : 'neutral'} dot>{m.status}</Badge>
                    </li>))}
                </ul>
              )}
            </Panel>
            <Panel pad={false} title="Assigned roles" actions={<span className="text-[12px] text-ink-3">{roles?.length ?? 0} total</span>}>
              {!roles?.length ? <EmptyState compact icon="shield" title="No roles assigned" /> : (
                <ul className="divide-y divide-line">{roles.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3"><Icon name="shield" size={15} className="text-ink-3" /><span className="text-[14px] font-medium">{r.roleName}</span><Badge tone="neutral">{r.scope}</Badge>{(r.academyId || r.corporateId) && <span className="text-[12px] text-ink-3">{r.academyId ? `Academy ${r.academyId}` : `Corporate ${r.corporateId}`}</span>}</li>
                ))}</ul>
              )}
            </Panel>
          </div>
        )}
        {tab === 'activity' && <Panel title="Activity history" actions={<Badge tone="neutral">{history?.length ?? 0} events</Badge>}>
          {!history?.length ? <EmptyState compact icon="clock" title="No activity recorded yet" /> : (
            <ul className="divide-y divide-line -m-5">{history.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-5 py-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-3"><Icon name="activity" size={14} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium">{actionLabel(a.action)}</span>{a.targetType && <span className="text-[11px] text-ink-3">{a.targetType}{a.targetId ? ` · ${a.targetId}` : ''}</span>}</span>
                <span className="shrink-0 text-[11px] text-ink-3">{fmtDateTime(a.createdAt)}</span></li>
            ))}</ul>
          )}
          <p className="mt-2 text-[12px] text-ink-3">Read from the real audit log. History is read-only.</p></Panel>}
        {tab === 'security' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel title="Security status">
              <ul className="divide-y divide-line">
                <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0"><span className="w-44 text-[13px] text-ink-3">Email verification</span><span className="flex-1"><VerifiedBadge v={!!u.emailVerifiedAt} /></span></li>
                <li className="flex flex-wrap items-center gap-3 py-3"><span className="w-44 text-[13px] text-ink-3">Password</span><span className="flex-1 text-[13px] text-ink-2">Managed by Keycloak — not visible or settable here</span></li>
                <li className="flex flex-wrap items-center gap-3 py-3 last:pb-0"><span className="w-44 text-[13px] text-ink-3">Active sessions</span><span className="flex-1 text-[13px] text-ink-2">Tracked locally; revoking signs the account out everywhere on VCS</span><Button size="sm" variant="outline" disabled={self} onClick={() => setDialog('revoke-sessions')}>Revoke sessions</Button></li>
              </ul>
            </Panel>
            <Panel title="About this data"><p className="text-[13px] text-ink-2">VCS doesn’t store a password, MFA flag or lock state locally — Keycloak is the identity provider of record. Revoking sessions clears VCS’s own tracked sessions; it can’t force-expire a Keycloak token already issued (see the backend’s own note on <IdText>UsersAdminService.revokeSessions</IdText>). Suspending the account is the real, fully-enforced access cutoff.</p></Panel>
          </div>
        )}
      </div>
      {dialog === 'edit' && token && <EditUserModal u={u} token={token} onSaved={(nu) => setU({ ...u, ...nu })} onClose={() => setDialog(null)} />}
      {dialog === 'revoke-sessions' && token && (
        <ConfirmDialog open onClose={() => setDialog(null)} title="Revoke all sessions?" icon="shield" tone="warning" confirmLabel="Revoke sessions"
          body={<>Every session VCS has tracked for <b className="font-semibold text-ink">{nameOf(u)}</b> will be marked revoked.</>}
          consequences={['The person is signed out of VCS everywhere VCS can enforce it.', 'A Keycloak token already issued to them may remain valid until it expires — see “About this data”.']}
          onConfirm={async () => { await apiPost(`/platform-admin/users/${id}/revoke-sessions`, token, {}); toast({ tone: 'success', title: 'Sessions revoked' }); setDialog(null); }} />
      )}
      {dialog && dialog !== 'edit' && dialog !== 'revoke-sessions' && token && (
        <StatusActionDialog action={dialog} users={[u]} token={token} onDone={load} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

/* ================= edit ================= */
function EditUserModal({ u, token, onSaved, onClose }: { u: UserDetail; token: string; onSaved: (u: UserDetail) => void; onClose: () => void }) {
  const { toast } = useAdmin();
  const [f, setF] = useState({ firstName: u.firstName ?? '', lastName: u.lastName ?? '', displayName: u.displayName ?? '', profileImageUrl: u.profileImageUrl ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    try {
      const dto: Record<string, string> = {};
      if (f.firstName.trim()) dto.firstName = f.firstName.trim();
      if (f.lastName.trim()) dto.lastName = f.lastName.trim();
      if (f.displayName.trim()) dto.displayName = f.displayName.trim();
      if (f.profileImageUrl.trim()) dto.profileImageUrl = f.profileImageUrl.trim();
      const updated = await apiPatch<UserDetail>(`/platform-admin/users/${u.id}`, token, dto);
      onSaved(updated);
      toast({ tone: 'success', title: 'User updated', body: 'Saved to the real account record.' });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${nameOf(u)}`} description="Only locally-owned profile fields can be changed here." size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>Save changes</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><Alert tone="error" title="Couldn’t save">{error}</Alert></div>}
        <Field label="First name" htmlFor="eu-first"><TextInput id="eu-first" value={f.firstName} onChange={(x) => setF({ ...f, firstName: x.target.value })} /></Field>
        <Field label="Last name" htmlFor="eu-last"><TextInput id="eu-last" value={f.lastName} onChange={(x) => setF({ ...f, lastName: x.target.value })} /></Field>
        <Field label="Display name" htmlFor="eu-display" optional className="sm:col-span-2"><TextInput id="eu-display" value={f.displayName} onChange={(x) => setF({ ...f, displayName: x.target.value })} /></Field>
        <Field label="Profile image URL" htmlFor="eu-img" optional className="sm:col-span-2"><TextInput id="eu-img" dir="ltr" value={f.profileImageUrl} onChange={(x) => setF({ ...f, profileImageUrl: x.target.value })} /></Field>
        <div className="rounded-control border border-line bg-surface-2 p-3 text-[13px] sm:col-span-2"><p className="flex items-center gap-1.5 font-medium"><Icon name="lock" size={13} />Can’t be changed here</p><p className="mt-1 text-ink-3">Email <span className="font-mono">{u.email}</span> and account status are owned by Keycloak / the account-action buttons, not this form.</p></div>
      </div>
    </Modal>
  );
}
