/* VCS · Milestone 4 · Platform Admin – Core — interactive prototype.
   Dashboard, User Management and Organization Management inside the Platform Admin shell (M1 design system).
   Demonstration data only: every create / update / suspend is simulated and labelled as such. */
import { useRef, useState } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import { ACTIVITY0, ADMIN, ORGS0, ORG_NOTES, USERS0, USER_NOTES, type Activity, type Note } from './admin/data';
import { AdminCtx, AdminShell, orgById, userById, type AdminCtxT, type AdminRoute, type DataMode } from './admin/kit';
import { DashboardPage } from './admin/dashboard';
import { CreateUserPage, ImportUsersPage, UserDetailPage, UsersPage } from './admin/users';
import { CreateOrgPage, OrgDetailPage, OrgsPage } from './admin/orgs';

const U = 'USR-10004', O = 'ORG-2004';
const JUMP: { g: string; label: string; r: AdminRoute }[] = [
  { g: 'Shell & dashboard', label: '1 · Application shell', r: { name: 'dashboard' } },
  { g: 'Shell & dashboard', label: '2 · Platform Admin dashboard', r: { name: 'dashboard' } },
  { g: 'User Management', label: '3 · User list', r: { name: 'users' } },
  { g: 'User Management', label: '4 · User details – Overview', r: { name: 'user', id: U, tab: 'overview' } },
  { g: 'User Management', label: '5 · User details – Memberships', r: { name: 'user', id: U, tab: 'memberships' } },
  { g: 'User Management', label: '6 · User details – Activity history', r: { name: 'user', id: U, tab: 'activity' } },
  { g: 'User Management', label: '7 · User details – Account security', r: { name: 'user', id: 'USR-10070', tab: 'security' } },
  { g: 'User Management', label: '8 · User details – Admin notes', r: { name: 'user', id: 'USR-10070', tab: 'notes' } },
  { g: 'User Management', label: '9 · Create user', r: { name: 'user-new' } },
  { g: 'User Management', label: '10 · Edit user', r: { name: 'user', id: U, dialog: 'edit' } },
  { g: 'User Management', label: '11 · Bulk user actions', r: { name: 'users', select: ['USR-10065', 'USR-10068', 'USR-10072'], filter: { verified: 'no' } } },
  { g: 'User Management', label: '11b · Bulk suspend confirmation', r: { name: 'users', select: ['USR-10061', 'USR-10062'], bulk: 'suspend' } },
  { g: 'User Management', label: '12 · Bulk user import', r: { name: 'user-import' } },
  { g: 'User Management', label: '12b · Import preview & validation', r: { name: 'user-import', step: 1 } },
  { g: 'User Management', label: 'H · Account action: Suspend', r: { name: 'user', id: 'USR-10061', dialog: 'suspend' } },
  { g: 'User Management', label: 'H · Account action: Deactivate', r: { name: 'user', id: 'USR-10061', dialog: 'deactivate' } },
  { g: 'User Management', label: 'H · Account action: Resend verification', r: { name: 'user', id: 'USR-10065', dialog: 'resend' } },
  { g: 'Organization Management', label: '13 · Organization list', r: { name: 'orgs' } },
  { g: 'Organization Management', label: '14 · Org details – Overview', r: { name: 'org', id: O, tab: 'overview' } },
  { g: 'Organization Management', label: '15 · Org details – Members', r: { name: 'org', id: 'ORG-2001', tab: 'members' } },
  { g: 'Organization Management', label: '16 · Org details – Verification', r: { name: 'org', id: O, tab: 'verification' } },
  { g: 'Organization Management', label: '17 · Org details – Activity', r: { name: 'org', id: 'ORG-2001', tab: 'activity' } },
  { g: 'Organization Management', label: '18 · Org details – Admin notes', r: { name: 'org', id: 'ORG-2007', tab: 'notes' } },
  { g: 'Organization Management', label: '19 · Create organization wizard', r: { name: 'org-new' } },
  { g: 'Organization Management', label: '20 · Edit organization', r: { name: 'org', id: 'ORG-2001', dialog: 'edit' } },
  { g: 'Organization Management', label: '21a · Approve organization', r: { name: 'org', id: O, tab: 'verification', dialog: 'approve' } },
  { g: 'Organization Management', label: '21b · Reject organization', r: { name: 'org', id: 'ORG-2006', tab: 'verification', dialog: 'reject' } },
  { g: 'Organization Management', label: '22a · Suspend organization', r: { name: 'org', id: 'ORG-2001', dialog: 'suspend' } },
  { g: 'Organization Management', label: '22b · Reactivate organization', r: { name: 'org', id: 'ORG-2007', dialog: 'reactivate' } },
];
const GROUPS = ['Shell & dashboard', 'User Management', 'Organization Management'];
const keyOf = (r: AdminRoute) => JSON.stringify(r);
let seq = 0;

export const GeneratedComponent = ({ initialRoute }: { initialRoute?: AdminRoute }) => {
  const [route, setRoute] = useState<AdminRoute>(initialRoute ?? { name: 'dashboard' });
  const [jumpLabel, setJumpLabel] = useState<string>('');
  const [users, setUsersRaw] = useState(USERS0);
  const [orgs, setOrgsRaw] = useState(ORGS0);
  const [activity, setActivity] = useState<Activity[]>(ACTIVITY0);
  const [userNotes, setUserNotes] = useState<Record<string, Note[]>>(USER_NOTES);
  const [orgNotes, setOrgNotes] = useState<Record<string, Note[]>>(ORG_NOTES);
  const [dataMode, setDataMode] = useState<DataMode>('ready');
  const [denied, setDenied] = useState(false);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const nowStamp = () => { const d = new Date(); return `2026-12-18T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const go = (r: AdminRoute) => { setRoute(r); setJumpLabel(''); top.current?.scrollIntoView({ block: 'start' }); };
  const ctx: AdminCtxT = {
    route, go, toast: push, users, setUsers: (f) => setUsersRaw(f), orgs, setOrgs: (f) => setOrgsRaw(f), activity,
    log: (a) => setActivity((xs) => [{ ...a, id: `x${++seq}`, at: nowStamp(), actor: ADMIN.name }, ...xs]),
    userNotes, orgNotes, nowStamp, dataMode, denied,
    addNote: (kind, id, text) => (kind === 'user' ? setUserNotes : setOrgNotes)((n) => ({ ...n, [id]: [...(n[id] ?? []), { id: `nn${++seq}`, author: ADMIN.name, at: nowStamp(), text }] })),
  };
  const reset = () => { setUsersRaw(USERS0); setOrgsRaw(ORGS0); setActivity(ACTIVITY0); setUserNotes(USER_NOTES); setOrgNotes(ORG_NOTES); setDataMode('ready'); setDenied(false); go({ name: 'dashboard' }); };
  const r = route;
  const user = r.name === 'user' ? userById(users, r.id) : undefined;
  const org = r.name === 'org' ? orgById(orgs, r.id) : undefined;
  const UM = { label: 'User Management', onClick: () => go({ name: 'users' }) }, OM = { label: 'Organization Management', onClick: () => go({ name: 'orgs' }) };
  const head: { title: string; crumbs: { label: string; onClick?: () => void }[] } =
    r.name === 'dashboard' ? { title: 'Dashboard', crumbs: [{ label: 'Platform Administration' }, { label: 'Dashboard' }] }
    : r.name === 'users' ? { title: 'User Management', crumbs: [{ label: 'Platform Administration' }, { label: 'User Management' }] }
    : r.name === 'user' ? { title: user ? `${user.first} ${user.last}` : 'User', crumbs: [{ label: 'Platform Administration' }, UM, { label: user ? `${user.first} ${user.last}` : 'User' }] }
    : r.name === 'user-new' ? { title: 'Create user', crumbs: [{ label: 'Platform Administration' }, UM, { label: 'Create user' }] }
    : r.name === 'user-import' ? { title: 'Import users', crumbs: [{ label: 'Platform Administration' }, UM, { label: 'Import users' }] }
    : r.name === 'orgs' ? { title: 'Organization Management', crumbs: [{ label: 'Platform Administration' }, { label: 'Organization Management' }] }
    : r.name === 'org' ? { title: org?.name ?? 'Organization', crumbs: [{ label: 'Platform Administration' }, OM, { label: org?.name ?? 'Organization' }] }
    : { title: 'Create organization', crumbs: [{ label: 'Platform Administration' }, OM, { label: 'Create organization' }] };
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  return (
    <AdminCtx.Provider value={ctx}>
      <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
        <div className="bg-ink text-white">
          <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
            <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="shield" size={13} /><span className="hidden sm:inline">VCS Platform Admin prototype</span><span className="sm:hidden">Prototype</span></span>
            <span className="hidden text-white/60 2xl:inline">Milestone 4 · demonstration data · actions are simulated</span>
            <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Jump to</span>
              <select aria-label="Jump to prototype screen" value={jumpLabel} onChange={(e) => { const j = JUMP.find((x) => x.label === e.target.value); if (j) { setDenied(false); setDataMode('ready'); setRoute(j.r); setJumpLabel(j.label); top.current?.scrollIntoView({ block: 'start' }); } }} className={cx(sel, 'max-w-[150px] sm:max-w-[220px]')}>
                <option value="">Current screen</option>
                {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
              </select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Data</span>
              <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Signed in as</span>
              <select aria-label="Simulated access" value={denied ? 'vendor' : 'admin'} onChange={(e) => setDenied(e.target.value === 'vendor')} className={sel}><option value="admin">Platform Admin</option><option value="vendor">Vendor admin · no access</option></select></label>
            <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
          </div>
        </div>
        <AdminShell title={head.title} crumbs={head.crumbs}>
          <div key={keyOf(r) + dataMode}>
            {r.name === 'dashboard' && <DashboardPage />}
            {r.name === 'users' && <UsersPage filter={r.filter} select={r.select} bulk={r.bulk} />}
            {r.name === 'user' && <UserDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'user-new' && <CreateUserPage />}
            {r.name === 'user-import' && <ImportUsersPage step={r.step} />}
            {r.name === 'orgs' && <OrgsPage filter={r.filter} />}
            {r.name === 'org' && <OrgDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'org-new' && <CreateOrgPage step={r.step} />}
          </div>
        </AdminShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </AdminCtx.Provider>
  );
};
