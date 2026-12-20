/* VCS · M7 · Roles & permissions (screens 14–21): roles dashboard, role list, role details, create/edit custom role, permission matrix, role assignment, role change history.
   Organization roles only. Platform Admin capabilities are shown as locked and can never be granted by a vendor organization. */
import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Modal, SearchField, Select, Skeleton, TextInput, Textarea, Toggle, cx, focusRing } from '@/components/ui';
import { ConfirmDialog, DL, NoResults, StatStrip, TabStrip, TableSkeleton } from '@/features/admin/core/kit';
import { SortTh, cmp, type Sort } from '@/features/admin/operations/kit';
import { PERMS, PLATFORM_ONLY, TODAY, fullName, type Role, type RoleEvent } from '@/data/domain/vendorIdentity';
import { CATS, Guarded, LEVEL_STYLE, LevelChip, MemberBadge, NoPermission, PageHead, Panel, PROTO, RoleTag, SuspendedNote, VLoadError, fmtD, fmtDT, levelOf, nameOf, permDiff, useLoading, useOrg, type Level } from '@/features/vendor/organization/kit';
import { ChangeSummary, LastOwnerDialog, TransferDialog, useGuard } from '@/features/vendor/organization/team';

const COLORS = ['#0F766E', '#0E7490', '#257DE0', '#6A4CE2', '#9F1239', '#B45309', '#15803D', '#64748B'];
const ICONS: IconName[] = ['layers', 'key', 'edit', 'eye', 'book', 'chart', 'wallet', 'star'];

function RolesTabs() {
  const { route, go, roles } = useOrg();
  const v = route.view === 'role' || route.view === 'new' || route.view === 'edit' ? 'list' : route.view ?? 'overview';
  return <div className="mb-5"><TabStrip label="Roles and permissions" value={v} onChange={(x) => go({ page: 'roles', view: x === 'overview' ? undefined : x })}
    tabs={[{ value: 'overview', label: 'Overview', icon: 'dashboard' }, { value: 'list', label: 'Roles', icon: 'key', count: roles.length }, { value: 'matrix', label: 'Permission matrix', icon: 'grid' }, { value: 'assign', label: 'Assign role', icon: 'user' }, { value: 'history', label: 'Change history', icon: 'clock' }]} /></div>;
}
function RolesHead() {
  const { go } = useOrg();
  return <PageHead title="Roles & permissions" description="Roles decide what members can do in this organization. A person can hold different roles in different organizations."
    actions={<Guarded perm="team.role" leftIcon="plus" onClick={() => go({ page: 'roles', view: 'new' })}>Create custom role</Guarded>} />;
}
const PlatformNote = () => (
  <div className="flex gap-3 rounded-card border border-line bg-surface-2 p-4 text-[13px] text-ink-2"><Icon name="lock" size={18} className="mt-0.5 shrink-0 text-ink-3" />
    <div><b className="font-semibold text-ink">Platform permissions are not available to organizations.</b> Roles here can’t grant VCS Platform Admin access or override platform security, such as {PLATFORM_ONLY.slice(0, 3).map((x) => x.toLowerCase()).join(', ')}.</div></div>
);

/* ---------------- screen 14 · roles dashboard ---------------- */
export function RolesHome() {
  const o = useOrg();
  const { roles, members, go, can, dataMode, org } = o;
  const loading = useLoading(`roles-${org.id}`);
  if (!can('team.view')) return <NoPermission perm="team.view" what="view roles" />;
  if (dataMode === 'error') return <><RolesHead /><VLoadError what="roles" onRetry={() => go({ page: 'roles' })} /></>;
  const assigned = members.filter((m) => m.status !== 'Suspended').length;
  return (
    <>
      <RolesHead /><RolesTabs /><SuspendedNote />
      <StatStrip loading={loading} items={[
        { label: 'Total roles', value: roles.length, icon: 'key', onClick: () => go({ page: 'roles', view: 'list' }) },
        { label: 'System roles', value: roles.filter((r) => r.type === 'System').length, icon: 'shield', tone: 'bg-info-50 text-info-700', onClick: () => go({ page: 'roles', view: 'list', filter: { type: 'System' } }) },
        { label: 'Custom roles', value: roles.filter((r) => r.type === 'Custom').length, icon: 'layers', tone: 'bg-brand-50 text-brand-dark', onClick: () => go({ page: 'roles', view: 'list', filter: { type: 'Custom' } }) },
        { label: 'Total permissions', value: PERMS.length, icon: 'check-circle', tone: 'bg-surface-2 text-ink-2', onClick: () => go({ page: 'roles', view: 'matrix' }) },
        { label: 'Members assigned', value: assigned, icon: 'users', tone: 'bg-success-50 text-success-700', onClick: () => go({ page: 'team', view: 'members' }) },
      ]} />
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Roles in this organization" pad={false} actions={<Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ page: 'roles', view: 'list' })}>All roles</Button>}>
          {loading ? <TableSkeleton rows={6} cols={4} /> : <ul className="divide-y divide-line">{roles.map((r) => (
            <li key={r.id}><button onClick={() => go({ page: 'roles', view: 'role', id: r.id })} className={cx('flex w-full items-center gap-3 px-5 py-3 text-start hover:bg-surface-2 cursor-pointer', focusRing)}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-white" style={{ background: r.color }}><Icon name={r.icon as IconName} size={17} /></span>
              <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5 text-[14px] font-medium">{r.name}<Badge tone={r.type === 'System' ? 'info' : 'brand'}>{r.type}</Badge>{r.status === 'Inactive' && <Badge tone="error">Inactive</Badge>}</span><span className="block truncate text-[12px] text-ink-3">{r.desc}</span></span>
              <span className="hidden text-end text-[12px] text-ink-3 sm:block"><b className="block text-[14px] text-ink tabular">{o.usage(r.id)}</b>members</span><Icon name="chevron-right" size={16} className="text-ink-3 rtl:-scale-x-100" /></button></li>))}</ul>}
        </Panel>
        <aside className="space-y-5">
          <Panel title="Ownership">{(() => { const owners = o.activeOwners; return <>
            <ul className="space-y-2">{owners.map((m) => <li key={m.id} className="flex items-center gap-2 text-[14px]"><Avatar name={nameOf(m.userId)} size={28} />{nameOf(m.userId)}</li>)}</ul>
            {owners.length <= 1 && <p className="mt-3 flex gap-2 text-[12px] text-warning-700"><Icon name="shield" size={14} className="mt-0.5 shrink-0" />Only one active owner. Consider adding a second owner so the workspace can always be recovered.</p>}</>; })()}</Panel>
          <PlatformNote />
          <Panel title="How permissions work"><ul className="space-y-2 text-[13px] text-ink-2">
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand-dark" />Members get permissions only through their role in this organization.</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand-dark" />A permission works only when its module is available and the role allows it.</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 shrink-0 text-brand-dark" />Every role change is recorded in the change history.</li></ul></Panel>
        </aside>
      </div>
    </>
  );
}

/* ---------------- screen 15 · role list ---------------- */
type RK = 'name' | 'type' | 'members' | 'perms' | 'status';
export function RoleList() {
  const o = useOrg();
  const { roles, go, route, can, org } = o;
  const loading = useLoading(`rlist-${org.id}`);
  const [q, setQ] = useState('');
  const [type, setType] = useState<string | null>(route.filter?.type ?? null);
  const [status, setStatus] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort<RK>>({ k: 'type', d: -1 });
  useEffect(() => setType(route.filter?.type ?? null), [route]);
  const rows = useMemo(() => roles.filter((r) => (!type || r.type === type) && (!status || r.status === status) && (!q || `${r.name} ${r.desc}`.toLowerCase().includes(q.toLowerCase())))
    .sort(cmp((r) => (sort.k === 'name' ? r.name : sort.k === 'type' ? r.type : sort.k === 'members' ? o.usage(r.id) : sort.k === 'perms' ? r.perms.length : r.status), sort.d)), [roles, q, type, status, sort]);
  if (!can('team.view')) return <NoPermission perm="team.view" what="view roles" />;
  const dup = (r: Role) => go({ page: 'roles', view: 'new', id: r.id });
  return (
    <>
      <RolesHead /><RolesTabs /><SuspendedNote />
      <Panel pad={false}>
        <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search roles" className="md:w-72" />
          <div className="grid flex-1 grid-cols-2 gap-2 md:max-w-md"><Select value={type} onChange={(v) => setType(v || null)} placeholder="All types" options={[{ value: '', label: 'All types' }, { value: 'System', label: 'System' }, { value: 'Custom', label: 'Custom' }]} /><Select value={status} onChange={(v) => setStatus(v || null)} placeholder="All statuses" options={[{ value: '', label: 'All statuses' }, { value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} /></div>
        </div>
        {loading ? <TableSkeleton rows={8} cols={6} /> : !rows.length ? <NoResults q={q} filtered={!q} onClear={() => { setQ(''); setType(null); setStatus(null); }} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-[13px]">
            <thead className="border-b border-line bg-surface-2/60"><tr><SortTh k="name" label="Role" sort={sort} setSort={setSort} className="ps-5" /><SortTh k="type" label="Type" sort={sort} setSort={setSort} /><th className="px-3 text-start text-[12px] font-semibold text-ink-3">Description</th><SortTh k="members" label="Members" sort={sort} setSort={setSort} /><SortTh k="perms" label="Permissions" sort={sort} setSort={setSort} /><SortTh k="status" label="Status" sort={sort} setSort={setSort} /><th className="px-3 text-end text-[12px] font-semibold text-ink-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2">
                <td className="py-2.5 ps-5 pe-3"><button onClick={() => go({ page: 'roles', view: 'role', id: r.id })} className={cx('flex items-center gap-2 font-medium hover:text-brand-dark cursor-pointer', focusRing)}><span className="flex h-7 w-7 items-center justify-center rounded-control text-white" style={{ background: r.color }}><Icon name={r.icon as IconName} size={14} /></span>{r.name}</button></td>
                <td className="px-3"><Badge tone={r.type === 'System' ? 'info' : 'brand'}>{r.type}</Badge></td>
                <td className="max-w-[320px] px-3 text-ink-2"><span className="line-clamp-2">{r.desc}</span></td>
                <td className="px-3 tabular">{o.usage(r.id)}</td><td className="px-3 tabular">{r.perms.length} / {PERMS.length}</td>
                <td className="px-3"><Badge tone={r.status === 'Active' ? 'success' : 'neutral'} dot>{r.status}</Badge></td>
                <td className="px-3 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => go({ page: 'roles', view: 'role', id: r.id })}>View</Button>
                  {r.type === 'Custom' ? <Button size="sm" variant="ghost" disabled={!can('team.role')} onClick={() => go({ page: 'roles', view: 'edit', id: r.id })}>Edit</Button> : <span className="inline-flex items-center px-2 text-[12px] text-ink-3" title="System roles are maintained by VCS"><Icon name="lock" size={12} className="me-1" />Locked</span>}
                  <Button size="sm" variant="ghost" disabled={!can('team.role')} onClick={() => dup(r)}>Duplicate</Button></div></td>
              </tr>))}</tbody></table></div>)}
      </Panel>
    </>
  );
}

/* ---------------- screen 16 · role details ---------------- */
export function RolePage({ id }: { id?: string }) {
  const o = useOrg();
  const { go, can, roles } = o;
  const loading = useLoading(`role-${id}`);
  const r = roles.find((x) => x.id === id);
  const [toggle, setToggle] = useState(false);
  if (!can('team.view')) return <NoPermission perm="team.view" what="view roles" />;
  if (!r) return <><PageHead back={{ label: 'Roles', onClick: () => go({ page: 'roles', view: 'list' }) }} title="Role not found" /><EmptyState icon="key" title="This role doesn’t exist in this organization" action={<Button onClick={() => go({ page: 'roles', view: 'list' })}>Back to roles</Button>} /></>;
  const holders = o.members.filter((m) => m.roleId === r.id);
  return (
    <>
      <PageHead back={{ label: 'Roles', onClick: () => go({ page: 'roles', view: 'list' }) }} title={<span className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-control text-white" style={{ background: r.color }}><Icon name={r.icon as IconName} size={20} /></span>{r.name}</span>}
        meta={<><Badge tone={r.type === 'System' ? 'info' : 'brand'}>{r.type}</Badge><Badge tone={r.status === 'Active' ? 'success' : 'neutral'} dot>{r.status}</Badge></>}
        actions={<>
          <Guarded perm="team.role" variant="outline" leftIcon="copy" onClick={() => go({ page: 'roles', view: 'new', id: r.id })}>Duplicate</Guarded>
          {r.type === 'Custom' && <Guarded perm="team.role" variant="outline" leftIcon={r.status === 'Active' ? 'lock' : 'refresh'} onClick={() => setToggle(true)}>{r.status === 'Active' ? 'Deactivate' : 'Reactivate'}</Guarded>}
          {r.type === 'Custom' && <Guarded perm="team.role" leftIcon="edit" onClick={() => go({ page: 'roles', view: 'edit', id: r.id })}>Edit role</Guarded>}
          <Guarded perm="team.role" variant={r.type === 'System' ? 'primary' : 'outline'} leftIcon="user" onClick={() => go({ page: 'roles', view: 'assign', id: r.id })}>Assign to member</Guarded></>} />
      <SuspendedNote />
      {r.status === 'Inactive' && <div className="mb-4"><Alert tone="warning" title="Inactive role">This role can’t be assigned. {holders.length ? `${holders.length} member${holders.length > 1 ? 's' : ''} still hold it and currently have no permissions from it.` : 'No members hold it.'}</Alert></div>}
      {r.type === 'System' && <div className="mb-4"><Alert tone="info" title="System role">Defined by VCS and identical in every organization. Duplicate it to create a custom version you can change.</Alert></div>}
      {loading ? <Skeleton className="h-80 rounded-card" /> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Panel title={`Permissions · ${r.perms.length} of ${PERMS.length}`} pad={false}>
            <PermissionView perms={r.perms} />
          </Panel>
          <aside className="space-y-5">
            <Panel title="About this role"><DL cols={1} rows={[['Description', r.desc], ['Type', r.type], ['Created', `${fmtD(r.created)} · ${r.createdBy}`], ['Last updated', fmtD(r.updated)]]} /></Panel>
            <Panel title={`Assigned members · ${holders.length}`} pad={false}>{holders.length ? <ul className="divide-y divide-line">{holders.map((m) => (
              <li key={m.id}><button onClick={() => go({ page: 'team', view: 'member', id: m.id })} className={cx('flex w-full items-center gap-2.5 px-5 py-2.5 text-start hover:bg-surface-2 cursor-pointer', focusRing)}><Avatar name={nameOf(m.userId)} size={28} /><span className="min-w-0 flex-1 truncate text-[14px] font-medium">{nameOf(m.userId)}</span><MemberBadge s={m.status} /></button></li>))}</ul>
              : <EmptyState compact icon="users" title="No members have this role" />}</Panel>
          </aside>
        </div>
      )}
      <ConfirmDialog open={toggle} onClose={() => setToggle(false)} title={`${r.status === 'Active' ? 'Deactivate' : 'Reactivate'} ${r.name}?`} icon={r.status === 'Active' ? 'lock' : 'refresh'} tone={r.status === 'Active' ? 'warning' : 'success'} confirmLabel={r.status === 'Active' ? 'Deactivate role' : 'Reactivate role'} reason={r.status === 'Active' ? 'required' : 'optional'} reasonHint="Recorded in the role change history."
        body={r.status === 'Active' ? <>Deactivating stops this role from being assigned.</> : <>The role becomes assignable again and its holders regain its permissions.</>}
        consequences={r.status === 'Active' ? [`${holders.length} member${holders.length === 1 ? '' : 's'} hold this role and will have no permissions from it until reassigned.`, 'You can reactivate it later.'] : ['Holders get their permissions back immediately.']}
        onConfirm={(why) => { const st = r.status === 'Active' ? 'Inactive' : 'Active'; o.setCustom((c) => ({ ...c, [o.org.id]: (c[o.org.id] ?? []).map((x) => (x.id === r.id ? { ...x, status: st, updated: TODAY } : x)) })); o.logRole({ kind: st === 'Inactive' ? 'Role deactivated' : 'Role activated', role: r.name, detail: why || undefined }); o.log({ kind: 'role', text: `${st === 'Inactive' ? 'deactivated' : 'reactivated'} the custom role ${r.name}`, target: r.name }); setToggle(false); o.toast({ tone: 'success', title: `Role ${st === 'Inactive' ? 'deactivated' : 'reactivated'} in this prototype`, body: 'Permissions are not enforced by this prototype.' }); }} />
    </>
  );
}
function PermissionView({ perms }: { perms: string[] }) {
  return (
    <div className="divide-y divide-line">
      {CATS.map((c) => { const ps = PERMS.filter((p) => p.cat === c.id); return (
        <section key={c.id} className="px-5 py-4">
          <header className="mb-2 flex flex-wrap items-center gap-2"><Icon name={c.icon as IconName} size={16} className="text-ink-3" /><h3 className="text-[14px] font-semibold">{c.label}</h3><LevelChip l={levelOf(perms, c.id)} compact />{!c.available && <Badge tone="neutral">Module coming later</Badge>}</header>
          <ul className="grid gap-1.5 sm:grid-cols-2">{ps.map((p) => { const on = perms.includes(p.id); return <li key={p.id} className={cx('flex items-start gap-2 text-[13px]', on ? 'text-ink' : 'text-ink-3')}><Icon name={on ? 'check-circle' : 'minus'} size={15} className={cx('mt-0.5 shrink-0', on ? 'text-brand-dark' : 'text-ink-3/60')} /><span>{p.label}{p.sensitive && on && <span className="ms-1 text-[11px] text-warning-700">sensitive</span>}</span></li>; })}</ul>
        </section>); })}
      <section className="bg-surface-2/60 px-5 py-4"><header className="mb-2 flex flex-wrap items-center gap-2"><Icon name="lock" size={16} className="text-ink-3" /><h3 className="text-[14px] font-semibold text-ink-2">VCS platform permissions</h3><Badge tone="neutral">Not available to organizations</Badge></header>
        <ul className="grid gap-1.5 sm:grid-cols-2">{PLATFORM_ONLY.map((p) => <li key={p} className="flex items-start gap-2 text-[13px] text-ink-3"><Icon name="lock" size={14} className="mt-0.5 shrink-0" />{p}</li>)}</ul></section>
    </div>
  );
}

/* ---------------- screens 17 & 18 · create / edit custom role ---------------- */
export function RoleEditor({ mode, id }: { mode: 'new' | 'edit'; id?: string }) {
  const o = useOrg();
  const src = id ? o.roles.find((r) => r.id === id) : undefined;
  const editing = mode === 'edit' && src?.type === 'Custom' ? src : undefined;
  const init = editing ?? (src ? { ...src, name: `${src.name} (copy)`, type: 'Custom' as const } : undefined);
  const [name, setName] = useState(init?.name ?? '');
  const [desc, setDesc] = useState(init?.desc ?? '');
  const [color, setColor] = useState(init?.color && mode === 'edit' ? init.color : COLORS[1]);
  const [icon, setIcon] = useState<IconName>((init?.icon as IconName) ?? 'layers');
  const [perms, setPerms] = useState<string[]>(init?.perms ?? ['org.view', 'team.view']);
  const [touched, setTouched] = useState(false);
  const [review, setReview] = useState(false);
  const [ack, setAck] = useState(false);
  if (!o.can('team.role')) return <NoPermission perm="team.role" what="create or edit roles" />;
  if (mode === 'edit' && !editing) return <><PageHead back={{ label: 'Roles', onClick: () => o.go({ page: 'roles', view: 'list' }) }} title="System roles can’t be edited" /><Alert tone="info" title="Maintained by VCS">Duplicate the role to make a custom version.</Alert></>;
  const nameTaken = o.roles.some((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase() && r.id !== editing?.id);
  const errs = { name: name.trim().length < 3 ? 'Enter a role name (at least 3 characters)' : nameTaken ? 'A role with this name already exists' : /platform|vcs admin|super ?admin/i.test(name) ? 'Role names can’t suggest platform-level access' : undefined, desc: desc.trim().length < 10 ? 'Describe what this role is for (at least 10 characters)' : undefined, perms: !perms.length ? 'Choose at least one permission' : undefined };
  const bad = Object.values(errs).some(Boolean);
  const diff = editing ? permDiff(editing.perms, perms) : { added: perms, removed: [] };
  const holders = editing ? o.members.filter((m) => m.roleId === editing.id) : [];
  const removingUsed = editing && diff.removed.length > 0 && holders.length > 0;
  const togglePerm = (pid: string, on: boolean) => setPerms((ps) => {
    let next = on ? [...ps, pid] : ps.filter((x) => x !== pid);
    const p = PERMS.find((x) => x.id === pid)!;
    if (on && !p.view) { const v = PERMS.find((x) => x.cat === p.cat && x.view); if (v && !next.includes(v.id)) next = [...next, v.id]; }
    if (!on && p.view && PERMS.filter((x) => x.cat === p.cat).length > 1 && p.id.endsWith('.view')) next = next.filter((x) => PERMS.find((y) => y.id === x)?.cat !== p.cat);
    return [...new Set(next)];
  });
  const setCat = (cat: string, on: boolean) => setPerms((ps) => (on ? [...new Set([...ps, ...PERMS.filter((p) => p.cat === cat).map((p) => p.id)])] : ps.filter((x) => PERMS.find((p) => p.id === x)?.cat !== cat)));
  const submit = () => { setTouched(true); if (bad) { o.toast({ tone: 'error', title: 'Check the role details' }); return; } setAck(false); setReview(true); };
  const commit = () => {
    if (removingUsed && !ack) return;
    if (editing) {
      o.setCustom((c) => ({ ...c, [o.org.id]: (c[o.org.id] ?? []).map((r) => (r.id === editing.id ? { ...r, name, desc, color, icon, perms, updated: TODAY } : r)) }));
      diff.added.forEach((p) => o.logRole({ kind: 'Permission added', role: name, detail: PERMS.find((x) => x.id === p)?.label }));
      diff.removed.forEach((p) => o.logRole({ kind: 'Permission removed', role: name, detail: PERMS.find((x) => x.id === p)?.label }));
      if (name !== editing.name || desc !== editing.desc) o.logRole({ kind: 'Role updated', role: name, detail: name !== editing.name ? `Renamed from ${editing.name}` : 'Description updated' });
      o.log({ kind: 'role', text: `updated the custom role ${name}`, target: name, detail: `+${diff.added.length} / −${diff.removed.length} permissions` });
      o.go({ page: 'roles', view: 'role', id: editing.id });
    } else {
      const nid = `c-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now() % 1000}`;
      o.setCustom((c) => ({ ...c, [o.org.id]: [...(c[o.org.id] ?? []), { id: nid, name, type: 'Custom', desc, perms, status: 'Active', color, icon, created: TODAY, updated: TODAY, createdBy: fullName(o.me) }] }));
      o.logRole({ kind: 'Role created', role: name, detail: `${perms.length} permissions${src ? ` · duplicated from ${src.name}` : ''}` });
      o.log({ kind: 'role', text: `created the custom role ${name}`, target: name });
      o.go({ page: 'roles', view: 'role', id: nid });
    }
    setReview(false);
    o.toast({ tone: 'success', title: editing ? 'Role saved in this prototype' : 'Custom role created in this prototype', body: 'Permissions are not enforced by this prototype.' });
  };
  return (
    <>
      <PageHead back={{ label: editing ? editing.name : 'Roles', onClick: () => o.go(editing ? { page: 'roles', view: 'role', id: editing.id } : { page: 'roles', view: 'list' }) }} title={editing ? `Edit ${editing.name}` : src ? `Duplicate ${src.name}` : 'Create custom role'}
        description="Choose exactly what members with this role can do in this organization."
        actions={<><Button variant="outline" onClick={() => o.go({ page: 'roles', view: 'list' })}>Cancel</Button><Button leftIcon="check" onClick={submit}>{editing ? 'Review and save' : 'Review and create'}</Button></>} />
      <SuspendedNote />
      {removingUsed && <div className="mb-4"><Alert tone="warning" title={`${holders.length} ${holders.length > 1 ? 'members use' : 'member uses'} this role`}>Removing permissions takes them away from {holders.map((m) => nameOf(m.userId)).slice(0, 3).join(', ')}{holders.length > 3 ? ` and ${holders.length - 3} more` : ''}.</Alert></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Panel title="Role details"><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role name" htmlFor="r-name" required error={touched ? errs.name : undefined}><TextInput id="r-name" value={name} maxLength={40} invalid={touched && !!errs.name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Content Lead" /></Field>
            <Field label="Color and icon"><div className="flex flex-wrap items-center gap-1.5">{COLORS.map((c) => <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={cx('h-7 w-7 rounded-full cursor-pointer', focusRing, color === c && 'ring-2 ring-offset-2 ring-ink')} style={{ background: c }} />)}
              <span className="mx-1 h-6 w-px bg-line" />{ICONS.map((i) => <button key={i} type="button" aria-label={`Icon ${i}`} aria-pressed={icon === i} onClick={() => setIcon(i)} className={cx('flex h-7 w-7 items-center justify-center rounded-control border cursor-pointer', focusRing, icon === i ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line text-ink-3')}><Icon name={i} size={14} /></button>)}</div></Field>
            <Field label="Description" htmlFor="r-desc" required className="sm:col-span-2" error={touched ? errs.desc : undefined}><Textarea id="r-desc" rows={2} maxLength={200} value={desc} invalid={touched && !!errs.desc} onChange={(e) => setDesc(e.target.value)} placeholder="What is this role for?" /></Field>
          </div></Panel>
          <Panel title="Permissions" pad={false} actions={touched && errs.perms ? <span className="text-[12px] text-error-700">{errs.perms}</span> : <span className="text-[12px] text-ink-3">{perms.length} selected</span>}>
            <div className="border-b border-line bg-info-50 px-5 py-3 text-[13px] text-info-700"><Icon name="info" size={14} className="me-1 inline" />A permission only grants access when its module is available to your organization <b>and</b> the member’s role allows it.</div>
            {CATS.map((c) => { const ps = PERMS.filter((p) => p.cat === c.id); const n = ps.filter((p) => perms.includes(p.id)).length; return (
              <section key={c.id} className="border-b border-line px-5 py-4 last:border-b-0">
                <header className="mb-3 flex flex-wrap items-center gap-2"><Icon name={c.icon as IconName} size={16} className="text-ink-3" /><h3 className="text-[14px] font-semibold">{c.label}</h3><LevelChip l={levelOf(perms, c.id)} compact />{!c.available && <Badge tone="neutral">Coming later</Badge>}
                  <span className="ms-auto flex gap-2 text-[12px]"><button onClick={() => setCat(c.id, true)} disabled={n === ps.length} className={cx('font-medium text-brand-dark hover:underline cursor-pointer disabled:cursor-default disabled:text-ink-3 disabled:no-underline', focusRing)}>Select all</button><span className="text-line-strong">|</span><button onClick={() => setCat(c.id, false)} disabled={!n} className={cx('font-medium text-brand-dark hover:underline cursor-pointer disabled:cursor-default disabled:text-ink-3 disabled:no-underline', focusRing)}>Clear</button></span></header>
                <div className="grid gap-2 sm:grid-cols-2">{ps.map((p) => { const used = editing && editing.perms.includes(p.id) && !perms.includes(p.id) && holders.length > 0; return (
                  <div key={p.id} className={cx('rounded-control border p-2.5', perms.includes(p.id) ? 'border-brand-200 bg-brand-50/40' : 'border-line', used && 'border-warning/40 bg-warning-50')}>
                    <Toggle size="sm" checked={perms.includes(p.id)} onChange={(v) => togglePerm(p.id, v)} label={<span className="text-[13px] font-medium">{p.label}{p.sensitive && <span className="ms-1 text-[11px] font-normal text-warning-700">sensitive</span>}</span>} description={used ? `Used by ${holders.length} member${holders.length > 1 ? 's' : ''} — will be removed` : p.desc} /></div>); })}</div>
              </section>); })}
          </Panel>
          <PlatformNote />
        </div>
        <aside className="space-y-5 xl:sticky xl:top-24 xl:self-start">
          <Panel title="Summary">
            <div className="mb-3 flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-control text-white" style={{ background: color }}><Icon name={icon} size={17} /></span><b className="truncate text-[15px]">{name || 'Untitled role'}</b></div>
            <ul className="space-y-1.5">{CATS.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 text-[13px]"><span>{c.short}</span><LevelChip l={levelOf(perms, c.id)} compact /></li>)}</ul>
            {editing && <p className="mt-3 text-[12px] text-ink-3">{diff.added.length} added · {diff.removed.length} removed · {holders.length} member{holders.length === 1 ? '' : 's'} affected</p>}
            <Button className="mt-4 w-full" onClick={submit}>{editing ? 'Review and save' : 'Review and create'}</Button>
          </Panel>
        </aside>
      </div>
      <Modal open={review} onClose={() => setReview(false)} title={editing ? `Save changes to ${name}?` : `Create ${name}?`} icon="key" tone="brand" size="md"
        footer={<><Button variant="outline" onClick={() => setReview(false)}>Back</Button><Button disabled={!!removingUsed && !ack} onClick={commit}>{editing ? 'Save role' : 'Create role'}</Button></>}>
        <div className="space-y-3 text-[14px] text-ink-2">
          <p>{perms.length} permissions across {CATS.filter((c) => levelOf(perms, c.id) !== 'No Access').length} areas.</p>
          {editing && <div className="grid gap-2 text-[13px] sm:grid-cols-2"><div><p className="font-medium text-success-700">Added ({diff.added.length})</p><ul>{diff.added.map((p) => <li key={p}>+ {PERMS.find((x) => x.id === p)?.label}</li>)}</ul></div><div><p className="font-medium text-error-700">Removed ({diff.removed.length})</p><ul>{diff.removed.map((p) => <li key={p}>− {PERMS.find((x) => x.id === p)?.label}</li>)}</ul></div></div>}
          {removingUsed && <><Alert tone="warning" title="This affects current members">{holders.length} member{holders.length > 1 ? 's' : ''} will lose {diff.removed.length} permission{diff.removed.length > 1 ? 's' : ''} immediately.</Alert><Checkbox checked={ack} onChange={setAck} label="I understand members with this role will lose these permissions." /></>}
          <p className="text-[12px] text-ink-3">Recorded in the role change history. Prototype — permissions are not enforced.</p>
        </div>
      </Modal>
    </>
  );
}

/* ---------------- screen 19 · permission matrix ---------------- */
export function MatrixPage() {
  const o = useOrg();
  const loading = useLoading(`matrix-${o.org.id}`);
  const [open, setOpen] = useState<Role | null>(null);
  const [showCustom, setShowCustom] = useState(true);
  if (!o.can('team.view')) return <NoPermission perm="team.view" what="view the permission matrix" />;
  const roles = o.roles.filter((r) => showCustom || r.type === 'System');
  return (
    <>
      <RolesHead /><RolesTabs />
      <Panel pad={false} title="Permission matrix" actions={<Toggle size="sm" checked={showCustom} onChange={setShowCustom} label="Include custom roles" />}>
        <div className="flex flex-wrap gap-3 border-b border-line px-5 py-3 text-[12px]">{(Object.keys(LEVEL_STYLE) as Level[]).map((l) => <span key={l} className="flex items-center gap-1.5"><LevelChip l={l} compact /><span className="text-ink-3">{l}</span></span>)}</div>
        {loading ? <TableSkeleton rows={8} cols={8} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[13px]">
            <caption className="sr-only">Access level of each role in each area</caption>
            <thead className="border-b border-line bg-surface-2/60"><tr><th scope="col" className="sticky start-0 z-10 bg-surface-2 px-5 py-2.5 text-start text-[12px] font-semibold text-ink-3">Role</th>{CATS.map((c) => <th key={c.id} scope="col" className="px-2 py-2.5 text-center text-[12px] font-semibold text-ink-3"><span className="flex flex-col items-center gap-0.5"><Icon name={c.icon as IconName} size={14} />{c.short}</span></th>)}<th className="px-3" /></tr></thead>
            <tbody className="divide-y divide-line">{roles.map((r) => (
              <tr key={r.id} className={cx('hover:bg-surface-2', r.status === 'Inactive' && 'opacity-60')}>
                <th scope="row" className="sticky start-0 z-10 bg-surface px-5 py-2.5 text-start font-medium"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />{r.name}{r.type === 'Custom' && <span className="text-[11px] font-semibold uppercase text-ink-3">custom</span>}{r.status === 'Inactive' && <span className="text-[11px] font-semibold uppercase text-error-700">inactive</span>}</span></th>
                {CATS.map((c) => { const l = levelOf(r.perms, c.id); return <td key={c.id} className="px-2 text-center"><button onClick={() => setOpen(r)} aria-label={`${r.name}, ${c.label}: ${l}`} className={cx('cursor-pointer rounded-full', focusRing)}><LevelChip l={l} compact /></button></td>; })}
                <td className="px-3 text-end"><Button size="sm" variant="ghost" onClick={() => setOpen(r)}>Details</Button></td>
              </tr>))}</tbody></table></div>)}
        <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">Questions, Exams, Marketplace, Finance and Analytics take effect when those modules are available. No organization role includes VCS platform permissions.</p>
      </Panel>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.name} · detailed permissions` : ''} icon="key" tone="brand" size="lg" footer={<><Button variant="outline" onClick={() => { const r = open!; setOpen(null); o.go({ page: 'roles', view: 'role', id: r.id }); }}>Open role</Button><Button onClick={() => setOpen(null)}>Close</Button></>}>
        {open && <div className="-mx-5 -my-2"><PermissionView perms={open.perms} /></div>}
      </Modal>
    </>
  );
}

/* ---------------- screen 20 · role assignment ---------------- */
export function AssignPage() {
  const o = useOrg();
  const guard = useGuard();
  const [mid, setMid] = useState<string | null>(o.route.filter?.member ?? null);
  const [rid, setRid] = useState<string | null>(o.route.id ?? null);
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [last, setLast] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const [ack, setAck] = useState(false);
  if (!o.can('team.role')) return <><RolesHead /><RolesTabs /><NoPermission perm="team.role" what="assign roles" /></>;
  const m = o.members.find((x) => x.id === mid);
  const cur = m ? o.roleById(m.roleId) : null;
  const next = rid ? o.roleById(rid) : null;
  const why = m ? guard(m, 'role') : null;
  const err = { m: !m ? 'Choose a member' : why ?? undefined, r: !next ? 'Choose a role' : m && next && next.id === m.roleId ? 'This member already has this role' : undefined };
  const review = () => { setTouched(true); if (err.m || err.r) return; if (m && o.isLastOwner(m) && next!.id !== 'owner') { setLast(true); return; } setAck(false); setConfirm(true); };
  const commit = () => {
    if (!ack) return;
    o.setMembers((ms) => ms.map((x) => (x.id === m!.id ? { ...x, roleId: next!.id } : x)));
    o.logRole({ kind: 'Role revoked', role: cur!.name, target: nameOf(m!.userId) });
    o.logRole({ kind: 'Role assigned', role: next!.name, target: nameOf(m!.userId), detail: `Previously ${cur!.name}` });
    o.log({ kind: 'role', text: `assigned ${next!.name} to ${nameOf(m!.userId)}`, target: nameOf(m!.userId), detail: `${cur!.name} → ${next!.name}` });
    setConfirm(false); o.toast({ tone: 'success', title: 'Role assignment recorded in this prototype', body: 'Permissions are not enforced by this prototype.' });
    o.go({ page: 'team', view: 'member', id: m!.id });
  };
  return (
    <>
      <RolesHead /><RolesTabs /><SuspendedNote />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title="Assign a role">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Member" htmlFor="a-m" required error={touched ? err.m : undefined}><Select id="a-m" value={mid} invalid={touched && !!err.m} onChange={(v) => { setMid(v); setTouched(false); }} options={o.members.map((x) => ({ value: x.id, label: `${nameOf(x.userId)}${x.userId === o.me.id ? ' (you)' : ''}`, hint: `${o.roleById(x.roleId).name} · ${x.status}` }))} /></Field>
            <Field label="New role" htmlFor="a-r" required error={touched ? err.r : undefined}><Select id="a-r" value={rid} invalid={touched && !!err.r} onChange={(v) => { setRid(v); setTouched(false); }} options={o.roles.filter((r) => r.status === 'Active' && !(r.id === 'owner' && o.myRole?.id !== 'owner')).map((r) => ({ value: r.id, label: r.name, hint: r.type === 'Custom' ? 'Custom' : undefined }))} /></Field>
          </div>
          {m && <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-control border border-line p-3"><p className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Current role</p><div className="mt-1.5"><RoleTag r={cur!} onClick={() => o.go({ page: 'roles', view: 'role', id: cur!.id })} /></div><p className="mt-2 text-[12px] text-ink-3">{cur!.desc}</p></div>
            <div className={cx('rounded-control border p-3', next ? 'border-brand bg-brand-50/40' : 'border-dashed border-line')}><p className="text-[12px] font-medium uppercase tracking-wide text-ink-3">New role</p>{next ? <><div className="mt-1.5"><RoleTag r={next} /></div><p className="mt-2 text-[12px] text-ink-3">{next.desc}</p></> : <p className="mt-1.5 text-[13px] text-ink-3">Choose a role</p>}</div>
          </div>}
          {m && o.isLastOwner(m) && <div className="mt-4"><Alert tone="warning" title="Last active owner">{nameOf(m.userId)} is the only active owner. You’ll need to transfer ownership before assigning another role.</Alert></div>}
          {m && m.status !== 'Active' && <div className="mt-4"><Alert tone="info" title={`Membership is ${m.status.toLowerCase()}`}>The new role takes effect when the membership is active.</Alert></div>}
          {m && next && next.id !== m.roleId && <div className="mt-4"><ChangeSummary from={cur!} to={next} diff={permDiff(cur!.perms, next.perms)} who={nameOf(m.userId)} /></div>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">{m && <Button variant="outline" onClick={() => o.go({ page: 'team', view: 'member', id: m.id })}>View member</Button>}<Button onClick={review}>Review assignment</Button></div>
        </Panel>
        <aside className="space-y-5"><PlatformNote />
          <Panel title="Rules"><ul className="space-y-2 text-[13px] text-ink-2">
            <li className="flex gap-2"><Icon name="shield" size={14} className="mt-0.5 shrink-0 text-brand-dark" />Only an owner can assign or remove the Owner role.</li>
            <li className="flex gap-2"><Icon name="shield" size={14} className="mt-0.5 shrink-0 text-brand-dark" />The last active owner keeps the role until ownership is transferred.</li>
            <li className="flex gap-2"><Icon name="shield" size={14} className="mt-0.5 shrink-0 text-brand-dark" />Inactive roles can’t be assigned.</li>
            <li className="flex gap-2"><Icon name="shield" size={14} className="mt-0.5 shrink-0 text-brand-dark" />Every assignment is recorded in the change history.</li></ul></Panel>
        </aside>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm role assignment" icon="key" tone="brand" size="md" footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button disabled={!ack} onClick={commit}>Assign role</Button></>}>
        {m && next && <div className="space-y-3 text-[14px] text-ink-2"><p><b>{nameOf(m.userId)}</b>: {cur!.name} → <b>{next.name}</b></p>
          <p className="text-[13px]">Impact: {permDiff(cur!.perms, next.perms).added.length} permissions gained, {permDiff(cur!.perms, next.perms).removed.length} removed. Their VCS account and other memberships are unaffected.</p>
          <Checkbox checked={ack} onChange={setAck} label="I confirm this role change." /></div>}
      </Modal>
      <LastOwnerDialog open={last} action="change the role of" onClose={() => setLast(false)} onTransfer={() => { setLast(false); setTransfer(true); }} />
      <TransferDialog open={transfer} onClose={() => setTransfer(false)} />
    </>
  );
}

/* ---------------- screen 21 · role change history ---------------- */
const KIND_TONE: Record<RoleEvent['kind'], 'success' | 'error' | 'info' | 'brand' | 'neutral' | 'warning'> = { 'Role created': 'brand', 'Role updated': 'info', 'Permission added': 'success', 'Permission removed': 'error', 'Role assigned': 'success', 'Role revoked': 'warning', 'Role deactivated': 'neutral', 'Role activated': 'success' };
export function HistoryPage() {
  const o = useOrg();
  const loading = useLoading(`rh-${o.org.id}`);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string | null>(null);
  const [admin, setAdmin] = useState<string | null>(null);
  if (!o.can('team.view')) return <NoPermission perm="team.view" what="view role history" />;
  const all = o.dataMode === 'empty' ? [] : o.roleHistory.filter((e) => e.orgId === o.org.id).sort((a, b) => (a.at < b.at ? 1 : -1));
  const rows = all.filter((e) => (!kind || e.kind === kind) && (!admin || e.admin === admin) && (!q || `${e.role} ${e.target ?? ''} ${e.detail ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <RolesHead /><RolesTabs />
      <Panel pad={false} title="Role change history" actions={<Badge tone="neutral"><Icon name="lock" size={11} className="me-1 inline" />Read-only</Badge>}>
        <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center">
          <SearchField value={q} onChange={setQ} placeholder="Search role, member or detail" className="md:w-72" />
          <div className="grid flex-1 grid-cols-2 gap-2 md:max-w-lg"><Select value={kind} onChange={(v) => setKind(v || null)} placeholder="All changes" options={[{ value: '', label: 'All changes' }, ...Object.keys(KIND_TONE).map((k) => ({ value: k, label: k }))]} /><Select value={admin} onChange={(v) => setAdmin(v || null)} placeholder="Any administrator" options={[{ value: '', label: 'Any administrator' }, ...[...new Set(all.map((e) => e.admin))].map((a) => ({ value: a, label: a }))]} /></div>
        </div>
        {loading ? <TableSkeleton rows={6} cols={5} /> : !all.length ? <EmptyState icon="clock" title="No role changes yet" body="Role creation, edits and assignments will be listed here." /> : !rows.length ? <NoResults q={q} filtered={!q} onClear={() => { setQ(''); setKind(null); setAdmin(null); }} /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-[13px]">
            <thead className="border-b border-line bg-surface-2/60"><tr>{['Date & time', 'Change', 'Role', 'Member', 'Detail', 'Changed by'].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{rows.map((e) => (
              <tr key={e.id}><td className="whitespace-nowrap px-4 py-2.5 tabular text-ink-2">{fmtDT(e.at)}</td><td className="px-4"><Badge tone={KIND_TONE[e.kind]}>{e.kind}</Badge></td><td className="px-4 font-medium">{e.role}</td><td className="px-4">{e.target ?? '—'}</td><td className="px-4 text-ink-2">{e.detail ?? '—'}</td><td className="px-4">{e.admin}</td></tr>))}</tbody></table></div>)}
        <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">History can’t be edited or deleted. VCS keeps it for audit.</p>
      </Panel>
    </>
  );
}
export { RolesTabs };
