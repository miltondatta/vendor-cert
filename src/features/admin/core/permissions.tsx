/* VCS · Permission Management (Milestone 03). A system permission's id,
   label, description, module and scope are fixed in code; only whether it
   is active can change here. A custom permission is fully editable, but
   until a developer adds a matching @RequirePermission(...) somewhere in
   the backend it controls nothing — "Enforced on N route(s)" below is
   computed from the real, running application, never assumed. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, EmptyState, SearchField, Select, cx, focusRing } from '@/components/ui';
import { dateTime } from '@/services/auth/accountStatus';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDelete } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { AdminHeader, ConfirmDialog, DL, LoadError, NoResults, Panel, TableSkeleton, useAdmin } from '@/features/admin/core/kit';
import { CreatePermissionModal, EditPermissionModal } from '@/features/admin/core/customPermission';
import { nameOf, type Person } from '@/features/admin/core/userActions';

export type PermissionRow = {
  id: string; label: string; description: string | null; category: string; actionType: string | null;
  scope: 'platform' | 'academy' | 'corporate' | 'candidate'; type: 'system' | 'custom'; active: boolean;
  roleCount: number; enforcedRouteCount: number;
};
export type PermissionDetail = PermissionRow & {
  associatedRoles: { roleId: string | null; name: string; type: 'system' | 'custom'; scope: string }[];
};
type DefinitionEvent = { id: string; event: string; actor: Person | null; createdAt: string };
const EVENT_LABEL: Record<string, string> = {
  'permission.create': 'Created', 'permission.update': 'Edited', 'permission.delete': 'Deleted',
  'permission.activate': 'Activated', 'permission.deactivate': 'Deactivated',
};
const th = 'whitespace-nowrap px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3';

export function PermissionsView() {
  const { go } = useAdmin();
  const perms = useApi<PermissionRow[]>('/platform-admin/permission-management');
  const [q, setQ] = useState('');
  const [module, setModule] = useState('');
  const [kind, setKind] = useState('');
  const [creating, setCreating] = useState(false);
  if (!perms.data) return perms.error ? <LoadError what="the permissions" onRetry={() => void perms.reload()} /> : <TableSkeleton />;
  const text = q.trim().toLowerCase();
  const modules = [...new Set(perms.data.map((p) => p.category))].sort();
  const rows = perms.data.filter((p) =>
    (!module || p.category === module) &&
    (!kind || p.type === kind) &&
    `${p.label} ${p.id} ${p.description ?? ''}`.toLowerCase().includes(text));
  return (
    <>
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search permissions" className="sm:max-w-sm sm:flex-1" />
          <div className="sm:w-52"><label htmlFor="p-mod" className="sr-only">Module</label><Select id="p-mod" value={module} onChange={setModule} options={[{ value: '', label: 'All modules' }, ...modules.map((value) => ({ value, label: value }))]} /></div>
          <div className="sm:w-40"><label htmlFor="p-kind" className="sr-only">Kind</label><Select id="p-kind" value={kind} onChange={setKind} options={[{ value: '', label: 'System & custom' }, { value: 'system', label: 'System' }, { value: 'custom', label: 'Custom' }]} /></div>
          <Button size="sm" leftIcon="plus" className="sm:ms-auto" onClick={() => setCreating(true)}>Create permission</Button>
        </div>
        {!rows.length ? <NoResults q={q} filtered={!!module || !!kind} onClear={() => { setQ(''); setModule(''); setKind(''); }} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[920px]">
            <thead className="border-b border-line bg-surface-2"><tr>{['Permission', 'Module', 'Action', 'Roles', 'Enforcement'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line text-[13px] text-ink-2">{rows.map((p) => (
              <tr key={p.id} className={cx('hover:bg-surface-2', !p.active && 'opacity-60')}>
                <td className="max-w-[380px] px-4 py-3"><button onClick={() => go({ name: 'ext', section: 'roles', view: 'permission', id: p.id })} className={cx('cursor-pointer text-start', focusRing)}>
                  <span className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink hover:text-brand-dark hover:underline">{p.label}<Badge>{p.type === 'system' ? 'System' : 'Custom'}</Badge>{!p.active && <Badge tone="neutral">Inactive</Badge>}</span>
                  <span className="mt-0.5 block font-mono text-[12px] text-ink-3">{p.id}</span>
                </button></td>
                <td className="px-4">{p.category}</td>
                <td className="px-4">{p.actionType ?? <span className="text-ink-3">\u2014</span>}</td>
                <td className="px-4 tabular">{p.roleCount}</td>
                <td className="px-4">{p.enforcedRouteCount > 0 ? <Badge tone="success">Enforced on {p.enforcedRouteCount} route{p.enforcedRouteCount === 1 ? '' : 's'}</Badge> : <Badge tone="warning">Not yet enforced</Badge>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Panel>
      {creating && <CreatePermissionModal open onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); void perms.reload(); go({ name: 'ext', section: 'roles', view: 'permission', id }); }} />}
    </>
  );
}

export function PermissionPage({ id }: { id: string }) {
  const { go } = useAdmin();
  const perm = useApi<PermissionDetail>(`/platform-admin/permission-management/${id}`);
  const back = { label: 'Permission Management', onClick: () => go({ name: 'ext', section: 'roles', view: 'permissions' }) };
  const p = perm.data;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!p) return <><AdminHeader back={back} title="Permission" />{perm.error ? <LoadError what="this permission" onRetry={() => void perm.reload()} /> : <TableSkeleton rows={4} />}</>;
  const protectedPermission = p.id === 'role.manage';
  return (
    <>
      <AdminHeader back={back} title={p.label} description={p.description}
        meta={<>{protectedPermission && <Badge tone="warning">Protected</Badge>}<Badge>{p.type === 'system' ? 'System permission' : 'Custom permission'}</Badge>{!p.active && <Badge tone="neutral">Inactive</Badge>}</>}
        actions={<>
          <Button variant="outline" leftIcon="edit" onClick={() => setEditing(true)}>{p.type === 'system' ? 'Active status' : 'Edit permission'}</Button>
          {p.type === 'custom' && <Button variant="outline" leftIcon="trash" onClick={() => setDeleting(true)}>Delete</Button>}
        </>} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Panel pad={false} title="Associated roles">
            {!p.associatedRoles.length ? <div className="p-5"><EmptyState compact icon="key" title="No role grants this permission" /></div> : (
              <ul className="divide-y divide-line">{p.associatedRoles.map((r) => (
                <li key={`${r.type}:${r.name}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px] text-ink-2">
                  <span className="font-medium text-ink">{r.name}</span><Badge>{r.type === 'system' ? 'System' : 'Custom'}</Badge><span className="ms-auto text-ink-3">{r.scope}</span>
                </li>))}</ul>
            )}
          </Panel>
          <Panel pad={false} title="Modification history"><DefinitionHistory id={id} /></Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Definition"><DL cols={1} rows={[
            ['Code', <span className="font-mono text-[12px]">{p.id}</span>], ['Module', p.category], ['Action type', p.actionType ?? 'Not set'],
            ['Scope', p.scope], ['Roles granting it', p.roleCount],
            ['Enforcement', p.enforcedRouteCount > 0 ? <Badge tone="success">Enforced on {p.enforcedRouteCount} route{p.enforcedRouteCount === 1 ? '' : 's'}</Badge> : <Badge tone="warning">Not yet enforced \u2014 no route checks it</Badge>],
          ]} /></Panel>
          {protectedPermission && <Panel title="Protection"><p className="text-[13px] text-ink-2">This permission can never be deactivated: Permission and Role Management are themselves gated on it, so switching it off would lock everyone, Super Admin included, out of ever turning anything back on.</p></Panel>}
        </div>
      </div>
      {editing && <EditPermissionModal open onClose={() => setEditing(false)} permission={p} onSaved={() => { setEditing(false); void perm.reload(); }} />}
      {deleting && <DeletePermissionDialog open onClose={() => setDeleting(false)} permission={p} onDeleted={() => go({ name: 'ext', section: 'roles', view: 'permissions' })} />}
    </>
  );
}

function DefinitionHistory({ id }: { id: string }) {
  const { go } = useAdmin();
  const { data, error, reload } = useApi<DefinitionEvent[]>(`/platform-admin/permission-management/${id}/definition-history`);
  if (!data) return error ? <div className="p-5"><Alert tone="error" title="Couldn\u2019t load the history" action={<Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>}>{error.message}</Alert></div> : <TableSkeleton rows={2} cols={3} />;
  if (!data.length) return <div className="p-5"><EmptyState compact icon="clock" title="No modifications recorded" /></div>;
  return (
    <ul className="divide-y divide-line">{data.map((e) => (
      <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13px] text-ink-2">
        <Badge>{EVENT_LABEL[e.event] ?? e.event}</Badge>
        <span>{e.actor ? <button className="cursor-pointer font-medium text-ink hover:text-brand-dark hover:underline" onClick={() => go({ name: 'user', id: e.actor!.id, tab: 'roles' })}>{nameOf(e.actor)}</button> : <span className="text-ink-3">System or removed account</span>}</span>
        <span className="ms-auto text-ink-3">{dateTime(e.createdAt)}</span>
      </li>))}</ul>
  );
}

function DeletePermissionDialog({ open, onClose, permission, onDeleted }: { open: boolean; onClose: () => void; permission: PermissionDetail; onDeleted: () => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const run = async () => {
    if (!user) throw new Error('Sign in again to continue.');
    await apiDelete(`/platform-admin/permission-management/${permission.id}`, user.access_token);
    toast({ tone: 'success', title: `${permission.label} deleted` });
    onDeleted();
  };
  return (
    <ConfirmDialog open={open} onClose={onClose} onConfirm={run} destructive
      title={`Delete ${permission.label}?`} icon="trash" tone="error" confirmLabel="Delete permission"
      body={<>This permanently removes the custom permission <b className="font-semibold text-ink">{permission.label}</b>.</>}
      consequences={['This cannot be undone.', 'Refused while any role still grants it \u2014 remove it from them first.']} />
  );
}
