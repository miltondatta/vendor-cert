/* VCS · User directory — every global account, from the backend only.
   Searching, filtering, sorting and paging all happen on the server.
   Administrators create platform staff only; everyone else signs up or is
   invited by an organization. */
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Pagination, SearchField, Select, cx, focusRing, type MenuItem } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { UnfinishedCreations } from '@/features/admin/core/createUser';
import { useCanManageRoles } from '@/features/admin/core/roleManager';
import { AdminHeader, IdText, LoadError, NoResults, StatStrip, TableSkeleton, useAdmin, type UserFilters, type UserStatusKey } from '@/features/admin/core/kit';
import { ACTIONS, AccountActionDialog, REGISTRATION_LABEL, STATUS, StatusBadge, nameOf, statusOf, type Paginated, type UserRow } from '@/features/admin/core/userActions';

type OverviewUsers = { total: number; active: number; inactive: number; suspended: number; pending: number; deleted: number };
type StatusAction = 'activate' | 'deactivate' | 'suspend' | 'reactivate';

export const EMPTY_UF: UserFilters = { q: '', status: '', registered: '', registrationType: '', platformRole: '', membership: '', organizationId: '', sort: 'createdAt:desc' };
const PLATFORM_ROLES = ['Super Admin', 'Platform Admin', 'Template Reviewer', 'Platform Support', 'Finance Administrator'];
const SORTS = [
  { value: 'createdAt:desc', label: 'Newest first' }, { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' }, { value: 'name:desc', label: 'Name Z–A' },
  { value: 'lastActivityAt:desc', label: 'Most recently active' }, { value: 'lastActivityAt:asc', label: 'Least recently active' },
];
/** The usual next steps per status. The profile page offers exactly what the backend allows. */
const NEXT: Record<UserStatusKey, StatusAction[]> = { active: ['deactivate', 'suspend'], inactive: ['activate', 'suspend'], pending: ['suspend'], suspended: ['reactivate'], deleted: [] };

function queryOf(f: UserFilters, q: string, page: number, size: number) {
  const [sort, order] = f.sort.split(':');
  const p = new URLSearchParams({ page: String(page), pageSize: String(size), sort, order });
  if (q.trim()) p.set('q', q.trim());
  if (f.status) p.set('status', f.status);
  if (f.registrationType) p.set('registrationType', f.registrationType);
  if (f.platformRole) p.set('platformRole', f.platformRole);
  if (f.membership && f.organizationId) p.set(f.membership === 'academy' ? 'academyId' : 'corporateId', f.organizationId);
  else if (f.membership) p.set('membership', f.membership);
  if (f.registered) {
    const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - Number(f.registered));
    p.set('registeredFrom', from.toISOString());
  }
  return p;
}

export function UsersPage({ filter, select, bulk }: { filter?: Partial<UserFilters>; select?: string[]; bulk?: 'suspend' }) {
  const { go } = useAdmin();
  const { me } = useRealAuth();
  const canManageRoles = useCanManageRoles();
  const [f, setF] = useState<UserFilters>({ ...EMPTY_UF, ...filter });
  const [q, setQ] = useState(f.q);
  const [showFilters, setShowFilters] = useState(!!filter && Object.keys(filter).some((k) => k !== 'q'));
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [sel, setSel] = useState<string[]>(select ?? []);
  const [dialog, setDialog] = useState<{ action: StatusAction; ids: string[] } | null>(bulk && select?.length ? { action: bulk, ids: select } : null);

  // Search once typing pauses.
  useEffect(() => { const t = setTimeout(() => setQ(f.q), 300); return () => clearTimeout(t); }, [f.q]);
  const list = useApi<Paginated<UserRow>>(`/platform-admin/users?${queryOf(f, q, page, size)}`);
  const overview = useApi<{ users: OverviewUsers }>('/platform-admin/dashboard/overview');
  const orgPath = f.membership === 'academy' ? '/platform-admin/academies' : f.membership === 'corporate' ? '/platform-admin/corporate' : null;
  const orgs = useApi<Paginated<{ id: string; name?: string; legalName?: string }>>(orgPath && `${orgPath}?pageSize=100`);

  // A selection only ever covers rows that are on screen.
  const change = (next: Partial<UserFilters>) => { setF({ ...f, ...next }); setPage(1); setSel([]); };
  const turn = (p: number) => { setPage(p); setSel([]); };
  const pickStatus = (s: UserStatusKey) => change({ status: f.status === s ? '' : s });
  const refresh = () => { void list.reload(); void overview.reload(); };

  const rows = list.data?.data ?? [];
  const total = list.data?.pagination.total ?? 0;
  const allOn = rows.length > 0 && rows.every((u) => sel.includes(u.id));
  const filterCount = [f.status, f.registered, f.registrationType, f.platformRole, f.membership].filter(Boolean).length;
  const clear = () => { change({ ...EMPTY_UF, q: f.q, sort: f.sort }); };
  const counts = overview.data?.users;
  const statusCard = (s: UserStatusKey, value: number | undefined, icon: 'check-circle' | 'mail' | 'lock' | 'minus' | 'trash', tone: string) =>
    ({ label: STATUS[s].label, value: value ?? 0, icon, tone, onClick: () => pickStatus(s), active: f.status === s });

  if (list.error && !list.data) return <><AdminHeader title="User Management" /><Alert tone="error" title="Reason">{list.error.message}</Alert><div className="mt-3"><LoadError what="users" onRetry={refresh} /></div></>;

  return (
    <>
      <AdminHeader title="User Management" description="Every person on VCS has one global account. Organization memberships and roles are attached to it."
        actions={canManageRoles && <><Button variant="outline" leftIcon="key" onClick={() => go({ name: 'ext', section: 'roles', view: 'assign' })}>Assign existing user</Button><Button leftIcon="plus" onClick={() => go({ name: 'user-new' })}>Create user</Button></>} />
      {canManageRoles && <UnfinishedCreations />}
      {list.error && <div className="mb-4"><Alert tone="warning" title="Couldn’t refresh" action={<Button size="sm" variant="outline" onClick={refresh}>Retry</Button>}>{list.error.message} Showing the last page that loaded.</Alert></div>}

      <StatStrip loading={!counts} items={[
        { label: 'All accounts', value: counts?.total ?? 0, icon: 'users', onClick: () => { change(EMPTY_UF); }, active: !filterCount && !f.q },
        statusCard('active', counts?.active, 'check-circle', 'bg-success-50 text-success-700'),
        statusCard('pending', counts?.pending, 'mail', 'bg-warning-50 text-warning-700'),
        statusCard('suspended', counts?.suspended, 'lock', 'bg-error-50 text-error-700'),
        statusCard('inactive', counts?.inactive, 'minus', 'bg-surface-2 text-ink-2'),
        statusCard('deleted', counts?.deleted, 'trash', 'bg-surface-2 text-ink-2'),
      ]} />

      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(value) => change({ q: value })} placeholder="Search name, email or user ID" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <div className="w-52"><label htmlFor="f-sort" className="sr-only">Sort users</label><Select id="f-sort" value={f.sort} onChange={(sort) => change({ sort })} options={SORTS} /></div>
            <Button variant={showFilters ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters{filterCount > 0 && <Badge tone="brand" className="ms-1">{filterCount}</Badge>}</Button>
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Account status" htmlFor="f-status"><Select id="f-status" value={f.status} onChange={(s) => change({ status: s as UserStatusKey | '' })} options={[{ value: '', label: 'Any except deleted' }, ...(Object.keys(STATUS) as UserStatusKey[]).map((value) => ({ value, label: STATUS[value].label }))]} /></Field>
            <Field label="Registration type" htmlFor="f-type"><Select id="f-type" value={f.registrationType} onChange={(registrationType) => change({ registrationType })} options={[{ value: '', label: 'Any type' }, ...Object.entries(REGISTRATION_LABEL).map(([value, label]) => ({ value, label }))]} /></Field>
            <Field label="Platform role" htmlFor="f-role"><Select id="f-role" value={f.platformRole} onChange={(platformRole) => change({ platformRole })} options={[{ value: '', label: 'Any or none' }, ...PLATFORM_ROLES.map((value) => ({ value, label: value }))]} /></Field>
            <Field label="Organization membership" htmlFor="f-member"><Select id="f-member" value={f.membership} onChange={(m) => change({ membership: m as UserFilters['membership'], organizationId: '' })} options={[{ value: '', label: 'Any or none' }, { value: 'academy', label: 'In an Academy' }, { value: 'corporate', label: 'In a Corporate organization' }, { value: 'none', label: 'In no organization' }]} /></Field>
            {orgPath && <Field label={f.membership === 'academy' ? 'Academy' : 'Corporate organization'} htmlFor="f-org" error={orgs.error ? 'The list couldn’t be loaded' : undefined}><Select id="f-org" value={f.organizationId} disabled={!orgs.data} onChange={(organizationId) => change({ organizationId })} options={[{ value: '', label: 'Any' }, ...(orgs.data?.data ?? []).map((o) => ({ value: o.id, label: o.name ?? o.legalName ?? o.id }))]} /></Field>}
            <Field label="Registration date" htmlFor="f-reg"><Select id="f-reg" value={f.registered} onChange={(registered) => change({ registered })} options={[{ value: '', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '365', label: 'Last 12 months' }]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!filterCount} onClick={clear}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk actions">
            <p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p>
            <Button size="sm" variant="outline" leftIcon="lock" onClick={() => setDialog({ action: 'suspend', ids: sel })}>Suspend</Button>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear selection</Button>
          </div>
        )}

        {!list.data ? <TableSkeleton />
          : !rows.length ? (f.q || filterCount ? <NoResults q={f.q} filtered={filterCount > 0} onClear={() => (filterCount ? clear() : change({ q: '' }))} /> : <EmptyState icon="users" title="No users yet" body="People appear here as soon as they sign in through Keycloak for the first time." />)
          : <div aria-busy={list.loading} className={cx(list.loading && 'opacity-60')}>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && sel.length > 0} onChange={() => setSel(allOn ? [] : rows.filter((u) => !u.deletedAt).map((u) => u.id))} label={<span className="sr-only">Select all on this page</span>} /></th>
                  {['User', 'Status', 'Platform roles', 'Organizations', 'Registered', 'Last activity'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}<th className="w-12"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((u) => { const on = sel.includes(u.id); const self = u.id === me?.id; return (
                    <tr key={u.id} className={cx('transition-colors', on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                      <td className="px-3 py-2.5"><Checkbox checked={on} disabled={!!u.deletedAt} onChange={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} label={<span className="sr-only">Select {nameOf(u)}</span>} /></td>
                      <td className="max-w-[300px] px-3 py-2.5"><button onClick={() => go({ name: 'user', id: u.id })} className={cx('flex w-full items-center gap-2.5 text-start cursor-pointer group', focusRing)}><Avatar name={nameOf(u)} size={32} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium text-ink group-hover:text-brand-dark group-hover:underline">{nameOf(u)}{self && <Badge tone="brand" className="ms-1.5">You</Badge>}</span><span title={u.email} className="block truncate text-[12px] text-ink-3">{u.email}</span><IdText>{u.id}</IdText></span></button></td>
                      <td className="px-3"><StatusBadge s={statusOf(u)} /></td>
                      <td className="px-3 text-[13px] text-ink-2">{u.platformRoles.join(', ') || <span className="text-ink-3">None</span>}</td>
                      <td className="max-w-[220px] px-3 text-[13px] text-ink-2"><Organizations u={u} /></td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-2"><span className="block">{new Date(u.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>{u.registrationType && <span className="text-[12px] text-ink-3">{REGISTRATION_LABEL[u.registrationType]}</span>}</td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{dateTime(u.lastActivityAt)}</td>
                      <td className="px-2 text-end">
                        <Menu items={[{ label: 'Open profile', icon: 'eye', onSelect: () => go({ name: 'user', id: u.id }) }, ...(self ? [] : NEXT[statusOf(u)].map((action): MenuItem => ({ label: ACTIONS[action].label, icon: ACTIONS[action].icon, danger: ACTIONS[action].danger, onSelect: () => setDialog({ action, ids: [u.id] }) })))]}
                          trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${nameOf(u)}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} />
                      </td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {rows.map((u) => (
                <li key={u.id}>
                  <button onClick={() => go({ name: 'user', id: u.id })} className={cx('w-full p-3 text-start cursor-pointer', focusRing)}>
                    <span className="flex items-center gap-2"><Avatar name={nameOf(u)} size={28} /><span className="truncate text-[14px] font-semibold">{nameOf(u)}</span><span className="ms-auto shrink-0"><StatusBadge s={statusOf(u)} /></span></span>
                    <span className="mt-1 block truncate text-[12px] text-ink-3">{u.email}</span>
                    <span className="mt-1 block text-[12px] text-ink-3">{[u.platformRoles.join(', '), u.organizations.map((o) => o.name).join(', ')].filter(Boolean).join(' · ') || 'No platform role or organization'}</span>
                  </button>
                </li>))}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={list.data.pagination.totalPages || 1} onPage={turn} total={total} pageSize={size} onPageSize={(n) => { setSize(n); turn(1); }} /></div>
          </div>}
      </section>
      {dialog && <AccountActionDialog action={dialog.action} users={rows.filter((u) => dialog.ids.includes(u.id))} onDone={refresh} onClose={() => { setDialog(null); setSel([]); }} />}
    </>
  );
}

function Organizations({ u }: { u: UserRow }) {
  if (!u.organizations.length) return <span className="text-ink-3">None</span>;
  const [first, ...rest] = u.organizations;
  return <span className="block truncate" title={u.organizations.map((o) => `${o.name} (${o.status})`).join(', ')}>{first.name}{first.status !== 'active' && <span className="text-ink-3"> ({first.status})</span>}{rest.length > 0 && <span className="text-ink-3"> +{rest.length}</span>}</span>;
}
