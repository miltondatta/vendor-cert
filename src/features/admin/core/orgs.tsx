/* VCS · M4 · Organization Management — list, details (5 tabs), create wizard, edit, approve/reject/suspend/reactivate dialogs, member actions.
   Organizations are Academy or Corporate only (candidates are users). Membership changes never touch a member's global account. */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Avatar, Badge, Button, Checkbox, EmptyState, Field, Menu, Modal, Pagination, SearchField, Select, Stepper, TextInput, Textarea, cx, focusRing, type MenuItem } from '@/components/ui';
import { COUNTRIES, INDUSTRIES, ROLES, TODAY, daysAgo, fmtD, fullName, relD, type MemberStatus, type Org, type OrgStatus, type OrgType } from '@/data/domain/admin';
import { AccountBadge, ActivityList, AdminHeader, ConfirmDialog, DL, IdText, LoadError, MemberBadge, NoResults, NotesPanel, OrgBadge, OrgLogo, Panel, StatStrip, TabStrip, TableSkeleton, TypeLabel, orgById, useAdmin, useLoading, userById, type OrgDialog, type OrgFilters, type OrgTab } from '@/features/admin/core/kit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
export const EMPTY_OF: OrgFilters = { q: '', type: '', status: [], industry: '', country: '', registered: 'any' };
const STATUSES: OrgStatus[] = ['Active', 'Pending', 'Suspended', 'Rejected'];
type SortK = 'name' | 'members' | 'status' | 'registered';
const tones = ['bg-brand-dark text-white', 'bg-info-700 text-white', 'bg-brand-dark text-white', 'bg-warning-700 text-white', 'bg-ink text-white'];

/* ================= org status dialogs ================= */
export function OrgActionDialog({ kind, org, onClose }: { kind: Exclude<OrgDialog, 'edit'>; org: Org; onClose: () => void }) {
  const { setOrgs, users, log, toast } = useAdmin();
  const members = users.filter((u) => u.memberships.some((m) => m.orgId === org.id));
  const set = (status: OrgStatus, verb: string, reason: string, ver?: Org['verification']['status']) => {
    setOrgs((os) => os.map((o) => (o.id === org.id ? { ...o, status, verification: ver ? { ...o.verification, status: ver } : o.verification } : o)));
    log({ kind: 'admin', text: `${verb} ${org.name}${reason ? ` — “${reason}”` : ''}`, status, target: { kind: 'org', id: org.id } });
    toast({ tone: 'success', title: `${org.name} ${verb}`, body: 'Prototype — no real organization or email changed.' });
    onClose();
  };
  const academy = org.type === 'Academy';
  if (kind === 'approve') return <ConfirmDialog open onClose={onClose} title={`Approve ${org.name}?`} icon="badge-check" tone="success" confirmLabel="Approve organization" reason="optional" reasonLabel="Approval note"
    body={<>{academy ? <>Academy application <span className="font-mono">{org.verification.ref}</span> has been reviewed.</> : 'This corporate organization has been reviewed.'} Approving makes it <b className="font-semibold text-ink">Active</b>.</>}
    consequences={[academy ? 'The owner can open the Academy workspace and invite their team — the same “approved” step candidates see in Academy onboarding.' : 'The learning manager can invite employees and assign practice exams.', 'The owner is notified by email and in VCS.', 'Product publishing still follows content review (later milestone).']}
    onConfirm={(r) => set('Active', 'approved', r, academy ? 'Verified' : org.verification.status)} />;
  if (kind === 'reject') return <ConfirmDialog open onClose={onClose} title={`Reject ${org.name}?`} icon="x-circle" tone="error" destructive confirmLabel="Reject application" reason="required" reasonLabel="Reason shared with the applicant" reasonHint="Shown to the applicant in their status page and email. Keep it factual."
    body={<>The application will be closed as <b className="font-semibold text-ink">Rejected</b>.</>}
    consequences={['No organization workspace is created; Academy permissions are never granted.', `The applicant’s personal VCS account stays active — they can still use VCS as a candidate.`, 'They can submit a new application after addressing the reason.']}
    onConfirm={(r) => set('Rejected', 'rejected', r, 'Rejected')} />;
  if (kind === 'suspend') return <ConfirmDialog open onClose={onClose} title={`Suspend ${org.name}?`} icon="lock" tone="error" destructive confirmLabel="Suspend organization" reason="required" reasonLabel="Reason for suspension"
    body={<>All {members.length} members lose access to this organization’s workspace until it’s reactivated.</>}
    consequences={['Members’ global VCS accounts are not suspended — they can still sign in and use their other organizations and candidate workspace.', academy ? 'Published products are hidden from the marketplace; existing candidate purchases stay available.' : 'Exam assignments are paused; results already recorded are kept.', 'All data and history are kept.']}
    onConfirm={(r) => set('Suspended', 'suspended', r)} />;
  return <ConfirmDialog open onClose={onClose} title={`Reactivate ${org.name}?`} icon="refresh" tone="success" confirmLabel="Reactivate organization" reason="required" reasonLabel="Reason for reactivation"
    body={<>The organization returns to <b className="font-semibold text-ink">Active</b>.</>}
    consequences={['Members with an Active membership regain workspace access immediately.', 'Individually suspended memberships stay suspended.', academy ? 'Previously published products become visible again.' : 'Paused assignments resume.']}
    onConfirm={(r) => set('Active', 'reactivated', r)} />;
}

/* ================= list ================= */
export function OrgsPage({ filter }: { filter?: Partial<OrgFilters> }) {
  const { go, orgs, users, dataMode, toast } = useAdmin();
  const [f, setF] = useState<OrgFilters>({ ...EMPTY_OF, ...filter });
  const [showFilters, setShowFilters] = useState(!!filter);
  const [sort, setSort] = useState<{ k: SortK; d: 1 | -1 }>({ k: 'registered', d: -1 });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ kind: Exclude<OrgDialog, 'edit'>; org: Org } | null>(null);
  const [retry, setRetry] = useState(0);
  const loading = useLoading(`orgs-${retry}`);
  useEffect(() => setPage(1), [f, size]);
  const all = dataMode === 'empty' ? [] : orgs;
  const memberCount = (id: string) => users.filter((u) => u.memberships.some((m) => m.orgId === id)).length;
  const rows = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const r = all.filter((o) => (!q || `${o.name} ${o.legal} ${o.id}`.toLowerCase().includes(q)) && (!f.type || o.type === f.type) && (!f.status.length || f.status.includes(o.status))
      && (!f.industry || o.industry === f.industry) && (!f.country || o.country === f.country) && (f.registered === 'any' || daysAgo(o.registered) <= Number(f.registered)));
    const key = (o: Org) => (sort.k === 'name' ? o.name : sort.k === 'members' ? memberCount(o.id) : sort.k === 'status' ? o.status : o.registered);
    return r.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * sort.d);
  }, [all, f, sort, users]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const visible = rows.slice((page - 1) * size, page * size);
  const filterCount = (f.type ? 1 : 0) + f.status.length + (f.industry ? 1 : 0) + (f.country ? 1 : 0) + (f.registered !== 'any' ? 1 : 0);
  const count = (p: (o: Org) => boolean) => all.filter(p).length;
  const toggleStatus = (s: OrgStatus) => setF({ ...f, status: f.status.length === 1 && f.status[0] === s ? [] : [s] });
  const allOn = visible.length > 0 && visible.every((o) => sel.includes(o.id));
  const Th = ({ k, label, className }: { k?: SortK; label: string; className?: string }) => (
    <th scope="col" aria-sort={k && sort.k === k ? (sort.d === 1 ? 'ascending' : 'descending') : undefined} className={cx('whitespace-nowrap px-3 py-2.5 text-start text-[12px] font-semibold text-ink-3', className)}>
      {k ? <button onClick={() => setSort({ k, d: sort.k === k ? (-sort.d as 1 | -1) : 1 })} className={cx('inline-flex items-center gap-1 hover:text-ink cursor-pointer', focusRing)}>{label}<Icon name={sort.k === k ? (sort.d === 1 ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'} size={12} className={sort.k === k ? 'text-brand-dark' : 'opacity-50'} /></button> : label}
    </th>
  );
  const menu = (o: Org): MenuItem[] => [
    { label: 'View details', icon: 'eye', onSelect: () => go({ name: 'org', id: o.id }) },
    { label: 'Edit organization', icon: 'edit', onSelect: () => go({ name: 'org', id: o.id, dialog: 'edit' }) },
    { label: '', divider: true },
    ...(o.status === 'Pending' ? [{ label: 'Approve', icon: 'badge-check' as const, onSelect: () => setDialog({ kind: 'approve', org: o }) }, { label: 'Reject', icon: 'x-circle' as const, danger: true, onSelect: () => setDialog({ kind: 'reject', org: o }) }]
      : o.status === 'Active' ? [{ label: 'Suspend', icon: 'lock' as const, danger: true, onSelect: () => setDialog({ kind: 'suspend', org: o }) }]
      : o.status === 'Suspended' ? [{ label: 'Reactivate', icon: 'refresh' as const, onSelect: () => setDialog({ kind: 'reactivate', org: o }) }] : [{ label: 'Rejected — view reason', icon: 'info' as const, onSelect: () => go({ name: 'org', id: o.id, tab: 'verification' }) }]),
  ];
  const contact = (o: Org) => userById(users, o.contactId);
  return (
    <>
      <AdminHeader title="Organization Management" description="Academy and corporate organizations on VCS. Candidates are individual users and are managed in User Management."
        actions={<><Button variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: 'Export started', body: `${rows.length} organizations · prototype, no file is created.` })}>Export</Button><Button leftIcon="plus" onClick={() => go({ name: 'org-new' })}>Create organization</Button></>} />
      <StatStrip loading={loading} items={[
        { label: 'Total organizations', value: all.length, icon: 'building', onClick: () => setF(EMPTY_OF), active: !filterCount && !f.q },
        { label: 'Active', value: count((o) => o.status === 'Active'), icon: 'check-circle', tone: 'bg-success-50 text-success-700', onClick: () => toggleStatus('Active'), active: f.status.join() === 'Active' && !f.type },
        { label: 'Pending', value: count((o) => o.status === 'Pending'), icon: 'clock', tone: 'bg-warning-50 text-warning-700', onClick: () => toggleStatus('Pending'), active: f.status.join() === 'Pending' && !f.type },
        { label: 'Suspended', value: count((o) => o.status === 'Suspended'), icon: 'lock', tone: 'bg-error-50 text-error-700', onClick: () => toggleStatus('Suspended'), active: f.status.join() === 'Suspended' },
        { label: 'Academy', value: count((o) => o.type === 'Academy'), icon: 'store', onClick: () => setF({ ...f, type: f.type === 'Academy' ? '' : 'Academy' }), active: f.type === 'Academy' },
        { label: 'Corporate', value: count((o) => o.type === 'Corporate'), icon: 'briefcase', tone: 'bg-info-50 text-info-700', onClick: () => setF({ ...f, type: f.type === 'Corporate' ? '' : 'Corporate' }), active: f.type === 'Corporate' },
      ]} />
      <section className="mt-5 rounded-card border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
          <SearchField value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search organization name or ID" className="md:max-w-sm md:flex-1" />
          <div className="flex flex-wrap items-center gap-2 md:ms-auto">
            <Button variant={showFilters ? 'secondary' : 'outline'} size="sm" leftIcon="filter" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters{filterCount > 0 && <Badge tone="brand" className="ms-1">{filterCount}</Badge>}</Button>
          </div>
        </div>
        {showFilters && (
          <div className="grid gap-3 border-b border-line bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Field label="Organization type" htmlFor="of-type"><Select id="of-type" value={f.type} onChange={(type) => setF({ ...f, type })} options={[{ value: '', label: 'All types' }, { value: 'Academy', label: 'Academy' }, { value: 'Corporate', label: 'Corporate' }]} /></Field>
            <fieldset className="sm:col-span-2"><legend className="mb-1.5 text-[13px] font-medium">Status</legend><div className="flex flex-wrap gap-1.5">{STATUSES.map((s) => { const on = f.status.includes(s); return <button key={s} type="button" aria-pressed={on} onClick={() => setF({ ...f, status: on ? f.status.filter((x) => x !== s) : [...f.status, s] })} className={cx('inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium cursor-pointer', focusRing, on ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line bg-surface text-ink-2')}>{on && <Icon name="check" size={12} strokeWidth={2.5} />}{s}</button>; })}</div></fieldset>
            <Field label="Industry" htmlFor="of-ind"><Select id="of-ind" value={f.industry} onChange={(industry) => setF({ ...f, industry })} options={[{ value: '', label: 'All industries' }, ...Object.keys(INDUSTRIES).map((i) => ({ value: i, label: i }))]} /></Field>
            <Field label="Country" htmlFor="of-country"><Select id="of-country" value={f.country} onChange={(country) => setF({ ...f, country })} options={[{ value: '', label: 'All countries' }, ...[...new Set(orgs.map((o) => o.country))].sort().map((c) => ({ value: c, label: c }))]} /></Field>
            <Field label="Registration date" htmlFor="of-reg"><Select id="of-reg" value={f.registered} onChange={(registered) => setF({ ...f, registered })} options={[{ value: 'any', label: 'Any time' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }]} /></Field>
            <div className="flex items-end"><Button variant="ghost" size="sm" disabled={!filterCount} onClick={() => setF({ ...EMPTY_OF, q: f.q })}>Clear filters</Button></div>
          </div>
        )}
        {sel.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-3 py-2"><p className="me-2 text-[13px] font-semibold text-brand-dark">{sel.length} selected</p><Button size="sm" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'success', title: `Exporting ${sel.length} organizations`, body: 'Prototype — no file is created.' })}>Export selected</Button><span className="text-[12px] text-brand-dark/80">Status changes are made one organization at a time, with a reason.</span><Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}>Clear</Button></div>}
        {dataMode === 'error' ? <LoadError what="organizations" onRetry={() => setRetry(retry + 1)} />
          : loading ? <TableSkeleton />
          : !all.length ? <EmptyState icon="building" title="No organizations yet" body="Academies appear when an application is submitted; corporate organizations when they register or are created here." action={<Button leftIcon="plus" onClick={() => go({ name: 'org-new' })}>Create organization</Button>} />
          : !rows.length ? <NoResults q={f.q} filtered={filterCount > 0} onClear={() => setF(filterCount ? { ...EMPTY_OF, q: f.q } : { ...f, q: '' })} />
          : <>
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px]">
                <thead className="border-b border-line bg-surface-2"><tr>
                  <th className="w-10 px-3 py-2.5"><Checkbox checked={allOn} indeterminate={!allOn && visible.some((o) => sel.includes(o.id))} onChange={() => setSel(allOn ? [] : visible.map((o) => o.id))} label={<span className="sr-only">Select all on this page</span>} /></th>
                  <Th k="name" label="Organization" /><Th label="Type" /><Th label="Primary contact" /><Th label="Email" /><Th label="Industry" /><Th label="Country" /><Th k="members" label="Members" className="text-end" /><Th k="status" label="Status" /><Th k="registered" label="Registered" /><th className="w-12"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {visible.map((o) => { const on = sel.includes(o.id); const c = contact(o); return (
                    <tr key={o.id} className={cx(on ? 'bg-brand-50/60' : 'hover:bg-surface-2')}>
                      <td className="px-3 py-2.5"><Checkbox checked={on} onChange={() => setSel(on ? sel.filter((x) => x !== o.id) : [...sel, o.id])} label={<span className="sr-only">Select {o.name}</span>} /></td>
                      <td className="px-3 py-2.5"><button onClick={() => go({ name: 'org', id: o.id })} className={cx('group flex items-center gap-2.5 text-start cursor-pointer', focusRing)}><OrgLogo o={o} size={32} /><span><span className="block max-w-[220px] truncate text-[14px] font-medium group-hover:text-brand-dark group-hover:underline">{o.name}</span><IdText>{o.id}</IdText></span></button></td>
                      <td className="px-3"><TypeLabel t={o.type} /></td>
                      <td className="px-3 text-[13px]">{c ? <button onClick={() => go({ name: 'user', id: c.id })} className={cx('whitespace-nowrap text-ink-2 hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{fullName(c)}</button> : '—'}</td>
                      <td className="max-w-[200px] truncate px-3 text-[13px] text-ink-3">{c?.email}</td>
                      <td className="px-3 text-[13px] text-ink-2">{o.industry}</td><td className="whitespace-nowrap px-3 text-[13px] text-ink-2">{o.country}</td>
                      <td className="px-3 text-end text-[13px] tabular">{memberCount(o.id)}</td>
                      <td className="px-3"><OrgBadge s={o.status} /></td>
                      <td className="whitespace-nowrap px-3 text-[13px] tabular text-ink-3">{fmtD(o.registered)}</td>
                      <td className="px-2"><Menu items={menu(o)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${o.name}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line md:hidden">
              {visible.map((o) => (
                <li key={o.id} className="flex gap-3 p-3">
                  <button onClick={() => go({ name: 'org', id: o.id })} className={cx('flex min-w-0 flex-1 gap-3 text-start cursor-pointer', focusRing)}><OrgLogo o={o} size={40} />
                    <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{o.name}</span><span className="block text-[12px] text-ink-3">{o.type} · {o.country} · {memberCount(o.id)} members</span><span className="mt-1.5 inline-block"><OrgBadge s={o.status} /></span></span></button>
                  <Menu items={menu(o)} trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${o.name}`} className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-ink-3 hover:bg-surface-2 cursor-pointer', focusRing)}><Icon name="more-v" size={18} /></button>} />
                </li>))}
            </ul>
            <div className="border-t border-line"><Pagination page={page} pageCount={pages} onPage={setPage} total={rows.length} pageSize={size} onPageSize={setSize} /></div>
          </>}
      </section>
      <p className="mt-3 text-[12px] text-ink-3">Demonstration data · {orgs.length} sample organizations. Actions update this prototype only.</p>
      {dialog && <OrgActionDialog kind={dialog.kind} org={dialog.org} onClose={() => setDialog(null)} />}
    </>
  );
}

/* ================= details ================= */
export function OrgDetailPage({ id, tab = 'overview', dialog: d0 }: { id: string; tab?: OrgTab; dialog?: OrgDialog }) {
  const { go, orgs, users, activity, orgNotes, setUsers, log, toast } = useAdmin();
  const o = orgById(orgs, id);
  const [dialog, setDialog] = useState<OrgDialog | null>(d0 ?? null);
  const [memberAction, setMemberAction] = useState<{ uid: string; kind: 'status' | 'remove' } | null>(null);
  const [newMemberStatus, setNewMemberStatus] = useState<string>('Suspended');
  const loading = useLoading(`org-${id}`);
  if (!o) return <EmptyState icon="building" title="Organization not found" action={<Button onClick={() => go({ name: 'orgs' })}>Back to organizations</Button>} />;
  const members = users.filter((u) => u.memberships.some((m) => m.orgId === id)).map((u) => ({ u, m: u.memberships.find((m) => m.orgId === id)! }));
  const c = userById(users, o.contactId);
  const academy = o.type === 'Academy';
  const setTab = (t: OrgTab) => go({ name: 'org', id, tab: t });
  const history = [
    ...activity.filter((a) => a.target?.kind === 'org' && a.target.id === id),
    ...members.map(({ u, m }, i) => ({ id: `om${i}`, at: `${m.joined}T11:00`, actor: fullName(u), text: `${m.status === 'Invited' ? 'was invited' : 'joined'} as ${m.role}`, kind: 'org' as const, target: { kind: 'user' as const, id: u.id } })),
    ...(o.status === 'Active' && academy ? [{ id: 'o-appr', at: `${o.registered}T15:00`, actor: 'Tomás Herrera', text: 'approved the organization', kind: 'admin' as const, status: 'Approved' }] : []),
    ...(academy ? [{ id: 'o-sub', at: `${o.registered}T10:30`, actor: c ? fullName(c) : 'Owner', text: 'submitted verification documents', kind: 'org' as const }] : []),
    { id: 'o-new', at: `${o.registered}T10:00`, actor: c ? fullName(c) : 'Owner', text: `created ${o.name}`, kind: 'org' as const },
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const statusActions = o.status === 'Pending' ? <><Button variant="outline" leftIcon="x-circle" onClick={() => setDialog('reject')}>Reject</Button><Button leftIcon="badge-check" onClick={() => setDialog('approve')}>Approve</Button></>
    : o.status === 'Active' ? <Button variant="outline" leftIcon="lock" onClick={() => setDialog('suspend')}>Suspend</Button>
    : o.status === 'Suspended' ? <Button leftIcon="refresh" onClick={() => setDialog('reactivate')}>Reactivate</Button> : null;
  const ma = memberAction && members.find((x) => x.u.id === memberAction.uid);
  const applyMember = (status: MemberStatus | 'remove', reason: string) => {
    if (!ma) return;
    setUsers((us) => us.map((u) => (u.id === ma.u.id ? { ...u, memberships: status === 'remove' ? u.memberships.filter((m) => m.orgId !== id) : u.memberships.map((m) => (m.orgId === id ? { ...m, status } : m)) } : u)));
    log({ kind: 'admin', text: status === 'remove' ? `removed ${fullName(ma.u)} from ${o.name}` : `set ${fullName(ma.u)}’s membership in ${o.name} to ${status}${reason ? ` — “${reason}”` : ''}`, target: { kind: 'org', id } });
    toast({ tone: 'success', title: status === 'remove' ? 'Membership removed' : 'Membership updated', body: `${fullName(ma.u)}’s global account is unchanged (prototype).` });
    setMemberAction(null);
  };
  return (
    <>
      <AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }}
        title={<span className="flex items-center gap-3"><OrgLogo o={o} size={44} />{o.name}</span>} meta={<><OrgBadge s={o.status} /><TypeLabel t={`${o.type}`} /></>}
        description={<span className="flex flex-wrap items-center gap-x-3"><IdText>{o.id}</IdText><span>{o.industry} · {o.country}</span></span>}
        actions={<><Button variant="outline" leftIcon="edit" onClick={() => setDialog('edit')}>Edit</Button>{statusActions}</>} />
      {o.status === 'Pending' && academy && <div className="mb-4"><Alert tone="warning" title="Academy application awaiting review" action={<Button size="sm" variant="outline" onClick={() => setTab('verification')}>Review verification</Button>}>Submitted {fmtD(o.registered)} · {o.verification.ref}. The applicant sees “Pending review” until you approve or reject. No Academy permissions are active.</Alert></div>}
      {o.status === 'Suspended' && <div className="mb-4"><Alert tone="error" title="Organization suspended">Members can’t open this workspace. Their global accounts and other memberships are unaffected.</Alert></div>}
      <TabStrip label="Organization details" value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview', icon: 'building' }, { value: 'members', label: 'Members', icon: 'users', count: members.length }, { value: 'verification', label: 'Verification', icon: 'badge-check' }, { value: 'activity', label: 'Activity', icon: 'clock' }, { value: 'notes', label: 'Administrative notes', icon: 'message', count: (orgNotes[id] ?? []).length }]} />
      <div className="mt-5">
        {loading ? <TableSkeleton rows={4} /> : <>
          {tab === 'overview' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Panel title="Organization profile"><DL rows={[['Organization name', o.name], ['Organization type', <TypeLabel t={o.type} />], ['Legal / business name', o.legal], ['Registration number', <span className="font-mono text-[13px]">{o.regNo}</span>], ['Website', <a href="#" onClick={(e) => e.preventDefault()} className="text-brand-dark hover:underline">{o.website}</a>], ['Industry', o.industry], ['Business category', o.category], ['Country', o.country], ['Address', o.address], ['Registration date', fmtD(o.registered)], ['Status', <OrgBadge s={o.status} />], ['Organization ID', <span className="font-mono text-[13px]">{o.id}</span>]]} /></Panel>
              <Panel title="Primary contact">{c ? (
                <div><div className="flex items-center gap-3"><Avatar name={fullName(c)} size={40} /><div className="min-w-0"><button onClick={() => go({ name: 'user', id: c.id })} className={cx('text-[14px] font-semibold hover:text-brand-dark hover:underline cursor-pointer', focusRing)}>{fullName(c)}</button><p className="text-[12px] text-ink-3">{members.find((x) => x.u.id === c.id)?.m.role}</p></div></div>
                  <DL cols={1} rows={[['Contact email', c.email], ['Contact phone', c.phone], ['Global account', <AccountBadge s={c.status} />]]} />
                  <p className="mt-4 text-[12px] text-ink-3">The contact is an existing VCS user. Changing the contact doesn’t create or modify any account.</p></div>
              ) : <EmptyState compact icon="user" title="No primary contact" />}</Panel>
            </div>
          )}
          {tab === 'members' && (
            <Panel pad={false} title="Members" actions={<Button size="sm" variant="outline" leftIcon="plus" onClick={() => toast({ tone: 'info', title: 'Invite member', body: 'Invitations reuse the Milestone 3 flow; they attach a membership to an existing or new global account.' })}>Invite member</Button>}>
              {!members.length ? <EmptyState compact icon="users" title="No members yet" body="Members join by invitation." /> : <>
                <div className="relative hidden overflow-x-auto md:block"><table className="w-full min-w-[820px]">
                  <thead className="border-b border-line bg-surface-2"><tr>{['Member', 'Email', 'Organization role', 'Membership', 'Joined', 'Last login', ''].map((h) => <th key={h} scope="col" className="px-4 py-2.5 text-start text-[12px] font-semibold text-ink-3">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">{members.map(({ u, m }) => (
                    <tr key={u.id} className="hover:bg-surface-2">
                      <td className="px-4 py-2.5"><button onClick={() => go({ name: 'user', id: u.id })} className={cx('group flex items-center gap-2.5 text-start cursor-pointer', focusRing)}><Avatar name={fullName(u)} size={30} /><span><span className="block text-[14px] font-medium group-hover:text-brand-dark group-hover:underline">{fullName(u)}</span>{u.status !== 'Active' && <span className="text-[11px] text-ink-3">Global account: {u.status}</span>}</span></button></td>
                      <td className="px-4 text-[13px] text-ink-2">{u.email}</td><td className="px-4 text-[13px]">{m.role}</td><td className="px-4"><MemberBadge s={m.status} /></td>
                      <td className="whitespace-nowrap px-4 text-[13px] text-ink-3">{fmtD(m.joined)}</td><td className="whitespace-nowrap px-4 text-[13px] text-ink-3">{relD(u.lastLogin)}</td>
                      <td className="px-2"><Menu items={[{ label: 'View member', icon: 'user', onSelect: () => go({ name: 'user', id: u.id }) }, { label: 'Change membership status', icon: 'sliders', onSelect: () => { setNewMemberStatus(m.status === 'Suspended' ? 'Active' : 'Suspended'); setMemberAction({ uid: u.id, kind: 'status' }); } }, { label: '', divider: true }, { label: 'Remove from organization', icon: 'minus', danger: true, disabled: m.role.startsWith('Owner'), onSelect: () => setMemberAction({ uid: u.id, kind: 'remove' }) }]}
                        trigger={({ toggle, open }) => <button onClick={toggle} aria-expanded={open} aria-label={`Actions for ${fullName(u)}`} className={cx('flex h-8 w-8 items-center justify-center rounded-control text-ink-3 hover:bg-surface cursor-pointer', focusRing)}><Icon name="more" size={18} /></button>} /></td>
                    </tr>))}</tbody>
                </table></div>
                <ul className="divide-y divide-line md:hidden">{members.map(({ u, m }) => (
                  <li key={u.id} className="flex items-center gap-3 p-3"><button onClick={() => go({ name: 'user', id: u.id })} className={cx('flex min-w-0 flex-1 items-center gap-3 text-start cursor-pointer', focusRing)}><Avatar name={fullName(u)} size={34} /><span className="min-w-0"><span className="block truncate text-[14px] font-medium">{fullName(u)}</span><span className="block text-[12px] text-ink-3">{m.role}</span></span></button><MemberBadge s={m.status} /></li>))}</ul>
              </>}
              <p className="border-t border-line px-5 py-3 text-[12px] text-ink-3"><Icon name="info" size={12} className="me-1 inline" />Membership status controls access to this organization only. A member’s global account status is managed in User Management.</p>
            </Panel>
          )}
          {tab === 'verification' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="space-y-5">
                <Panel title={academy ? 'Academy verification' : 'Business verification'} actions={<Badge tone={({ Verified: 'success', 'In review': 'warning', Rejected: 'error', 'Not submitted': 'neutral', 'Not required': 'neutral' } as const)[o.verification.status]} dot>{o.verification.status}</Badge>}>
                  {o.verification.status === 'Not required' ? <p className="text-[14px] text-ink-2">Corporate organizations don’t publish content, so document verification isn’t required. Business details below were provided at registration.</p> : <>
                    <h3 className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">Submitted documents</h3>
                    <ul className="mt-2 space-y-2">{o.verification.docs.map((d) => <li key={d.name} className="flex items-center gap-3 rounded-control border border-line p-3"><span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-50 text-brand-dark"><Icon name="file" size={18} /></span><div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">{d.name}</p><p className="text-[12px] text-ink-3">{d.size} · uploaded {fmtD(d.uploaded)}</p></div><Button size="sm" variant="ghost" leftIcon="eye" onClick={() => toast({ tone: 'info', title: 'Document preview', body: 'Opens in a secure viewer (prototype — sample file).' })}>View</Button></li>)}</ul>
                  </>}
                  <h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-ink-3">Submitted information</h3>
                  <div className="mt-2"><DL rows={[['Legal name', o.legal], ['Registration number', o.regNo], ['Country of registration', o.country], ['Website', o.website], ['Industry · category', `${o.industry} · ${o.category}`], ['Application reference', o.verification.ref ?? '—']]} /></div>
                  {academy && <ul className="mt-5 space-y-1.5">{['Authorized to register the organization', 'Owns or is licensed to publish all content', 'Will not publish real or leaked exam questions', 'Accepted Academy Terms and Content Policy'].map((x) => <li key={x} className="flex gap-2 text-[13px] text-ink-2"><Icon name="check-circle" size={15} className="mt-0.5 text-success" />{x}</li>)}</ul>}
                </Panel>
                {o.status === 'Pending' && <div className="flex flex-col gap-2 rounded-card border border-warning/40 bg-warning-50 p-4 sm:flex-row sm:items-center"><p className="flex-1 text-[14px] text-warning-700">Decision needed. Approval creates Academy access; rejection keeps the applicant’s personal account.</p><div className="flex gap-2"><Button variant="outline" onClick={() => setDialog('reject')}>Reject</Button><Button onClick={() => setDialog('approve')}>Approve</Button></div></div>}
              </div>
              <div className="space-y-5">
                <Panel title="Reviewer notes">{(orgNotes[id] ?? []).length ? <p className="text-[14px] text-ink-2">{orgNotes[id][orgNotes[id].length - 1].text}</p> : <p className="text-[13px] text-ink-3">No reviewer notes yet.</p>}<Button variant="link" size="sm" className="mt-2 !px-0" onClick={() => setTab('notes')}>All notes</Button></Panel>
                <Panel title="Review history"><ol className="space-y-3">{(o.verification.status === 'Verified' ? [['Approved by Tomás Herrera', o.registered], ['Documents checked', o.registered], ['Application submitted', o.registered]] : o.verification.status === 'Rejected' ? [['Rejected by Farida Rahman · content policy §3.2', o.registered], ['Application submitted', o.registered]] : o.verification.status === 'In review' ? [['Business and document checks in progress', TODAY], ['Application submitted', o.registered]] : [['Registered', o.registered]]).map(([t, d], i) => <li key={i} className="flex gap-2.5"><span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', i === 0 ? 'bg-brand' : 'bg-line-strong')} /><div><p className="text-[13px]">{t}</p><p className="text-[12px] text-ink-3">{fmtD(d)}</p></div></li>)}</ol></Panel>
              </div>
            </div>
          )}
          {tab === 'activity' && <Panel title="Organization activity"><ActivityList items={history} /></Panel>}
          {tab === 'notes' && <NotesPanel kind="org" id={id} />}
        </>}
      </div>
      {dialog === 'edit' && <EditOrgModal o={o} onClose={() => setDialog(null)} />}
      {dialog && dialog !== 'edit' && <OrgActionDialog kind={dialog} org={o} onClose={() => setDialog(null)} />}
      {ma && memberAction?.kind === 'remove' && <ConfirmDialog open onClose={() => setMemberAction(null)} title={`Remove ${fullName(ma.u)} from ${o.name}?`} icon="minus" tone="error" destructive confirmLabel="Remove membership" reason="required"
        body={<>Only this membership is removed.</>} consequences={[`${fullName(ma.u)} loses access to ${o.name} immediately.`, 'Their global VCS account is not deleted or suspended — they keep their candidate workspace and other organizations.', 'Work they created for the organization stays with the organization.']} onConfirm={(r) => applyMember('remove', r)} />}
      {ma && memberAction?.kind === 'status' && (
        <ConfirmDialog open onClose={() => setMemberAction(null)} title="Change membership status" icon="sliders" tone="brand" confirmLabel="Update membership" reason="optional"
          body={<div className="space-y-3"><p>{fullName(ma.u)} · {ma.m.role} at {o.name}. Currently <MemberBadge s={ma.m.status} /></p><Field label="New membership status" htmlFor="ms-new"><Select id="ms-new" value={newMemberStatus} onChange={setNewMemberStatus} options={(['Active', 'Suspended'] as MemberStatus[]).filter((s) => s !== ma.m.status).map((s) => ({ value: s, label: s }))} /></Field></div>}
          consequences={['Applies to this organization only.', `${fullName(ma.u)}’s global account stays ${ma.u.status}.`]} onConfirm={(r) => applyMember(newMemberStatus as MemberStatus, r)} />
      )}
    </>
  );
}

/* ================= edit ================= */
function EditOrgModal({ o, onClose }: { o: Org; onClose: () => void }) {
  const { setOrgs, log, toast } = useAdmin();
  const [f, setF] = useState({ name: o.name, legal: o.legal, website: o.website, industry: o.industry, category: o.category, country: o.country, address: o.address });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const e = { name: f.name.trim().length < 2 ? 'Enter the organization name' : '', legal: f.legal.trim().length < 2 ? 'Enter the legal name' : '', website: f.website && !URL_RE.test(f.website) ? 'Enter a valid website' : '' };
  const t = (k: keyof typeof e) => (touched && e[k] ? e[k] : undefined);
  const save = async () => { if (Object.values(e).some(Boolean)) { setTouched(true); return; } setBusy(true); await new Promise((r) => setTimeout(r, 700)); setBusy(false); setOrgs((os) => os.map((x) => (x.id === o.id ? { ...x, ...f } : x))); log({ kind: 'admin', text: `updated the profile of ${f.name}`, target: { kind: 'org', id: o.id } }); toast({ tone: 'success', title: 'Organization updated', body: 'Prototype — no real record changed.' }); onClose(); };
  return (
    <Modal open onClose={onClose} title={`Edit ${o.name}`} size="lg" footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button loading={busy} onClick={save}>Save changes</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Organization name" htmlFor="eo-name" required error={t('name')}><TextInput id="eo-name" value={f.name} invalid={!!t('name')} onChange={(x) => setF({ ...f, name: x.target.value })} /></Field>
        <Field label="Legal / business name" htmlFor="eo-legal" required error={t('legal')}><TextInput id="eo-legal" value={f.legal} invalid={!!t('legal')} onChange={(x) => setF({ ...f, legal: x.target.value })} /></Field>
        <Field label="Website" htmlFor="eo-web" error={t('website')}><TextInput id="eo-web" dir="ltr" value={f.website} invalid={!!t('website')} onChange={(x) => setF({ ...f, website: x.target.value })} /></Field>
        <Field label="Country" htmlFor="eo-country"><Select id="eo-country" value={f.country} onChange={(country) => setF({ ...f, country })} options={[...new Set([...COUNTRIES, f.country])].sort().map((c) => ({ value: c, label: c }))} /></Field>
        <Field label="Industry" htmlFor="eo-ind"><Select id="eo-ind" value={f.industry} onChange={(industry) => setF({ ...f, industry, category: INDUSTRIES[industry]?.[0] ?? '' })} options={Object.keys(INDUSTRIES).map((i) => ({ value: i, label: i }))} /></Field>
        <Field label="Business category" htmlFor="eo-cat"><Select id="eo-cat" value={f.category} onChange={(category) => setF({ ...f, category })} options={(INDUSTRIES[f.industry] ?? [f.category]).map((c) => ({ value: c, label: c }))} /></Field>
        <Field label="Address" htmlFor="eo-addr" className="sm:col-span-2"><Textarea id="eo-addr" rows={2} value={f.address} onChange={(x) => setF({ ...f, address: x.target.value })} /></Field>
        <div className="rounded-control border border-line bg-surface-2 p-3 text-[13px] sm:col-span-2"><p className="flex items-center gap-1.5 font-medium"><Icon name="lock" size={13} />Can’t be edited here</p><p className="mt-1 text-ink-3">Organization ID <span className="font-mono">{o.id}</span>, type ({o.type}), registration number and verification history. Status changes use Approve / Suspend / Reactivate so each has a recorded reason.</p></div>
      </div>
    </Modal>
  );
}

/* ================= create wizard ================= */
export function CreateOrgPage({ step: s0 = 0 }: { step?: number }) {
  const { go, orgs, users, setOrgs, setUsers, log, toast } = useAdmin();
  const [step, setStep] = useState(s0);
  const [max, setMax] = useState(s0);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(s0 > 0
    ? { type: 'Academy' as OrgType | null, name: 'Northstar Nursing Institute', legal: 'Northstar Nursing Institute Ltd', regNo: 'GH-CS-882041', website: 'northstar-nursing.example', industry: 'Healthcare', category: 'Nursing', country: 'Ghana', address: '14 Independence Ave, Accra', cName: 'Kwame Asante', cEmail: 'kwame.asante@example.com', cPhone: '+233 30 555 0188' }
    : { type: null as OrgType | null, name: '', legal: '', regNo: '', website: '', industry: '', category: '', country: '', address: '', cName: '', cEmail: '', cPhone: '' });
  const existing = users.find((u) => u.email.toLowerCase() === f.cEmail.trim().toLowerCase());
  const dupName = orgs.find((o) => o.name.toLowerCase() === f.name.trim().toLowerCase());
  const errs = [
    { type: !f.type ? 'Choose an organization type' : '' },
    { name: f.name.trim().length < 2 ? 'Enter the organization name' : dupName ? 'An organization with this name already exists' : '', legal: f.legal.trim().length < 2 ? 'Enter the legal / business name' : '', regNo: f.type === 'Academy' && f.regNo.trim().length < 3 ? 'Required for Academies' : '', website: f.website && !URL_RE.test(f.website) ? 'Enter a valid website' : '', industry: !f.industry ? 'Choose an industry' : '', country: !f.country ? 'Choose a country' : '' },
    { cName: !existing && f.cName.trim().length < 2 ? 'Enter the contact’s name' : '', cEmail: !EMAIL_RE.test(f.cEmail) ? 'Enter a valid email address' : '', cPhone: f.cPhone && !/^\+?[\d\s()-]{7,}$/.test(f.cPhone) ? 'Enter a valid phone number' : '' },
    {},
  ] as Record<string, string>[];
  const t = (k: string) => (touched && errs[step][k] ? errs[step][k] : undefined);
  const to = (i: number) => { setStep(i); setMax(Math.max(max, i)); setTouched(false); };
  const next = () => { if (Object.values(errs[step]).some(Boolean)) { setTouched(true); return; } to(step + 1); };
  const create = async () => {
    setBusy(true); await new Promise((r) => setTimeout(r, 1000)); setBusy(false);
    const id = `ORG-${2100 + orgs.length}`;
    let contactId = existing?.id;
    if (!existing) { contactId = `USR-${10300 + users.length}`; const [first, ...rest] = f.cName.trim().split(' '); setUsers((us) => [{ id: contactId!, first, last: rest.join(' ') || '—', email: f.cEmail.trim(), phone: f.cPhone, country: f.country, type: f.type === 'Academy' ? 'Academy Member' : 'Corporate Member', status: 'Pending', verified: false, registered: TODAY, lastLogin: null, mfa: false, locked: false, memberships: [{ orgId: id, role: ROLES[f.type!][0], status: 'Invited', joined: TODAY }] }, ...us]); }
    else setUsers((us) => us.map((u) => (u.id === existing.id ? { ...u, memberships: [...u.memberships, { orgId: id, role: ROLES[f.type!][0], status: 'Invited', joined: TODAY }] } : u)));
    setOrgs((os) => [{ id, name: f.name.trim(), initials: f.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(), tone: tones[os.length % tones.length], type: f.type!, legal: f.legal, regNo: f.regNo || '—', website: f.website, industry: f.industry, category: f.category, country: f.country, address: f.address, contactId: contactId!, status: 'Pending', registered: TODAY, verification: f.type === 'Academy' ? { status: 'Not submitted', docs: [] } : { status: 'Not required', docs: [] } }, ...os]);
    log({ kind: 'admin', text: `created ${f.type?.toLowerCase()} organization ${f.name}`, status: 'Pending', target: { kind: 'org', id } });
    toast({ tone: 'success', title: 'Organization created', body: existing ? `${fullName(existing)} was invited as primary contact — no new account created.` : 'A new account was created for the contact and invited (prototype).' });
    go({ name: 'org', id });
  };
  const inds = Object.keys(INDUSTRIES).map((i) => ({ value: i, label: i }));
  return (
    <>
      <AdminHeader back={{ label: 'All organizations', onClick: () => go({ name: 'orgs' }) }} title="Create organization" description="Registers an Academy or corporate organization. People are linked to it as members — no user account is duplicated." />
      <div className="mx-auto max-w-3xl">
        <div className="hidden sm:block"><Stepper steps={[{ label: 'Type' }, { label: 'Information' }, { label: 'Primary contact' }, { label: 'Review' }]} current={step} onStep={(i) => i <= max && to(i)} /></div>
        <p className="text-[13px] font-medium text-ink-2 sm:hidden">Step {step + 1} of 4</p>
        <section className="mt-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
          {step === 0 && (
            <fieldset><legend className="text-h3 font-semibold">Organization type</legend><p className="mt-1 text-[14px] text-ink-3">Candidates are individual users, not organizations.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Organization type">
                {([['Academy', 'store', 'Training providers that publish certification preparation products and mock exams. Starts as Pending until verified.'], ['Corporate', 'briefcase', 'Employers that assign practice exams to their teams and track readiness.']] as const).map(([v, ic, b]) => (
                  <button key={v} role="radio" aria-checked={f.type === v} onClick={() => setF({ ...f, type: v })} className={cx('flex flex-col items-start gap-2 rounded-card border p-4 text-start cursor-pointer transition-colors', focusRing, f.type === v ? 'border-brand bg-brand-50 ring-1 ring-brand/30' : 'border-line hover:border-line-strong')}>
                    <span className="flex w-full items-center justify-between"><span className="flex h-10 w-10 items-center justify-center rounded-control bg-surface text-brand-dark ring-1 ring-line"><Icon name={ic} size={20} /></span><span className={cx('flex h-5 w-5 items-center justify-center rounded-full border-2', f.type === v ? 'border-brand bg-brand' : 'border-line-strong')}>{f.type === v && <Icon name="check" size={12} className="text-white" strokeWidth={3} />}</span></span>
                    <span className="text-[15px] font-semibold">{v} organization</span><span className="text-[13px] text-ink-2">{b}</span>
                  </button>))}
              </div>{t('type') && <p role="alert" className="mt-2 text-[12px] text-error-700">{t('type')}</p>}
            </fieldset>
          )}
          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><h2 className="text-h3 font-semibold sm:col-span-2">Organization information</h2>
              <Field label="Organization name" htmlFor="co-name" required error={t('name')}><TextInput id="co-name" value={f.name} invalid={!!t('name')} onChange={(x) => setF({ ...f, name: x.target.value })} /></Field>
              <Field label="Legal / business name" htmlFor="co-legal" required error={t('legal')}><TextInput id="co-legal" value={f.legal} invalid={!!t('legal')} onChange={(x) => setF({ ...f, legal: x.target.value })} /></Field>
              <Field label="Registration number" htmlFor="co-reg" required={f.type === 'Academy'} optional={f.type !== 'Academy'} error={t('regNo')}><TextInput id="co-reg" value={f.regNo} invalid={!!t('regNo')} onChange={(x) => setF({ ...f, regNo: x.target.value })} /></Field>
              <Field label="Website" htmlFor="co-web" optional error={t('website')}><TextInput id="co-web" dir="ltr" placeholder="https://" value={f.website} invalid={!!t('website')} onChange={(x) => setF({ ...f, website: x.target.value })} /></Field>
              <Field label="Industry" htmlFor="co-ind" required error={t('industry')}><Select id="co-ind" value={f.industry || null} onChange={(industry) => setF({ ...f, industry, category: '' })} options={inds} placeholder="Choose industry" invalid={!!t('industry')} /></Field>
              <Field label="Category" htmlFor="co-cat" optional><Select id="co-cat" value={f.category || null} onChange={(category) => setF({ ...f, category })} options={(INDUSTRIES[f.industry] ?? []).map((c) => ({ value: c, label: c }))} placeholder={f.industry ? 'Choose category' : 'Choose an industry first'} disabled={!f.industry} /></Field>
              <Field label="Country" htmlFor="co-country" required error={t('country')}><Select id="co-country" value={f.country || null} onChange={(country) => setF({ ...f, country })} options={COUNTRIES.map((c) => ({ value: c, label: c }))} placeholder="Choose country" invalid={!!t('country')} /></Field>
              <Field label="Address" htmlFor="co-addr" optional className="sm:col-span-2"><Textarea id="co-addr" rows={2} value={f.address} onChange={(x) => setF({ ...f, address: x.target.value })} /></Field>
            </div>
          )}
          {step === 2 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><h2 className="text-h3 font-semibold">Primary contact</h2><p className="mt-1 text-[14px] text-ink-3">Enter the contact’s email first. If they already have a VCS account, it’s linked — not duplicated.</p></div>
              <Field label="Email" htmlFor="co-cemail" required error={t('cEmail')} className="sm:col-span-2"><TextInput id="co-cemail" type="email" value={f.cEmail} invalid={!!t('cEmail')} onChange={(x) => setF({ ...f, cEmail: x.target.value })} /></Field>
              {existing ? (
                <div className="sm:col-span-2"><div className="flex items-center gap-3 rounded-card border border-success/40 bg-success-50 p-4"><Avatar name={fullName(existing)} size={40} /><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold text-ink">{fullName(existing)} <IdText>{existing.id}</IdText></p><p className="text-[13px] text-success-700">Existing VCS account found — will be linked as primary contact. No new account is created.</p></div><AccountBadge s={existing.status} /></div></div>
              ) : <>
                <Field label="Contact person’s name" htmlFor="co-cname" required error={t('cName')}><TextInput id="co-cname" value={f.cName} invalid={!!t('cName')} onChange={(x) => setF({ ...f, cName: x.target.value })} /></Field>
                <Field label="Phone number" htmlFor="co-cphone" optional error={t('cPhone')}><TextInput id="co-cphone" type="tel" dir="ltr" value={f.cPhone} invalid={!!t('cPhone')} onChange={(x) => setF({ ...f, cPhone: x.target.value })} /></Field>
                {EMAIL_RE.test(f.cEmail) && <p className="text-[13px] text-ink-3 sm:col-span-2"><Icon name="info" size={13} className="me-1 inline" />No VCS account uses this email. One new global account will be created and invited — they set their own password.</p>}
              </>}
              <p className="rounded-control bg-surface-2 p-3 text-[13px] text-ink-2 sm:col-span-2">Try <button type="button" className="font-medium text-brand-dark underline cursor-pointer" onClick={() => setF({ ...f, cEmail: 'amara.okafor@example.com' })}>amara.okafor@example.com</button> to see an existing account being linked.</p>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-4"><h2 className="text-h3 font-semibold">Review and create</h2>
              {([['Organization type', 0, [['Type', `${f.type} organization`]]], ['Organization information', 1, [['Name', f.name], ['Legal / business name', f.legal], ['Registration number', f.regNo], ['Website', f.website], ['Industry', f.industry], ['Category', f.category], ['Country', f.country], ['Address', f.address]]], ['Primary contact', 2, [['Contact', existing ? `${fullName(existing)} (existing account ${existing.id})` : f.cName], ['Email', f.cEmail], ['Phone', existing ? existing.phone : f.cPhone]]]] as [string, number, [string, string][]][]).map(([h, i, rows]) => (
                <div key={h} className="rounded-card border border-line p-4"><div className="mb-2 flex items-center justify-between"><h3 className="text-[14px] font-semibold">{h}</h3><Button size="sm" variant="ghost" leftIcon="edit" onClick={() => to(i)}>Edit</Button></div><DL rows={rows} /></div>
              ))}
              <Alert tone="info" title="What happens next">The organization is created as <b>Pending</b>{f.type === 'Academy' ? ' with verification “Not submitted”. The contact is invited to upload documents; approve it from the Verification tab.' : '. Approve it to let the learning manager invite employees.'} {existing ? 'The existing account gets a membership invitation.' : 'One new account is created for the contact.'}</Alert>
            </div>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center">
            {step > 0 ? <Button variant="outline" leftIcon="arrow-left" onClick={() => to(step - 1)}>Back</Button> : <Button variant="ghost" onClick={() => go({ name: 'orgs' })}>Cancel</Button>}
            <span className="sm:ms-auto" />
            {step < 3 ? <Button rightIcon="arrow-right" onClick={next}>Continue</Button> : <Button loading={busy} leftIcon="check" onClick={create}>{busy ? 'Creating…' : 'Create organization'}</Button>}
          </div>
        </section>
      </div>
    </>
  );
}
