/* VCS · Role & Permission Management. Definitions and permissions come from
   the backend catalogue and are read-only; only assignments change. */
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Pagination, SearchField, Select, cx, focusRing } from '@/components/ui';
import { dateTime } from '@/services/auth/accountStatus';
import { useApi } from '@/services/auth/useApi';
import { AdminHeader, DL, LoadError, NoResults, Panel, TabStrip, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { KeycloakBadge, ProtectedBadge, RoleHistory, RoleManager } from '@/features/admin/core/roleManager';
import { CreateRoleModal, DeleteRoleDialog, EditRoleModal } from '@/features/admin/core/customRole';
import { PermissionPage, PermissionsView } from '@/features/admin/core/permissions';
import { StatusBadge, nameOf, statusOf, type Paginated, type Person, type UserRow } from '@/features/admin/core/userActions';

export type PlatformRole = {
  id: string; name: string; code: string | null; description: string | null; category: string | null; scope: 'platform' | 'candidate'; realmRole: string; inKeycloak: boolean | null;
  permissionCount: number; assignedUsers: number; system: boolean; active: boolean; protected: boolean; canAssign: boolean; canCreateWith: boolean;
};
export type RoleDetail = PlatformRole & { permissions: { id: string; label: string; category: string; description: string }[]; grantedBy: string[]; restrictions: string[] };
type RoleDefinitionEvent = { id: string; event: 'create' | 'update' | 'delete' | 'activate' | 'deactivate'; actor: Person | null; createdAt: string; reason: string | null };
const DEFINITION_EVENT: Record<RoleDefinitionEvent['event'], string> = { create: 'Created', update: 'Edited', delete: 'Deleted', activate: 'Activated', deactivate: 'Deactivated' };
type Holder = Person & { status: UserRow['status']; assignedAt: string | null; inKeycloak: boolean | null };
type Matrix = { categories: { name: string; permissions: { id: string; label: string; description: string }[] }[]; roles: { name: string; protected: boolean; permissions: string[] }[] };
type View = 'home' | 'permissions' | 'matrix' | 'assign' | 'history';

const TABS = [
  { value: 'home', label: 'Role directory', icon: 'shield' }, { value: 'permissions', label: 'Permission Management', icon: 'list' },
  { value: 'matrix', label: 'Permission matrix', icon: 'grid' },
  { value: 'assign', label: 'Assign roles', icon: 'users' }, { value: 'history', label: 'Assignment history', icon: 'clock' },
] as const;
const th = 'whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3';

export function RolesModule({ view = 'home', id, filter }: { view?: string; id?: string; filter?: Record<string, string> }) {
  const { go } = useAdmin();
  if (view === 'role' && id) return <RolePage id={id} />;
  if (view === 'permission' && id) return <PermissionPage id={id} />;
  const tab: View = TABS.some((t) => t.value === view) ? (view as View) : 'home';
  return (
    <>
      <AdminHeader title="Role & Permission Management" description="Who may do what on the platform: system roles and permissions are fixed, custom ones can be created and changed here." />
      <TabStrip label="Role and permission management" tabs={[...TABS]} value={tab} onChange={(v) => go({ name: 'ext', section: 'roles', view: v })} />
      <div className="mt-5">{tab === 'home' ? <Directory /> : tab === 'permissions' ? <PermissionsView /> : tab === 'matrix' ? <MatrixView /> : tab === 'assign' ? <AssignView id={id} q={filter?.q} /> : <HistoryView />}</div>
    </>
  );
}

function Directory() {
  const { go } = useAdmin();
  const roles = useApi<PlatformRole[]>('/platform-admin/platform-roles');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [creating, setCreating] = useState(false);
  if (!roles.data) return roles.error ? <LoadError what="the roles" onRetry={() => void roles.reload()} /> : <TableSkeleton />;
  const text = q.trim().toLowerCase();
  const rows = roles.data.filter((r) => (!category || r.category === category) && `${r.name} ${r.description ?? ''} ${r.realmRole}`.toLowerCase().includes(text));
  const categories = [...new Set(roles.data.flatMap((r) => r.category ?? []))];
  return (
    <>
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search roles" className="sm:max-w-sm sm:flex-1" />
          <div className="sm:w-52"><label htmlFor="r-cat" className="sr-only">Category</label><Select id="r-cat" value={category} onChange={setCategory} options={[{ value: '', label: 'All categories' }, ...categories.map((value) => ({ value, label: value }))]} /></div>
          <Button size="sm" leftIcon="plus" className="sm:ms-auto" onClick={() => setCreating(true)}>Create role</Button>
        </div>
        {!rows.length ? <NoResults q={q} filtered={!!category} onClear={() => { setQ(''); setCategory(''); }} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[860px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['Role', 'Category', 'Keycloak role', 'Permissions', 'Users in VCS'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line text-[13px] text-ink-2">{rows.map((r) => (
              <tr key={r.id} className={cx('hover:bg-surface-2', !r.active && 'opacity-60')}>
                <td className="max-w-[380px] px-4 py-3"><button onClick={() => go({ name: 'ext', section: 'roles', view: 'role', id: r.id })} className={cx('cursor-pointer text-start', focusRing)}><span className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink hover:text-brand-dark hover:underline">{r.name}{r.protected && <ProtectedBadge />}<Badge>{r.system ? 'System' : 'Custom'}</Badge>{!r.active && <Badge tone="neutral">Inactive</Badge>}</span><span className="mt-0.5 block text-ink-3">{r.description}</span></button></td>
                <td className="px-4">{r.category}</td>
                <td className="px-4"><span className="block font-mono text-[12px]">{r.realmRole}</span>{r.inKeycloak === false ? <span className="text-warning-700">Not found in Keycloak</span> : r.inKeycloak === null && <span className="text-ink-3">Not checked</span>}</td>
                <td className="px-4 tabular">{r.permissionCount}</td>
                <td className="px-4 tabular">{r.assignedUsers}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Panel>
      {creating && <CreateRoleModal open onClose={() => setCreating(false)} onCreated={(roleId) => { setCreating(false); void roles.reload(); go({ name: 'ext', section: 'roles', view: 'role', id: roleId }); }} />}
    </>
  );
}

function RolePage({ id }: { id: string }) {
  const { go } = useAdmin();
  const role = useApi<RoleDetail>(`/platform-admin/platform-roles/${id}`);
  const back = { label: 'Role directory', onClick: () => go({ name: 'ext', section: 'roles', view: 'home' }) };
  const r = role.data;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!r) return <><AdminHeader back={back} title="Role" />{role.error ? <LoadError what="this role" onRetry={() => void role.reload()} /> : <TableSkeleton rows={4} />}</>;
  const groups = [...new Set(r.permissions.map((p) => p.category))];
  return (
    <>
      <AdminHeader back={back} title={r.name} description={r.description}
        meta={<>{r.protected && <ProtectedBadge />}<Badge>{r.system ? 'System role' : 'Custom role'}</Badge>{!r.active && <Badge tone="neutral">Inactive</Badge>}</>}
        actions={<>
          {r.canAssign && <Button variant="outline" leftIcon="users" onClick={() => go({ name: 'ext', section: 'roles', view: 'assign' })}>Assign to someone</Button>}
          <Button variant="outline" leftIcon="edit" onClick={() => setEditing(true)}>{r.system ? 'Active status' : 'Edit role'}</Button>
          {!r.system && <Button variant="outline" leftIcon="trash" onClick={() => setDeleting(true)}>Delete</Button>}
        </>} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Holders id={id} />
          <Panel title={`Permissions (${r.permissionCount})`}>
            <div className="space-y-5">{groups.map((g) => (
              <section key={g}><h3 className="text-[13px] font-semibold text-ink">{g}</h3>
                <ul className="mt-1.5 space-y-1.5">{r.permissions.filter((p) => p.category === g).map((p) => <li key={p.id} className="text-[13px] text-ink-2"><span className="font-medium text-ink">{p.label}</span> <span className="font-mono text-[12px] text-ink-3">{p.id}</span><span className="block text-ink-3">{p.description}</span></li>)}</ul>
              </section>))}</div>
          </Panel>
          {r.scope === 'platform' && <Panel pad={false} title="Assignment history"><RoleHistory role={r.name} /></Panel>}
          <Panel pad={false} title="Role modification history"><DefinitionHistory id={id} /></Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Definition"><DL cols={1} rows={[['Category', r.category], ['Scope', r.scope === 'platform' ? 'The whole platform' : 'The person’s own candidate workspace'], ['Keycloak role', <span className="inline-flex flex-wrap items-center gap-2">{r.realmRole}{r.inKeycloak != null && <Badge tone={r.inKeycloak ? 'success' : 'warning'}>{r.inKeycloak ? 'Found in Keycloak' : 'Not found in Keycloak'}</Badge>}</span>], ['Can be assigned by', r.grantedBy.join(', ') || 'Nobody: given at sign-up'], ['Users in VCS', r.assignedUsers]]} /></Panel>
          <Panel title="Protection"><ul className="space-y-2 text-[13px] text-ink-2">{r.restrictions.map((x) => <li key={x} className="flex gap-2"><Icon name="lock" size={14} className="mt-0.5 shrink-0 text-ink-3" />{x}</li>)}</ul></Panel>
        </div>
      </div>
      {editing && <EditRoleModal open onClose={() => setEditing(false)} role={r} onSaved={() => { setEditing(false); void role.reload(); }} />}
      {deleting && <DeleteRoleDialog open onClose={() => setDeleting(false)} role={r} onDeleted={() => go({ name: 'ext', section: 'roles', view: 'home' })} />}
    </>
  );
}

function DefinitionHistory({ id }: { id: string }) {
  const { go } = useAdmin();
  const { data, error, reload } = useApi<RoleDefinitionEvent[]>(`/platform-admin/platform-roles/${id}/definition-history`);
  if (!data) return error ? <div className="p-5"><Alert tone="error" title="Couldn’t load the history" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert></div> : <TableSkeleton rows={2} cols={3} />;
  if (!data.length) return <div className="p-5"><EmptyState compact icon="clock" title="No modifications recorded" /></div>;
  return (
    <ul className="divide-y divide-line">{data.map((e) => (
      <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px] text-ink-2">
        <Badge>{DEFINITION_EVENT[e.event]}</Badge>
        <span>{e.actor ? <button className="cursor-pointer font-medium text-ink hover:text-brand-dark hover:underline" onClick={() => go({ name: 'user', id: e.actor!.id, tab: 'roles' })}>{nameOf(e.actor)}</button> : <span className="text-ink-3">System or removed account</span>}</span>
        <span className="ms-auto text-ink-3">{dateTime(e.createdAt)}</span>
        {e.reason && <span className="basis-full text-ink-3">{e.reason}</span>}
      </li>))}</ul>
  );
}

function Holders({ id }: { id: string }) {
  const { go } = useAdmin();
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi<Paginated<Holder>>(`/platform-admin/platform-roles/${id}/users?page=${page}&pageSize=10`);
  return (
    <Panel pad={false} title="Assigned users">
      {!data ? (error ? <div className="p-5"><Alert tone="error" title="Couldn’t load the users" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert></div> : <TableSkeleton rows={3} cols={3} />)
        : !data.data.length ? <EmptyState compact icon="users" title="Nobody holds this role" /> : (
          <><ul className="divide-y divide-line">{data.data.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Avatar name={nameOf(u)} size={30} />
              <button onClick={() => go({ name: 'user', id: u.id, tab: 'roles' })} className={cx('min-w-0 cursor-pointer text-start', focusRing)}><span className="block truncate text-[14px] font-medium text-ink hover:text-brand-dark hover:underline">{nameOf(u)}</span><span className="block truncate text-[12px] text-ink-3">{u.email}</span></button>
              <span className="ms-auto flex flex-wrap items-center gap-2"><span className="text-[12px] text-ink-3">Since {dateTime(u.assignedAt)}</span>{u.inKeycloak !== null && <KeycloakBadge v={u.inKeycloak} />}<StatusBadge s={u.status} /></span>
            </li>))}</ul>
          {data.pagination.totalPages > 1 && <div className="border-t border-line"><Pagination page={page} pageCount={data.pagination.totalPages} onPage={setPage} total={data.pagination.total} pageSize={10} /></div>}</>
        )}
    </Panel>
  );
}

function MatrixView() {
  const { data, error, reload } = useApi<Matrix>('/platform-admin/platform-roles/matrix');
  const [compare, setCompare] = useState<Set<string>>(new Set());
  if (!data) return error ? <LoadError what="the matrix" onRetry={() => void reload()} /> : <TableSkeleton />;
  const roles = compare.size ? data.roles.filter((r) => compare.has(r.name)) : data.roles;
  const holds = new Map(roles.map((r) => [r.name, new Set(r.permissions)]));
  const first = 'sticky start-0 z-10 bg-surface px-4 py-2.5 text-start';
  const heads = roles.map((r) => <th key={r.name} scope="col" className="min-w-[110px] px-3 py-2.5 text-center text-[12px] font-semibold text-ink-2">{r.name}{r.protected && <Icon name="lock" size={11} className="ms-1 inline text-warning-700" aria-label="Protected" />}</th>);
  const toggle = (name: string) => setCompare((s) => { const next = new Set(s); next.has(name) ? next.delete(name) : next.add(name); return next; });
  return (
    <div className="space-y-5">
      <Panel title="Compare roles">
        <p className="mb-2 text-[13px] text-ink-3">Pick roles to compare side by side. Leave empty to see every role.</p>
        <div className="flex flex-wrap gap-2">{data.roles.map((r) => (
          <button key={r.name} onClick={() => toggle(r.name)} className={cx('cursor-pointer rounded-full border px-3 py-1 text-[12px]', focusRing, compare.has(r.name) ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-2 hover:bg-surface-2')}>{r.name}</button>
        ))}{compare.size > 0 && <Button size="sm" variant="ghost" onClick={() => setCompare(new Set())}>Clear</Button>}</div>
      </Panel>
      <Panel pad={false} title="By area">
        <div className="overflow-x-auto"><table className="w-full">
          <thead className="border-b border-line"><tr><th scope="col" className={cx(first, 'text-[12px] font-semibold text-ink-3')}>Area</th>{heads}</tr></thead>
          <tbody className="divide-y divide-line">{data.categories.map((c) => (
            <tr key={c.name}><th scope="row" className={cx(first, 'text-[13px] font-medium text-ink')}>{c.name}</th>
              {roles.map((r) => { const n = c.permissions.filter((p) => holds.get(r.name)!.has(p.id)).length; return <td key={r.name} className="px-3 text-center text-[13px] tabular">{n === 0 ? <span className="text-ink-3">None</span> : <Badge tone={n === c.permissions.length ? 'success' : 'info'}>{n === c.permissions.length ? 'All' : `${n} of ${c.permissions.length}`}</Badge>}</td>; })}
            </tr>))}</tbody>
        </table></div>
      </Panel>
      <Panel pad={false} title="Every permission">
        <div className="overflow-x-auto"><table className="w-full">
          <thead className="border-b border-line"><tr><th scope="col" className={cx(first, 'text-[12px] font-semibold text-ink-3')}>Permission</th>{heads}</tr></thead>
          {data.categories.map((c) => (
            <tbody key={c.name} className="divide-y divide-line border-b border-line">
              <tr><th scope="rowgroup" colSpan={roles.length + 1} className="bg-surface-2 px-4 py-2 text-start text-[12px] font-semibold text-ink-2">{c.name}</th></tr>
              {c.permissions.map((p) => (
                <tr key={p.id}><th scope="row" title={p.description} className={cx(first, 'min-w-[200px] font-normal')}><span className="block text-[13px] text-ink">{p.label}</span><span className="block font-mono text-[11px] text-ink-3">{p.id}</span></th>
                  {roles.map((r) => <td key={r.name} className="px-3 text-center">{holds.get(r.name)!.has(p.id) ? <><Icon name="check" size={16} className="inline text-success-700" /><span className="sr-only">Yes</span></> : <span className="sr-only">No</span>}</td>)}
                </tr>))}
            </tbody>))}
        </table></div>
      </Panel>
      <p className="text-[13px] text-ink-3">This is the list VCS uses to decide access. A role never inherits from another: it allows exactly what is ticked.</p>
    </div>
  );
}

function AssignView({ id, q: asked = '' }: { id?: string; q?: string }) {
  const { go } = useAdmin();
  const [text, setText] = useState(asked);
  const [q, setQ] = useState(asked);
  const [version, setVersion] = useState(0);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const list = useApi<Paginated<UserRow>>(q.length >= 2 ? `/platform-admin/users?q=${encodeURIComponent(q)}&pageSize=10&sort=name&order=asc` : null);
  const picked = useApi<Person>(id ? `/platform-admin/users/${id}` : null);
  const open = (userId: string) => go({ name: 'ext', section: 'roles', view: 'assign', id: userId, filter: q ? { q } : undefined });
  const person = id && picked.data?.id === id ? picked.data : null;
  return (
    <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <Panel title="Find a person" className="h-fit">
        <SearchField value={text} onChange={setText} placeholder="Name, email or user ID" />
        {q.length < 2 ? <p className="mt-3 text-[13px] text-ink-3">Search everyone who already has a VCS account, including Candidates. Their account and history stay the same.</p>
          : list.error ? <div className="mt-3"><Alert tone="error" title="Search failed">{list.error.message}</Alert></div>
          : !list.data ? <TableSkeleton rows={3} cols={2} />
          : !list.data.data.length ? <EmptyState compact icon="search" title="Nobody found" body="A new colleague without an account can be created instead." action={<Button size="sm" variant="outline" onClick={() => go({ name: 'user-new' })}>Create user</Button>} />
          : <ul className="mt-3 space-y-1">{list.data.data.map((u) => (
            <li key={u.id}><button onClick={() => open(u.id)} aria-pressed={u.id === id} className={cx('w-full cursor-pointer rounded-control px-2.5 py-2 text-start hover:bg-surface-2', focusRing, u.id === id && 'bg-brand-50')}>
              <span className="flex items-center gap-2"><span className="truncate text-[14px] font-medium">{nameOf(u)}</span><span className="ms-auto shrink-0"><StatusBadge s={statusOf(u)} /></span></span>
              <span className="block truncate text-[12px] text-ink-3">{u.email}</span>
              <span className="block truncate text-[12px] text-ink-3">{u.platformRoles.join(', ') || 'No platform role'}</span>
            </button></li>))}
            {list.data.pagination.total > 10 && <li className="px-2.5 pt-1 text-[12px] text-ink-3">Showing 10 of {list.data.pagination.total}. Type more to narrow it down.</li>}
          </ul>}
      </Panel>
      <div className="min-w-0 space-y-5">
        {!id ? <Panel><EmptyState icon="users" title="Choose a person" body="Their platform roles appear here." /></Panel>
          : !person ? (picked.error ? <Alert tone="error" title="Couldn’t load this person">{picked.error.message}</Alert> : <TableSkeleton rows={3} />) : (
            <>
              <Panel title={nameOf(person)} actions={<Button size="sm" variant="ghost" onClick={() => go({ name: 'user', id })}>Open profile</Button>}>
                <p className="mb-4 text-[13px] text-ink-3">{person.email}</p>
                <RoleManager key={id} person={person} onChanged={() => { setVersion((v) => v + 1); void list.reload(); }} />
              </Panel>
              <Panel pad={false} title="Role history"><RoleHistory key={`${id}:${version}`} userId={id} /></Panel>
            </>
          )}
      </div>
    </div>
  );
}

function HistoryView() {
  const roles = useApi<PlatformRole[]>('/platform-admin/platform-roles');
  const [role, setRole] = useState('');
  const [event, setEvent] = useState('');
  const [all, setAll] = useState(false);
  return (
    <Panel pad={false}>
      <div className="grid gap-3 border-b border-line p-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Role" htmlFor="h-role"><Select id="h-role" value={role} onChange={setRole} options={[{ value: '', label: 'Any role' }, ...(roles.data ?? []).filter((r) => r.scope === 'platform').map((r) => ({ value: r.name, label: r.name }))]} /></Field>
        <Field label="Result" htmlFor="h-event"><Select id="h-event" value={event} onChange={setEvent} options={[{ value: '', label: 'Any result' }, { value: 'assigned', label: 'Assigned' }, { value: 'revoked', label: 'Revoked' }, { value: 'refused', label: 'Refused' }]} /></Field>
      </div>
      <RoleHistory key={`${role}:${event}:${all}`} role={role} event={event} includeMissing={all}
        onMissing={(n) => <div className="border-t border-line px-4 py-3"><Checkbox checked={all} onChange={setAll} label={`Include ${n} entries about accounts that no longer exist`} /></div>} />
    </Panel>
  );
}
