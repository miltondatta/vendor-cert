/* VCS · M4 · User Management — list, filters, bulk actions, user details (5 tabs), create, edit, import, account-action dialogs.
   One global identity per person: creating a user never duplicates an existing email, and memberships are managed separately from the account. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, Pagination, RadioGroup, SearchField, Select, Stepper, TextInput, Textarea, cx, focusRing, type MenuItem } from '@/components/ui';
import { ADMIN, TODAY, daysAgo, fmtD, fullName, relD, type AccountStatus, type AdminUser, type UserType } from '@/data/domain/admin';
import { AccountBadge, ActivityList, AdminHeader, ConfirmDialog, DL, IdText, LoadError, MemberBadge, NoResults, NotesPanel, OrgLogo, Panel, StatStrip, TabStrip, TableSkeleton, TypeLabel, VerifiedBadge, orgById, useAdmin, useLoading, userById, type UserDialog, type UserFilters, type UserTab } from '@/features/admin/core/kit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const EMPTY_UF: UserFilters = { q: '', type: [], status: [], verified: 'any', org: '', registered: 'any', login: 'any' };
const TYPES: UserType[] = ['Candidate', 'Academy Member', 'Corporate Member', 'Platform Admin'];
const STATUSES: AccountStatus[] = ['Active', 'Pending', 'Suspended', 'Inactive'];
type Col = 'email' | 'type' | 'org' | 'status' | 'verified' | 'registered' | 'login';
const COLS: { id: Col; label: string }[] = [{ id: 'email', label: 'Email' }, { id: 'type', label: 'User type' }, { id: 'org', label: 'Organization' }, { id: 'status', label: 'Account status' }, { id: 'verified', label: 'Email verification' }, { id: 'registered', label: 'Registration date' }, { id: 'login', label: 'Last login' }];
type SortK = 'name' | 'status' | 'registered' | 'login';

/* ================= account-action dialogs (shared by list, bulk and details) ================= */
export function useUserActions() {
  const { setUsers, log, toast } = useAdmin();
  const apply = (ids: string[], patch: Partial<AdminUser>, verb: string, reason?: string) => {
    setUsers((us) => us.map((u) => (ids.includes(u.id) ? { ...u, ...patch } : u)));
    ids.forEach((id) => log({ kind: 'admin', text: `${verb}${reason ? ` — “${reason}”` : ''}`, status: patch.status, target: { kind: 'user', id } }));
  };
  return {
    suspend: (ids: string[], reason: string) => { apply(ids, { status: 'Suspended' }, 'suspended the account', reason); toast({ tone: 'success', title: ids.length > 1 ? `${ids.length} accounts suspended` : 'Account suspended', body: 'Prototype — no real account changed. Organization memberships were left as they are.' }); },
    activate: (ids: string[], reason: string) => { apply(ids, { status: 'Active', locked: false }, 'activated the account', reason); toast({ tone: 'success', title: ids.length > 1 ? `${ids.length} accounts activated` : 'Account activated', body: 'Prototype — the user can sign in again.' }); },
    deactivate: (ids: string[], reason: string) => { apply(ids, { status: 'Inactive' }, 'deactivated the account', reason); toast({ tone: 'success', title: 'Account deactivated', body: 'History, purchases and exam records are kept.' }); },
    resend: (ids: string[]) => { ids.forEach((id) => log({ kind: 'admin', text: 'resent the verification email', target: { kind: 'user', id } })); toast({ tone: 'success', title: ids.length > 1 ? `Reminders queued for ${ids.length} users` : 'Verification email resent', body: 'Prototype — no email was sent.' }); },
  };
}

export function UserActionDialog({ kind, users, onClose }: { kind: UserDialog | 'bulk-activate' | 'bulk-suspend' | 'bulk-remind' | null; users: AdminUser[]; onClose: () => void }) {
  const a = useUserActions();
  const ids = users.map((u) => u.id);
  const who = users.length === 1 ? <b className="font-semibold text-ink">{fullName(users[0])}</b> : <b className="font-semibold text-ink">{users.length} selected users</b>;
  const done = (f: () => void) => { f(); onClose(); };
  const common = { open: true, onClose };
  if (!kind || kind === 'edit' || !users.length) return null;
  if (kind === 'suspend' || kind === 'bulk-suspend') {
    const already = users.filter((u) => u.status === 'Suspended').length;
    return <ConfirmDialog {...common} title={users.length > 1 ? `Suspend ${users.length} accounts?` : 'Suspend account?'} icon="lock" tone="error" destructive confirmLabel={users.length > 1 ? `Suspend ${users.length - already} accounts` : 'Suspend account'} reason="required" reasonLabel="Reason for suspension"
      body={<>You’re about to suspend {who}.{already > 0 && ` ${already} already suspended will be skipped.`}</>}
      consequences={['They can’t sign in to VCS or any organization workspace until reactivated.', 'Organization memberships, purchases, exam results and history are kept unchanged.', 'Each user receives the standard suspension notice. The reason stays internal.']}
      onConfirm={(r) => done(() => a.suspend(users.filter((u) => u.status !== 'Suspended').map((u) => u.id), r))} />;
  }
  if (kind === 'activate' || kind === 'bulk-activate') {
    const unverified = users.filter((u) => !u.verified).length;
    return <ConfirmDialog {...common} title={users.length > 1 ? `Activate ${users.length} accounts?` : 'Activate account?'} icon="check-circle" tone="success" confirmLabel={users.length > 1 ? `Activate ${users.length} accounts` : 'Activate account'} reason="optional" reasonLabel="Note"
      body={<>{who} will be able to sign in again.</>}
      consequences={['Sign-in is restored and any temporary lock is cleared.', 'Organization access still depends on each membership’s own status — this does not re-enable suspended memberships.', ...(unverified ? [`${unverified} of these users haven’t verified their email and will be asked to verify on next sign-in.`] : [])]}
      onConfirm={(r) => done(() => a.activate(ids, r))} />;
  }
  if (kind === 'deactivate') return <ConfirmDialog {...common} title="Deactivate account?" icon="x-circle" tone="warning" confirmLabel="Deactivate account" reason="required" reasonLabel="Reason for deactivation"
    body={<>Deactivation is for accounts that should no longer be used — for example at the user’s own request. It is <b className="font-semibold text-ink">not deletion</b>.</>}
    consequences={['The user can’t sign in; the account is marked Inactive.', 'Purchases, exam attempts, certificates, invoices and audit history are kept for record-keeping.', 'An administrator can reactivate the account later.']}
    onConfirm={(r) => done(() => a.deactivate(ids, r))} />;
  return <ConfirmDialog {...common} title={users.length > 1 ? `Send verification reminders to ${users.length} users?` : 'Resend verification email?'} icon="mail" tone="info" confirmLabel={users.length > 1 ? 'Send reminders' : 'Resend email'}
    body={users.length > 1 ? <>{who} — reminders go only to users whose email isn’t verified yet ({users.filter((u) => !u.verified).length}).</> : <>A new verification link will be sent to <b className="font-semibold text-ink">{users[0].email}</b>.</>}
    consequences={['Earlier verification links stop working.', 'The new link expires after 24 hours.', 'Users are limited to 5 verification emails per day.']}
    onConfirm={() => done(() => a.resend(users.filter((u) => !u.verified).map((u) => u.id)))} />;
}

/* ================= list ================= */
export function UsersPage({ filter, select, bulk }: { filter?: Partial<UserFilters>; select?: string[]; bulk?: 'activate' | 'suspend' }) {
  const { go, users, orgs, dataMode, toast } = useAdmin();
  const [f, setF] = useState<UserFilters>({ ...EMPTY_UF, ...filter });
  const [showFilters, setShowFilters] = useState(!!filter && Object.keys(filter).some((k) => k !== 'q'));
  const [sort, setSort] = useState<{ k: SortK; d: 1 | -1 }>({ k: 'registered', d: -1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>(select ?? []);
  const [cols, setCols] = useState<Col[]>(COLS.map((c) => c.id));
  const [dialog, setDialog] = useState<{ kind: Parameters<typeof UserActionDialog>[0]['kind']; ids: string[] } | null>(bulk ? { kind: bulk === 'activate' ? 'bulk-activate' : 'bulk-suspend', ids: select ?? [] } : null);
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`users-${retry}`);
  useEffect(() => setPage(1), [f, size]);
  const all = dataMode === 'empty' ? [] : users;
  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const r = all.filter((u) => (!q || `${fullName(u)} ${u.email} ${u.id}`.toLowerCase().includes(q))
      && (!f.type.length || f.type.includes(u.type)) && (!f.status.length || f.status.includes(u.status))
      && (f.verified === 'any' || (f.verified === 'yes') === u.verified)
      && (!f.org || (f.org === 'none' ? !u.memberships.length : u.memberships.some((m) => m.orgId === f.org)))
      && (f.registered === 'any' || daysAgo(u.registered) <= Number(f.registered))
      && (f.login === 'any' || (f.login === 'never' ? !u.lastLogin : f.login === '90+' ? daysAgo(u.lastLogin) > 90 && !!u.lastLogin : daysAgo(u.lastLogin) <= Number(f.login))));
    const key = (u: AdminUser) => sort.k === 'name' ? fullName(u) : sort.k === 'status' ? u.status : sort.k === 'registered' ? u.registered : u.lastLogin ?? '';
    return r.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * sort.d);
  }, [all, f, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const visible = rows.slice((page - 1) * size, page * size);
  const filterCount = f.type.length + f.status.length + (f.verified !== 'any' ? 1 : 0) + (f.org ? 1 : 0) + (f.registered !== 'any' ? 1 : 0) + (f.login !== 'any' ? 1 : 0);
  const selUsers = users.filter((u) => sel.includes(u.id));
  const allOn = visible.length > 0 && visible.every((u) => sel.includes(u.id));
  const someOn = visible.some((u) => sel.includes(u.id));
  const count = (p: (u: AdminUser) => boolean) => all.filter(p).length;
  const toggleStatus = (s: AccountStatus) => setF({ ...f, status: f.status.length === 1 && f.status[0] === s ? [] : [s] });
  const orgOpts = [{ value: '', label: 'Any organization' }, { value: 'none', label: 'No organization (candidates)' }, ...orgs.map((o) => ({ value: o.id, label: o.name }))];
  const Th = ({ k, label, className }: { k?: SortK; label: string; className?: string }) => (
    <th scope="col" aria-sort={k && sort.k === k ? (sort.d === 1 ? 'ascending' : 'descending') : undefined} className={cx('whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3', className)}>
      {k ? <button onClick={() => setSort({ k, d: sort.k === k ? (-sort.d as 1 | -1) : 1 })} className={cx('inline-flex items-center gap-1 hover:text-ink cursor-pointer', focusRing)}>{label}<Icon name={sort.k === k ? (sort.d === 1 ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={12} className={sort.k === k ? 'text-brand-dark' : 'opacity-50'} /></button> : label}
    </th>
  );
  const rowMenu = (u: AdminUser): MenuItem[] => [
    { label: 'View details', icon: 'eye', onSelect: () => go({ name: 'user', id: u.id }) },
    { label: 'Edit user', icon: 'edit', onSelect: () => go({ name: 'user', id: u.id, dialog: 'edit' }) },
    ...(!u.verified ? [{ label: 'Resend verification', icon: 'mail' as const, onSelect: () => setDialog({ kind: 'resend', ids: [u.id] }) }] : []),
    { label: '', divider: true },
    u.status === 'Suspended' || u.status === 'Inactive' ? { label: 'Activate account', icon: 'check-circle', onSelect: () => setDialog({ kind: 'activate', ids: [u.id] }) } : { label: 'Suspend account', icon: 'lock', danger: true, onSelect: () => setDialog({ kind: 'suspend', ids: [u.id] }), disabled: u.id === ADMIN.id },
  ];
  const orgCell = (u: AdminUser) => {
    if (!u.memberships.length) return <span className="text-[13px] text-ink-3">{u.type === 'Platform Admin' ? 'VCS Platform' : '—'}</span>;
    const o = orgById(orgs, u.memberships[0].orgId);
    return <span className="flex items-center gap-1.5 text-[13px]"><button onClick={(e) => { e.stopPropagation(); go({ name: 'org', id: o!.id }); }} className={cx('max-w-[160px] truncate font-medium text-ink-2 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{o?.name}</button>{u.memberships.length > 1 && <Badge tone="neutral">+{u.memberships.length - 1}</Badge>}</span>;
  };

  return (
    <>
      <AdminHeader title="User Management" description="Every person on VCS has one global account. Organization memberships and roles are attached to that account — never copied."
        actions={<>
          <Menu items={[{ label: 'Export all (CSV)', icon: 'download', onSelect: () => toast({ tone: 'success', title: 'Export started', body: `${rows.length} users · prototype, no file is created.` }) }, { label: 'Export all (Excel)', icon: 'download', onSelect: () => toast({ tone: 'success', title: 'Export started', body: 'Prototype — no file is created.' }) }]} trigger={({ toggle, open }) => <Button variant="outline" leftIcon="download" onClick={toggle} aria-expanded={open}>Export</Button>} />
          <Button variant="outline" leftIcon="upload" onClick={() => go({ name: 'user-import' })}>Import users</Button>
          <Button leftIcon="plus" onClick={() => go({ name: 'user-new' })}>Create user</Button></>} />

      <StatStrip loading={loading} items={[
        { label: 'Total users', value: all.length, icon: 'users', onClick: () => setF(EMPTY_UF), active: !filterCount && !f.q },
        { label: 'Active', value: count((u) => u.status === 'Active'), icon: 'check-circle', tone: 'bg-success-50 text-success-700', onClick: () => toggleStatus('Active'), active: f.status.join() === 'Active' },
        { label: 'Inactive', value: count((u) => u.status === 'Inactive'), icon: 'minus', tone: 'bg-surface-2 text-ink-2', onClick: () => toggleStatus('Inactive'), active: f.status.join() === 'Inactive' },
        { label: 'Suspended', value: count((u) => u.status === 'Suspended'), icon: 'lock', tone: 'bg-error-50 text-error-700', onClick: () => toggleStatus('Suspended'), active: f.status.join() === 'Suspended' },
        { label: 'Pending verification', value: count((u) => !u.verified), icon: 'mail', tone: 'bg-warning-50 text-warning-700', onClick: () => setF({ ...f, verified: f.verified === 'no' ? 'any' : 'no' }), active: f.verified === 'no' },
      ]} />

      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search name, email or user ID" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button variant={showFilters ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters{filterCount > 0 && <Badge tone="brand" className="ms-1">{filterCount}</Badge>}</Button>
            <Menu width="w-60" header={<p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Visible columns</p>}
              items={COLS.map((c) => ({ label: c.label, checked: cols.includes(c.id), onSelect: () => setCols(cols.includes(c.id) ? cols.filter((x) => x !== c.id) : [...cols, c.id]) }))}
              trigger={({ toggle, open }) => <Button variant="outline" size="sm" leftIcon="sliders" onClick={toggle} aria-expanded={open}>Columns</Button>} />
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <FilterChips label="User type" options={TYPES} value={f.type} onChange={(type) => setF({ ...f, type })} className="sm:col-span-2 xl:col-span-2" />
            <FilterChips label="Account status" options={STATUSES} value={f.status} onChange={(status) => setF({ ...f, status })} className="sm:col-span-2 xl:col-span-2" />
            <Field label="Email verification" htmlFor="f-ver"><Select id="f-ver" value={f.verified} onChange={(verified) => setF({ ...f, verified })} options={[{ value: 'any', label: 'Any' }, { value: 'yes', label: 'Verified' }, { value: 'no', label: 'Unverified' }]} /></Field>
            <Field label="Organization" htmlFor="f-org"><Select id="f-org" value={f.org} onChange={(org) => setF({ ...f, org })} options={orgOpts} /></Field>
            <Field label="Registration date" htmlFor="f-reg"><Select id="f-reg" value={f.registered} onChange={(registered) => setF({ ...f, registered })} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '365', label: 'Last 12 months' }]} /></Field>
            <Field label="Last login" htmlFor="f-login"><Select id="f-login" value={f.login} onChange={(login) => setF({ ...f, login })} options={[{ value: 'any', label: 'Any time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90+', label: 'More than 90 days ago' }, { value: 'never', label: 'Never signed in' }]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!filterCount} onClick={() => setF({ ...EMPTY_UF, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk actions">
            <p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p>
            <Button size="sm" variant="outline" leftIcon="check-circle" onClick={() => setDialog({ kind: 'bulk-activate', ids: sel })}>Activate</Button>
            <Button size="sm" variant="outline" leftIcon="lock" onClick={() => setDialog({ kind: 'bulk-suspend', ids: sel })}>Suspend</Button>
            <Button size="sm" variant="outline" leftIcon="mail" disabled={!selUsers.some((u) => !u.verified)} onClick={() => setDialog({ kind: 'bulk-remind', ids: sel })}>Send verification reminders</Button>
            <Button size="sm" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: `Exporting ${sel.length} users`, body: 'Prototype — no file is created.' })}>Export selected</Button>
            <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear selection</Button>
          </div>
        )}

        {dataMode === 'error' ? <LoadError what="users" onRetry={() => setRetry(retry + 1)} />
          : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="users" title="No users yet" body="People appear here when they register, accept an invitation, or are created by an administrator." action={<Button leftIcon="plus" onClick={() => go({ name: 'user-new' })}>Create user</Button>} />
          : !rows.length ? <NoResults q={f.q} filtered={filterCount > 0} onClear={() => setF(filterCount ? { ...EMPTY_UF, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && someOn} onChange={() => setSel(allOn ? sel.filter((id) => !visible.some((u) => u.id === id)) : [...new Set([...sel, ...visible.map((u) => u.id)])])} label={<span className="sr-only">Select all on this page</span>} /></th>
                  <Th k="name" label="User" />{cols.includes('email') && <Th label="Email" />}{cols.includes('type') && <Th label="User type" />}{cols.includes('org') && <Th label="Organization" />}{cols.includes('status') && <Th k="status" label="Account status" />}{cols.includes('verified') && <Th label="Email" />}{cols.includes('registered') && <Th k="registered" label="Registered" />}{cols.includes('login') && <Th k="login" label="Last login" />}<th className="w-12"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {visible.map((u) => { const on = sel.includes(u.id); return (
                    <tr key={u.id} className={cx('transition-colors', on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                      <td className="px-3 py-2.5"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} label={<span className="sr-only">Select {fullName(u)}</span>} /></td>
                      <td className="px-3 py-2.5"><button onClick={() => go({ name: 'user', id: u.id })} className={cx('flex items-center gap-2.5 text-start cursor-pointer group', focusRing)}><Avatar name={fullName(u)} size={32} /><span className="min-w-0"><span className="block whitespace-nowrap text-[14px] font-medium text-ink group-hover:text-brand-dark group-hover:underline">{fullName(u)}</span><IdText>{u.id}</IdText></span></button></td>
                      {cols.includes('email') && <td className="max-w-[220px] truncate px-3 text-[13px] text-ink-2">{u.email}</td>}
                      {cols.includes('type') && <td className="px-3"><TypeLabel t={u.type} /></td>}
                      {cols.includes('org') && <td className="px-3">{orgCell(u)}</td>}
                      {cols.includes('status') && <td className="px-3"><AccountBadge s={u.status} /></td>}
                      {cols.includes('verified') && <td className="px-3"><VerifiedBadge v={u.verified} /></td>}
                      {cols.includes('registered') && <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-2">{fmtD(u.registered)}</td>}
                      {cols.includes('login') && <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{relD(u.lastLogin)}</td>}
                      <td className="px-2"><Menu items={rowMenu(u)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${fullName(u)}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {visible.map((u) => { const on = sel.includes(u.id); return (
                <li key={u.id} className={cx('flex gap-3 p-3', on && 'bg-brand-50/60')}>
                  <Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== u.id) : [...sel, u.id])} label={<span className="sr-only">Select {fullName(u)}</span>} />
                  <button onClick={() => go({ name: 'user', id: u.id })} className={cx('min-w-0 flex-1 text-start cursor-pointer', focusRing)}>
                    <span className="flex items-center gap-2"><Avatar name={fullName(u)} size={28} /><span className="truncate text-[14px] font-semibold">{fullName(u)}</span></span>
                    <span className="mt-1 block truncate text-[12px] text-ink-3">{u.email}</span>
                    <span className="mt-2 flex flex-wrap items-center gap-2"><AccountBadge s={u.status} /><TypeLabel t={u.type} />{!u.verified && <Badge tone="warning">Unverified</Badge>}</span>
                  </button>
                  <Menu items={rowMenu(u)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${fullName(u)}`} className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={18} /></button>} />
                </li>); })}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={pages} onPage={setPage} total={rows.length} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      <p className="mt-3 text-[12px] text-ink-3">Demonstration data · {users.length} sample users. Actions update this prototype only.</p>
      {dialog && <UserActionDialog kind={dialog.kind} users={users.filter((u) => dialog.ids.includes(u.id))} onClose={() => { setDialog(null); setSel([]); }} />}
    </>
  );
}

function FilterChips<T extends string>({ label, options, value, onChange, className }: { label: string; options: T[]; value: T[]; onChange: (v: T[]) => void; className?: string }) {
  return (
    <fieldset className={className}><legend className="mb-1.5 text-[13px] font-medium text-ink">{label}</legend>
      <div className="flex flex-wrap gap-1.5">{options.map((o) => { const on = value.includes(o); return (
        <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])} className={cx('inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium cursor-pointer', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}>{on && <Icon name="check" size={12} strokeWidth={2.5} />}{o}</button>); })}</div>
    </fieldset>
  );
}

/* ================= details ================= */
export function UserDetailPage({ id, tab = 'overview', dialog: d0 }: { id: string; tab?: UserTab; dialog?: UserDialog }) {
  const { go, users, orgs, activity, userNotes, toast, setUsers, log } = useAdmin();
  const u = userById(users, id);
  const [dialog, setDialog] = useState<UserDialog | null>(d0 ?? null);
  const loading = useLoading(`user-${id}`);
  if (!u) return <EmptyState icon="user" title="User not found" body="This account may have been merged or the link is out of date." action={<Button onClick={() => go({ name: 'users' })}>Back to users</Button>} />;
  const self = u.id === ADMIN.id;
  const setTab = (t: UserTab) => go({ name: 'user', id, tab: t });
  const history = [
    ...activity.filter((a) => a.target?.kind === 'user' && a.target.id === id),
    ...(u.lastLogin ? [{ id: 'h-login', at: u.lastLogin, actor: fullName(u), text: 'signed in', kind: 'security' as const }] : []),
    ...u.memberships.map((m, i) => ({ id: `h-m${i}`, at: `${m.joined}T10:00`, actor: fullName(u), text: `${m.status === 'Invited' ? 'was invited to' : m.status === 'Pending approval' ? 'applied to join' : 'joined'} ${orgById(orgs, m.orgId)?.name} as ${m.role}`, kind: 'org' as const, target: { kind: 'org' as const, id: m.orgId } })),
    ...(u.verified ? [{ id: 'h-ver', at: `${u.registered}T09:12`, actor: fullName(u), text: 'verified their email address', kind: 'user' as const }] : []),
    { id: 'h-reg', at: `${u.registered}T09:05`, actor: fullName(u), text: 'registered a VCS account', kind: 'user' as const },
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const secEvents: [string, string, string][] = [
    ...(u.locked ? [['Account locked after 5 failed sign-in attempts', `${(u.lastLogin ?? u.registered).slice(0, 10)} · 21:14`, 'error'] as [string, string, string]] : []),
    ...(u.lastLogin ? [[`Signed in from ${u.country}`, relD(u.lastLogin), 'neutral'] as [string, string, string]] : []),
    ...(u.mfa ? [['Two-step verification enabled (authenticator app)', fmtD(u.registered), 'success'] as [string, string, string]] : []),
    ...(u.verified ? [['Email verified', fmtD(u.registered), 'success'] as [string, string, string]] : [['Verification email sent', fmtD(u.registered), 'neutral'] as [string, string, string]]),
  ];
  const tabs: { value: UserTab; label: string; icon: 'user' | 'building' | 'clock' | 'shield' | 'message'; count?: number }[] = [
    { value: 'overview', label: 'Overview', icon: 'user' }, { value: 'memberships', label: 'Organization memberships', icon: 'building', count: u.memberships.length },
    { value: 'activity', label: 'Activity history', icon: 'clock' }, { value: 'security', label: 'Account security', icon: 'shield' }, { value: 'notes', label: 'Administrative notes', icon: 'message', count: (userNotes[id] ?? []).length },
  ];
  const more: MenuItem[] = [
    ...(!u.verified ? [{ label: 'Resend verification email', icon: 'mail' as const, onSelect: () => setDialog('resend') }] : []),
    u.status === 'Suspended' || u.status === 'Inactive' ? { label: 'Activate account', icon: 'check-circle', onSelect: () => setDialog('activate') } : { label: 'Suspend account', icon: 'lock', danger: true, disabled: self, onSelect: () => setDialog('suspend') },
    ...(u.status !== 'Inactive' ? [{ label: 'Deactivate account', icon: 'x-circle' as const, danger: true, disabled: self, onSelect: () => setDialog('deactivate') }] : []),
  ];
  return (
    <>
      <AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }}
        title={<span className="flex items-center gap-3"><Avatar name={fullName(u)} size={44} />{fullName(u)}</span>}
        meta={<><AccountBadge s={u.status} /><TypeLabel t={u.type} /></>}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><IdText>{u.id}</IdText><span>{u.email}</span>{self && <Badge tone="brand">This is you</Badge>}</span>}
        actions={<><Button variant="outline" leftIcon="edit" onClick={() => setDialog('edit')}>Edit user</Button><Menu items={more} trigger={({ toggle, open }) => <Button variant="outline" rightIcon="chevron-down" onClick={toggle} aria-expanded={open}>Account actions</Button>} /></>} />
      {u.status === 'Suspended' && <div className="mb-4"><Alert tone="error" title="This account is suspended">The person can’t sign in anywhere on VCS. Their organization memberships keep their own status. {(userNotes[id] ?? []).length > 0 && 'See Administrative notes for the reason.'}</Alert></div>}
      <TabStrip label="User details" tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-5">
        {loading ? <TableSkeleton rows={4} /> : <>
          {tab === 'overview' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
              <Panel><div className="flex flex-col items-center text-center"><Avatar name={fullName(u)} size={96} /><p className="mt-3 text-h3 font-semibold">{fullName(u)}</p><p className="text-[13px] text-ink-3">{u.type}</p><div className="mt-3"><AccountBadge s={u.status} /></div>
                <Button variant="ghost" size="sm" className="mt-3" onClick={() => toast({ tone: 'info', title: 'Profile photo', body: 'Users manage their own photo. Admins can remove an inappropriate one (prototype).' })}>Remove photo</Button></div></Panel>
              <Panel title="Global account" actions={<span className="text-[12px] text-ink-3">Applies across all of VCS</span>}>
                <DL rows={[['Full name', fullName(u)], ['Email', u.email], ['Phone number', u.phone], ['User ID', <span className="inline-flex items-center gap-1.5 font-mono text-[13px]">{u.id}<Icon name="lock" size={12} className="text-ink-3" /></span>], ['Account status', <AccountBadge s={u.status} />], ['Email verification', <VerifiedBadge v={u.verified} />], ['Registration date', fmtD(u.registered)], ['Last login', u.lastLogin ? `${fmtD(u.lastLogin)} · ${u.lastLogin.slice(11)}` : 'Never signed in'], ['Country', u.country], ['Organizations', u.memberships.length ? `${u.memberships.length} membership${u.memberships.length > 1 ? 's' : ''}` : 'None — candidate accounts don’t need one']]} />
              </Panel>
            </div>
          )}
          {tab === 'memberships' && (
            <Panel pad={false} title="Organization memberships" actions={<span className="text-[12px] text-ink-3">Each membership has its own role and status</span>}>
              {u.type === 'Platform Admin' && <div className="border-b border-line bg-brand-50 px-5 py-3 text-[13px] text-brand-dark"><Icon name="shield" size={14} className="me-1 inline" />Platform Admin access comes from the VCS platform role, not from an organization membership.</div>}
              {!u.memberships.length ? <EmptyState compact icon="building" title="No organization memberships" body={u.type === 'Candidate' ? 'Candidates practise on their own and don’t need an organization. They join one by invitation or by registering as an Academy.' : 'This account isn’t a member of any organization.'} />
                : <ul className="divide-y divide-line">{u.memberships.map((m) => { const o = orgById(orgs, m.orgId)!; return (
                  <li key={m.orgId} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                    <OrgLogo o={o} />
                    <div className="min-w-0 flex-1"><button onClick={() => go({ name: 'org', id: o.id })} className={cx('text-[14px] font-semibold text-ink hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{o.name}</button>
                      <p className="text-[13px] text-ink-3">{o.type} organization · Role: <b className="font-medium text-ink-2">{m.role}</b> · Joined {fmtD(m.joined)}</p></div>
                    <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] uppercase tracking-wide text-ink-3">Membership</span><MemberBadge s={m.status} /><Button size="sm" variant="ghost" rightIcon="arrow-right" onClick={() => go({ name: 'org', id: o.id, tab: 'members' })}>Open</Button></div>
                  </li>); })}</ul>}
              <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3">Memberships are added by organization invitations or from Organization Management. Changing one never changes this person’s global account status.</p>
            </Panel>
          )}
          {tab === 'activity' && <Panel title="Activity history" actions={<Badge tone="neutral">{history.length} events</Badge>}><ActivityList items={history} /><p className="mt-2 text-[12px] text-ink-3">History is read-only and kept for audit.</p></Panel>}
          {tab === 'security' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Panel title="Security status">
                <ul className="divide-y divide-line">
                  {[['Email verification', <VerifiedBadge v={u.verified} />, !u.verified && <Button size="sm" variant="outline" onClick={() => setDialog('resend')}>Resend email</Button>],
                    ['Two-step verification', u.mfa ? <Badge tone="success" dot>On</Badge> : <Badge tone="neutral">Off</Badge>, u.type === 'Platform Admin' ? <span className="text-[12px] text-ink-3">Required for admins</span> : !u.mfa && <span className="text-[12px] text-ink-3">Optional for this role</span>],
                    ['Account lock', u.locked ? <Badge tone="error" dot>Locked</Badge> : <Badge tone="success" dot>Not locked</Badge>, u.locked && <Button size="sm" variant="outline" onClick={() => { setUsers((us) => us.map((x) => (x.id === id ? { ...x, locked: false } : x))); log({ kind: 'admin', text: 'unlocked the account', target: { kind: 'user', id } }); toast({ tone: 'success', title: 'Account unlocked', body: 'Prototype only.' }); }}>Unlock</Button>],
                    ['Password', <span className="text-[13px] text-ink-2">Managed by the user</span>, <Button size="sm" variant="outline" onClick={() => toast({ tone: 'success', title: 'Password reset link sent', body: 'The user chooses a new password. Admins never see or set passwords (prototype).' })}>Send reset link</Button>],
                  ].map(([k, v, a], i) => <li key={i} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"><span className="w-40 text-[13px] text-ink-3">{k}</span><span className="flex-1">{v}</span>{a}</li>)}
                </ul>
              </Panel>
              <Panel title="Recent security events"><ul className="space-y-3">{secEvents.map(([t, when, tone], i) => <li key={i} className="flex gap-3"><Icon name={tone === 'error' ? 'alert' : tone === 'success' ? 'check-circle' : 'info'} size={17} className={cx('mt-0.5 shrink-0', tone === 'error' ? 'text-error' : tone === 'success' ? 'text-success' : 'text-ink-3')} /><div><p className="text-[14px]">{t}</p><p className="text-[12px] text-ink-3">{when}</p></div></li>)}</ul>
                <p className="mt-4 text-[12px] text-ink-3">IP addresses and device fingerprints are kept in the audit log (later milestone) and aren’t shown here.</p></Panel>
            </div>
          )}
          {tab === 'notes' && <NotesPanel kind="user" id={id} />}
        </>}
      </div>
      {dialog === 'edit' && <EditUserModal u={u} onClose={() => setDialog(null)} />}
      {dialog && dialog !== 'edit' && <UserActionDialog kind={dialog} users={[u]} onClose={() => setDialog(null)} />}
    </>
  );
}

/* ================= edit ================= */
function EditUserModal({ u, onClose }: { u: AdminUser; onClose: () => void }) {
  const { setUsers, log, addNote, toast } = useAdmin();
  const [f, setF] = useState({ first: u.first, last: u.last, phone: u.phone, email: u.email, status: u.status as string, note: '' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const e = { first: !f.first.trim() ? 'Enter a first name' : '', last: !f.last.trim() ? 'Enter a last name' : '', email: !EMAIL_RE.test(f.email) ? 'Enter a valid email address' : '', phone: f.phone && !/^\+?[\d\s()-]{7,}$/.test(f.phone) ? 'Enter a valid phone number, with country code' : '', note: f.status !== u.status && f.note.trim().length < 10 ? 'Explain the status change (at least 10 characters)' : '' };
  const bad = Object.values(e).some(Boolean);
  const emailChanged = f.email !== u.email;
  const save = async () => {
    if (bad) { setTouched(true); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 700)); setBusy(false);
    setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, first: f.first.trim(), last: f.last.trim(), phone: f.phone, email: f.email, verified: emailChanged ? false : x.verified, status: f.status as AccountStatus } : x)));
    log({ kind: 'admin', text: `updated the user profile${f.status !== u.status ? ` and set status to ${f.status}` : ''}`, status: f.status !== u.status ? f.status : undefined, target: { kind: 'user', id: u.id } });
    if (f.note.trim()) addNote('user', u.id, f.note.trim());
    toast({ tone: 'success', title: 'User updated', body: emailChanged ? 'A verification link was sent to the new email (prototype).' : 'Prototype — no real record changed.' });
    onClose();
  };
  const t = (k: keyof typeof e) => (touched ? e[k] || undefined : undefined);
  return (
    <Modal open onClose={onClose} title={`Edit ${fullName(u)}`} description="Changes apply to this person’s global VCS account." size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>Save changes</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-ink-3 sm:col-span-2">Personal information</p>
        <Field label="First name" htmlFor="eu-first" required error={t('first')}><TextInput id="eu-first" value={f.first} invalid={!!t('first')} onChange={(x) => setF({ ...f, first: x.target.value })} /></Field>
        <Field label="Last name" htmlFor="eu-last" required error={t('last')}><TextInput id="eu-last" value={f.last} invalid={!!t('last')} onChange={(x) => setF({ ...f, last: x.target.value })} /></Field>
        <p className="mt-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3 sm:col-span-2">Contact details</p>
        <Field label="Email address" htmlFor="eu-email" required error={t('email')} hint={emailChanged ? 'The new address must be verified before it’s used for sign-in.' : undefined}><TextInput id="eu-email" type="email" value={f.email} invalid={!!t('email')} onChange={(x) => setF({ ...f, email: x.target.value })} /></Field>
        <Field label="Phone number" htmlFor="eu-phone" optional error={t('phone')}><TextInput id="eu-phone" type="tel" dir="ltr" value={f.phone} invalid={!!t('phone')} onChange={(x) => setF({ ...f, phone: x.target.value })} /></Field>
        <p className="mt-2 text-[12px] font-semibold uppercase tracking-wider text-ink-3 sm:col-span-2">Account</p>
        <Field label="Account status" htmlFor="eu-status"><Select id="eu-status" value={f.status} onChange={(status) => setF({ ...f, status })} options={STATUSES.map((s) => ({ value: s, label: s }))} disabled={u.id === ADMIN.id} /></Field>
        <div className="rounded-control border border-line bg-surface-2 p-3 text-[13px]"><p className="flex items-center gap-1.5 font-medium"><Icon name="lock" size={13} />Can’t be changed</p><p className="mt-1 text-ink-3">User ID <span className="font-mono">{u.id}</span> · Registered {fmtD(u.registered)} · Activity and purchase history</p></div>
        <Field label="Administrative note" htmlFor="eu-note" className="sm:col-span-2" optional={f.status === u.status} required={f.status !== u.status} error={t('note')} hint="Saved to Administrative notes. Internal only."><Textarea id="eu-note" rows={3} value={f.note} invalid={!!t('note')} onChange={(x) => setF({ ...f, note: x.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/* ================= create ================= */
export function CreateUserPage() {
  const { go, users, orgs, setUsers, log, toast } = useAdmin();
  const [f, setF] = useState({ first: '', last: '', email: '', phone: '', type: null as string | null, org: '' as string, role: '' as string, status: 'Pending', verification: 'send', invite: 'invite' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailBlur, setEmailBlur] = useState(false);
  const existing = users.find((u) => u.email.toLowerCase() === f.email.trim().toLowerCase());
  const org = orgById(orgs, f.org);
  const needsOrg = f.type === 'Academy Member' || f.type === 'Corporate Member';
  const orgOpts = orgs.filter((o) => (f.type === 'Academy Member' ? o.type === 'Academy' : f.type === 'Corporate Member' ? o.type === 'Corporate' : false) && o.status !== 'Rejected').map((o) => ({ value: o.id, label: o.name, hint: o.status }));
  const roleOpts = org ? (org.type === 'Academy' ? ['Content manager', 'Question author', 'Reviewer'] : ['Learning manager', 'Learner']).map((r) => ({ value: r, label: r })) : [];
  const e = { first: !f.first.trim() ? 'Enter a first name' : '', last: !f.last.trim() ? 'Enter a last name' : '', email: !EMAIL_RE.test(f.email) ? 'Enter a valid email address, like name@example.com' : existing ? 'This email already belongs to a VCS account' : '', phone: f.phone && !/^\+?[\d\s()-]{7,}$/.test(f.phone) ? 'Enter a valid phone number, with country code' : '', type: !f.type ? 'Choose a user type' : '', role: f.org && !f.role ? 'Choose the role in this organization' : '' };
  const t = (k: keyof typeof e) => ((touched || (k === 'email' && emailBlur && f.email)) && e[k] ? e[k] : undefined);
  const submit = async () => {
    if (Object.values(e).some(Boolean)) { setTouched(true); document.getElementById(`cu-${Object.entries(e).find(([, v]) => v)![0]}`)?.focus(); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 900)); setBusy(false);
    const id = `USR-${10100 + users.length}`;
    setUsers((us) => [{ id, first: f.first.trim(), last: f.last.trim(), email: f.email.trim(), phone: f.phone, country: '—', type: f.type as UserType, status: f.status as AccountStatus, verified: f.verification === 'verified', registered: TODAY, lastLogin: null, mfa: false, locked: false, memberships: f.org ? [{ orgId: f.org, role: f.role, status: 'Invited', joined: TODAY }] : [] }, ...us]);
    log({ kind: 'admin', text: `created the account${f.org ? ` and invited them to ${org!.name}` : ''}`, status: f.status, target: { kind: 'user', id } });
    toast({ tone: 'success', title: 'User created', body: `${f.invite === 'invite' ? 'Activation invitation queued. ' : ''}Prototype — no real account or email was created.` });
    go({ name: 'user', id });
  };
  return (
    <>
      <AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }} title="Create user" description="Creates one global VCS account. Adding the person to an organization is a separate membership, shown below." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <form noValidate onSubmit={(x) => { x.preventDefault(); submit(); }} className="space-y-5">
          <Panel title="Person">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="First name" htmlFor="cu-first" required error={t('first')}><TextInput id="cu-first" autoComplete="off" value={f.first} invalid={!!t('first')} onChange={(x) => setF({ ...f, first: x.target.value })} /></Field>
              <Field label="Last name" htmlFor="cu-last" required error={t('last')}><TextInput id="cu-last" autoComplete="off" value={f.last} invalid={!!t('last')} onChange={(x) => setF({ ...f, last: x.target.value })} /></Field>
              <Field label="Email address" htmlFor="cu-email" required error={t('email')} hint="Used for sign-in and the activation invitation"><TextInput id="cu-email" type="email" autoComplete="off" value={f.email} invalid={!!t('email')} onBlur={() => setEmailBlur(true)} onChange={(x) => setF({ ...f, email: x.target.value })} /></Field>
              <Field label="Phone number" htmlFor="cu-phone" optional error={t('phone')}><TextInput id="cu-phone" type="tel" dir="ltr" placeholder="+44 20 7946 0000" value={f.phone} invalid={!!t('phone')} onChange={(x) => setF({ ...f, phone: x.target.value })} /></Field>
              {existing && (emailBlur || touched) && (
                <div className="sm:col-span-2"><Alert tone="warning" title="A VCS account already exists for this email" action={<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => go({ name: 'user', id: existing.id })}>Open {fullName(existing)}</Button><Button size="sm" variant="outline" onClick={() => go({ name: 'user', id: existing.id, tab: 'memberships' })}>Manage memberships</Button></div>}>
                  {fullName(existing)} ({existing.id}) already uses this address. Don’t create a second account — add an organization membership to the existing one instead.</Alert></div>
              )}
            </div>
          </Panel>
          <Panel title="User type and organization">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="User type" htmlFor="cu-type" required error={t('type')} hint="Describes the person’s main use of VCS. It doesn’t grant permissions."><Select id="cu-type" value={f.type} onChange={(type) => setF({ ...f, type, org: '', role: '' })} options={TYPES.map((x) => ({ value: x, label: x }))} placeholder="Choose user type" invalid={!!t('type')} /></Field>
              <Field label="Organization" htmlFor="cu-org" optional hint={needsOrg ? 'Sends a membership invitation' : f.type === 'Candidate' ? 'Candidates don’t need an organization' : f.type === 'Platform Admin' ? 'Admin access is a platform role, not a membership' : 'Choose a user type first'}>
                <Select id="cu-org" value={f.org} onChange={(o) => setF({ ...f, org: o, role: '' })} options={[{ value: '', label: 'No organization' }, ...orgOpts]} disabled={!needsOrg} /></Field>
              {f.org && <Field label="Role in organization" htmlFor="cu-role" required error={t('role')}><Select id="cu-role" value={f.role || null} onChange={(role) => setF({ ...f, role })} options={roleOpts} placeholder="Choose role" invalid={!!t('role')} /></Field>}
              {f.type === 'Platform Admin' && <div className="sm:col-span-2"><Alert tone="warning" title="Platform Admin is a privileged role">The new admin must turn on two-step verification at first sign-in. A second admin’s approval is required in production (later milestone).</Alert></div>}
            </div>
          </Panel>
          <Panel title="Account setup">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <fieldset><legend className="mb-2 text-[13px] font-medium">Initial account status</legend><RadioGroup name="cu-status" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: 'Pending', label: 'Pending', hint: 'Active once they accept the invitation' }, { value: 'Active', label: 'Active', hint: 'Can sign in straight away' }]} /></fieldset>
              <fieldset><legend className="mb-2 text-[13px] font-medium">Email verification</legend><RadioGroup name="cu-ver" value={f.verification} onChange={(verification) => setF({ ...f, verification })} options={[{ value: 'send', label: 'Unverified', hint: 'They verify through the invitation link' }, { value: 'verified', label: 'Mark as verified', hint: 'Only if you’ve confirmed the address yourself' }]} /></fieldset>
              <fieldset className="sm:col-span-2"><legend className="mb-2 text-[13px] font-medium">Activation</legend><RadioGroup name="cu-invite" value={f.invite} onChange={(invite) => setF({ ...f, invite })} options={[{ value: 'invite', label: 'Email an activation invitation (recommended)', hint: 'They choose their own password. The link expires in 7 days.' }, { value: 'later', label: 'Don’t send yet', hint: 'Send the invitation later from the user’s page' }]} /></fieldset>
              <p className="flex items-start gap-2 rounded-control bg-surface-2 p-3 text-[13px] text-ink-2 sm:col-span-2"><Icon name="lock" size={15} className="mt-0.5 shrink-0 text-ink-3" />Administrators never set or see passwords. The person creates one when they activate the account.</p>
            </div>
          </Panel>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="outline" type="button" onClick={() => go({ name: 'users' })}>Cancel</Button><Button type="submit" loading={busy} leftIcon="plus">{busy ? 'Creating user…' : 'Create user'}</Button></div>
        </form>
        <aside className="h-fit space-y-3 rounded-card border border-line bg-surface p-5 shadow-card xl:sticky xl:top-24">
          <h2 className="text-h3 font-semibold">What will be created</h2>
          <Step n={1} on title="Global VCS account" body={f.first || f.last ? `${f.first} ${f.last}`.trim() : 'One account per person, keyed by email'} />
          <Step n={2} on={!!f.org} title="Organization membership" body={org ? `${org.name} · ${f.role || 'role not chosen'} · Invited` : 'None — optional and separate'} />
          <Step n={3} on={f.invite === 'invite'} title="Activation invitation" body={f.invite === 'invite' ? `To ${f.email || 'the email above'}` : 'Not sent yet'} />
        </aside>
      </div>
    </>
  );
}
const Step = ({ n, on, title, body }: { n: number; on: boolean; title: string; body: ReactNode }) => (
  <div className="flex gap-3"><span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', on ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-3 ring-1 ring-line')}>{n}</span><div className="min-w-0"><p className={cx('text-[14px] font-medium', !on && 'text-ink-3')}>{title}</p><p className="truncate text-[12px] text-ink-3">{body}</p></div></div>
);

/* ================= import ================= */
type ImportRow = { n: number; first: string; last: string; email: string; type: string; org: string; result: 'Valid' | 'Duplicate' | 'Invalid'; reason?: string };
const IMPORT_ROWS: ImportRow[] = [
  { n: 2, first: 'Adaeze', last: 'Nwosu', email: 'adaeze.nwosu@example.com', type: 'Candidate', org: '', result: 'Valid' },
  { n: 3, first: 'Bilal', last: 'Qureshi', email: 'bilal.qureshi@example.com', type: 'Candidate', org: '', result: 'Valid' },
  { n: 4, first: 'Carmen', last: 'Ruiz', email: 'carmen.ruiz@harbor-logistics.example', type: 'Corporate Member', org: 'Harbor Logistics Group', result: 'Valid' },
  { n: 5, first: 'Amara', last: 'Okafor', email: 'amara.okafor@example.com', type: 'Corporate Member', org: 'Harbor Logistics Group', result: 'Duplicate', reason: 'Email already belongs to USR-10004 — no new account; membership can be added instead' },
  { n: 6, first: 'Dmitri', last: 'Volkov', email: 'dmitri.volkov@harbor-logistics', type: 'Corporate Member', org: 'Harbor Logistics Group', result: 'Invalid', reason: 'Email address is not valid' },
  { n: 7, first: 'Esi', last: 'Owusu', email: 'esi.owusu@harbor-logistics.example', type: 'Corporate Member', org: 'Harbor Logistics Group', result: 'Valid' },
  { n: 8, first: 'Felix', last: 'Braun', email: 'felix.braun@example.com', type: 'Candidate', org: '', result: 'Valid' },
  { n: 9, first: '', last: 'Hassan', email: 'n.hassan@example.com', type: 'Candidate', org: '', result: 'Invalid', reason: 'First name is required' },
  { n: 10, first: 'Gabriela', last: 'Silva', email: 'gabriela.silva@example.com', type: 'Candidate', org: '', result: 'Valid' },
  { n: 11, first: 'Pieter', last: 'de Vries', email: 'pieter.de.vries@harbor-logistics.example', type: 'Corporate Member', org: 'Harbor Logistics Group', result: 'Duplicate', reason: 'Email already belongs to USR-10040 and is already a member' },
  { n: 12, first: 'Ines', last: 'Moreau', email: 'ines.moreau@example.com', type: 'Platform Admin', org: '', result: 'Invalid', reason: 'Platform Admin accounts can’t be imported' },
  { n: 13, first: 'Jonah', last: 'Levi', email: 'jonah.levi@example.com', type: 'Candidate', org: '', result: 'Valid' },
];
export function ImportUsersPage({ step: s0 = 0 }: { step?: number }) {
  const { go, setUsers, users, log, toast } = useAdmin();
  const [step, setStep] = useState(s0);
  const [file, setFile] = useState(s0 > 0);
  const [checking, setChecking] = useState(false);
  const [view, setView] = useState<'all' | ImportRow['result']>('all');
  const [dupMode, setDupMode] = useState('skip');
  const [invite, setInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const c = { total: IMPORT_ROWS.length, Valid: IMPORT_ROWS.filter((r) => r.result === 'Valid').length, Duplicate: IMPORT_ROWS.filter((r) => r.result === 'Duplicate').length, Invalid: IMPORT_ROWS.filter((r) => r.result === 'Invalid').length };
  const upload = async () => { setFile(true); setChecking(true); await new Promise((r) => setTimeout(r, 1100)); setChecking(false); setStep(1); };
  const confirm = async () => {
    setBusy(true); await new Promise((r) => setTimeout(r, 1200)); setBusy(false);
    const add = IMPORT_ROWS.filter((r) => r.result === 'Valid').map((r, i): AdminUser => ({ id: `USR-${10200 + users.length + i}`, first: r.first, last: r.last, email: r.email, phone: '', country: '—', type: r.type as UserType, status: 'Pending', verified: false, registered: TODAY, lastLogin: null, mfa: false, locked: false, memberships: r.org ? [{ orgId: 'ORG-2010', role: 'Learner', status: 'Invited', joined: TODAY }] : [] }));
    setUsers((us) => [...add, ...us]); log({ kind: 'admin', text: `imported ${add.length} users from users-december.csv` }); setStep(3);
    toast({ tone: 'success', title: `${add.length} users imported`, body: 'Prototype — added to this demo list only.' });
  };
  const shown = IMPORT_ROWS.filter((r) => view === 'all' || r.result === view);
  return (
    <>
      <AdminHeader back={{ label: 'All users', onClick: () => go({ name: 'users' }) }} title="Import users" description="Bulk-create global accounts from a CSV file. Existing emails are never duplicated." meta={<Badge tone="warning">Prototype · no file is processed</Badge>} />
      <div className="mb-5 hidden sm:block"><Stepper steps={[{ label: 'Upload', description: 'Template & CSV' }, { label: 'Validate', description: 'Preview records' }, { label: 'Confirm', description: 'Review import' }, { label: 'Done' }]} current={step} onStep={(i) => i < step && step < 3 && setStep(i)} /></div>
      <p className="mb-3 text-[13px] font-medium text-ink-2 sm:hidden">Step {step + 1} of 4</p>
      {step === 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title="1. Download the template">
            <p className="text-[14px] text-ink-2">Use the VCS template so columns are recognised. Required: <b className="font-medium text-ink">first_name, last_name, email, user_type</b>. Optional: phone, organization_id, role.</p>
            <div className="mt-4 overflow-x-auto rounded-control border border-line bg-surface-2 p-3 font-mono text-[12px] text-ink-2" dir="ltr">first_name,last_name,email,user_type,phone,organization_id,role<br />Adaeze,Nwosu,adaeze.nwosu@example.com,Candidate,,,<br />Carmen,Ruiz,carmen.ruiz@harbor…,Corporate Member,,ORG-2010,Learner</div>
            <Button className="mt-4" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Template downloaded', body: 'vcs-user-import-template.csv · prototype' })}>Download sample CSV</Button>
          </Panel>
          <Panel title="2. Upload your file">
            <button type="button" onClick={upload} disabled={checking} className={cx('flex w-full flex-col items-center gap-2 rounded-card border-2 border-dashed border-line-strong px-4 py-10 text-center hover:border-brand hover:bg-brand-50/40 cursor-pointer', focusRing)}>
              {checking ? <><Icon name="refresh" size={26} className="animate-spin text-brand" /><span className="text-[14px] font-medium">Checking users-december.csv…</span><span className="text-[12px] text-ink-3">Validating required fields and looking for existing emails</span></>
                : <><Icon name="upload" size={26} className="text-ink-3" /><span className="text-[14px] font-medium">{file ? 'users-december.csv' : 'Choose a CSV file, or drop it here'}</span><span className="text-[12px] text-ink-3">CSV · up to 5,000 rows · 2 MB. Click to use the sample file.</span></>}
            </button>
          </Panel>
        </div>
      )}
      {step === 1 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {([['Total records', c.total, 'list', 'bg-brand-50 text-brand-dark', 'all'], ['Valid', c.Valid, 'check-circle', 'bg-success-50 text-success-700', 'Valid'], ['Duplicates', c.Duplicate, 'copy', 'bg-warning-50 text-warning-700', 'Duplicate'], ['Invalid', c.Invalid, 'x-circle', 'bg-error-50 text-error-700', 'Invalid']] as const).map(([l, v, ic, tone, key]) => (
              <button key={l} onClick={() => setView(key)} aria-pressed={view === key} className={cx('flex items-center gap-3 rounded-card border bg-surface p-3.5 text-start shadow-card cursor-pointer', focusRing, view === key ? 'border-brand ring-1 ring-brand/30' : 'border-line')}><span className={cx('flex h-9 w-9 items-center justify-center rounded-control', tone)}><Icon name={ic} size={17} /></span><span><span className="block text-[12px] text-ink-3">{l}</span><span className="text-[20px] font-semibold tabular">{v}</span></span></button>
            ))}
          </div>
          <div className="mt-4 space-y-3">
            <Alert tone="warning" title={`${c.Duplicate} records match existing VCS accounts`}>Duplicates are never created as new accounts. Choose what to do with them before importing.</Alert>
            {c.Invalid > 0 && <Alert tone="error" title={`${c.Invalid} records can’t be imported`}>Fix them in your file and upload again, or continue and skip them.</Alert>}
          </div>
          <section className="mt-4 rounded-card border border-line bg-surface shadow-card">
            <div className="relative overflow-x-auto"><table className="w-full min-w-[760px]">
              <thead className="border-b border-line bg-surface-2"><tr>{['Row', 'Name', 'Email', 'User type', 'Organization', 'Result'].map((h) => <th key={h} scope="col" className="px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{shown.map((r) => (
                <tr key={r.n} className={r.result === 'Invalid' ? 'bg-error-50/40' : r.result === 'Duplicate' ? 'bg-warning-50/40' : ''}>
                  <td className="px-3 py-2.5 text-[13px] tabular text-ink-3">{r.n}</td>
                  <td className="px-3 text-[13px]">{r.first || <span className="text-error-700">missing</span>} {r.last}</td>
                  <td className="px-3 text-[13px] text-ink-2">{r.email}</td><td className="px-3"><TypeLabel t={r.type} /></td><td className="px-3 text-[13px] text-ink-2">{r.org || '—'}</td>
                  <td className="px-3 py-2"><Badge tone={r.result === 'Valid' ? 'success' : r.result === 'Duplicate' ? 'warning' : 'error'} dot>{r.result}</Badge>{r.reason && <p className="mt-1 max-w-[280px] text-[12px] text-ink-3">{r.reason}</p>}</td>
                </tr>))}</tbody>
            </table></div>
          </section>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between"><Button variant="outline" leftIcon="arrow-left" onClick={() => { setStep(0); setFile(false); }}>Upload a different file</Button><Button rightIcon="arrow-right" onClick={() => setStep(2)}>Continue with {c.Valid} valid records</Button></div>
        </>
      )}
      {step === 2 && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Panel title="Review import">
            <DL rows={[['File', 'users-december.csv'], ['Records in file', String(c.total)], ['New accounts to create', <b className="text-success-700">{c.Valid}</b>], ['Duplicates', `${c.Duplicate} — ${dupMode === 'skip' ? 'skipped' : 'memberships added to existing accounts'}`], ['Invalid', `${c.Invalid} — skipped`], ['Initial status', 'Pending until activated']]} />
            <fieldset className="mt-5"><legend className="mb-2 text-[13px] font-medium">Duplicates</legend><RadioGroup name="dup" value={dupMode} onChange={setDupMode} options={[{ value: 'skip', label: 'Skip duplicate records (recommended)', hint: 'Existing accounts are left unchanged' }, { value: 'membership', label: 'Add organization memberships to the existing accounts', hint: 'No second account is created; each person gets an invitation' }]} /></fieldset>
            <div className="mt-4"><Checkbox checked={invite} onChange={setInvite} label={`Email activation invitations to the ${c.Valid} new users`} description="They set their own passwords. Links expire after 7 days." /></div>
          </Panel>
          <aside className="h-fit rounded-card border border-line bg-surface p-5 shadow-card"><p className="text-[13px] text-ink-3">You’re about to create</p><p className="text-display font-semibold tabular">{c.Valid} accounts</p><p className="mt-1 text-[13px] text-ink-2">Recorded in the activity history under your name.</p>
            <Button className="mt-4 w-full" loading={busy} onClick={confirm}>{busy ? 'Importing…' : 'Confirm import'}</Button><Button variant="ghost" className="mt-2 w-full" onClick={() => setStep(1)}>Back to preview</Button></aside>
        </div>
      )}
      {step === 3 && (
        <Panel><div className="py-6 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success"><Icon name="check-circle" size={28} /></span><h2 className="mt-3 text-h2 font-semibold">Import complete</h2>
          <p className="mx-auto mt-1 max-w-md text-[14px] text-ink-2">{c.Valid} accounts created as Pending{invite ? ' and invitations queued' : ''}. {c.Duplicate} duplicates {dupMode === 'skip' ? 'skipped' : 'received membership invitations'}, {c.Invalid} invalid records skipped. (Prototype — demo list only.)</p>
          <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row"><Button onClick={() => go({ name: 'users', filter: { status: ['Pending'], registered: '7' } })}>View imported users</Button><Button variant="outline" onClick={() => toast({ tone: 'success', title: 'Report downloaded', body: 'import-report.csv · prototype' })}>Download import report</Button></div></div></Panel>
      )}
    </>
  );
}
