/* VCS · Milestone 7 · Vendor Portal – Foundation — interactive prototype.
   A vendor organization's own workspace: shell, dashboard, organization profile, team, roles & permissions, settings and activity.
   It continues the Milestone 3 identity/membership model and the Milestone 4/5 sample organizations; the Platform Admin portal is unchanged.
   Demonstration data only: no invitation is sent, no profile is updated on a server and no permission is enforced. */
import { useMemo, useRef, useState } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import type { Notif } from './vcs/shell';
import { ACTIVITY0, CUSTOM_ROLES0, GLOBAL_USERS, INVITES0, MEMBERS0, NOW, ORGS0, PERSONAS, ROLE_HISTORY0, type Activity, type Invite, type Member, type OrgProfile, type Persona, type Role, type RoleEvent, type VStatus, type WsSettings } from './vp/data';
import { VendorCtx, VendorShell, type Account, type DataMode, type NotifPrefs, type VRoute, type VendorCtxT } from './vp/kit';
import { DashboardPage } from './vp/dashboard';
import { CompletionPage, OrgEdit, OrgOverview, OrgPreviewPage, VerificationPage } from './vp/org';
import { InvitationsPage, MemberList, MemberPage, TeamHome } from './vp/team';
import { AssignPage, HistoryPage, MatrixPage, RoleEditor, RoleList, RolePage, RolesHome } from './vp/roles';
import { AccountSettings, ActivityLog, NOTIF_DEFAULT, NotificationPrefs, WorkspaceSettings } from './vp/settings';

type Jump = { g: string; label: string; r: VRoute; p?: Persona; org?: string; v?: VStatus; mode?: DataMode };
const J = (g: string, label: string, r: VRoute, x: Partial<Jump> = {}): Jump => ({ g, label, r, ...x });
const JUMP: Jump[] = [
  J('Shell & dashboard', '1 · Vendor portal shell', { page: 'dashboard' }),
  J('Shell & dashboard', '1b · Organization switcher (member of 2 orgs)', { page: 'dashboard' }, { p: 'daniel' }),
  J('Shell & dashboard', '1c · Switcher with pending membership + invite', { page: 'dashboard' }, { p: 'amara' }),
  J('Shell & dashboard', '2 · Dashboard · verified organization', { page: 'dashboard' }),
  J('Shell & dashboard', '2b · Dashboard · pending verification', { page: 'dashboard' }, { p: 'nusrat' }),
  J('Shell & dashboard', '2c · Dashboard · more information required', { page: 'dashboard' }, { p: 'nusrat', v: 'More Information Required' }),
  J('Shell & dashboard', '2d · Dashboard · organization suspended', { page: 'dashboard' }, { v: 'Suspended' }),
  J('Shell & dashboard', '2e · Dashboard · read-only reviewer', { page: 'dashboard' }, { p: 'daniel' }),
  J('Organization', '3 · Organization profile overview', { page: 'org' }),
  J('Organization', '3b · Profile · view-only role', { page: 'org' }, { p: 'daniel' }),
  J('Organization', '4 · Edit organization profile', { page: 'org', view: 'edit' }),
  J('Organization', '4b · Public marketplace preview', { page: 'org', view: 'preview' }),
  J('Organization', '5 · Verification · approved', { page: 'org', view: 'verification' }),
  J('Organization', '5b · Verification · pending (missing document)', { page: 'org', view: 'verification' }, { p: 'nusrat' }),
  J('Organization', '5c · Verification · more information required', { page: 'org', view: 'verification' }, { p: 'nusrat', v: 'More Information Required' }),
  J('Organization', '5d · Verification · suspended', { page: 'org', view: 'verification' }, { v: 'Suspended' }),
  J('Organization', '6 · Profile completion', { page: 'org', view: 'completion' }, { p: 'nusrat' }),
  J('Team', '7 · Team dashboard', { page: 'team' }),
  J('Team', '8 · Member list', { page: 'team', view: 'members' }),
  J('Team', '8b · Members · suspended filter', { page: 'team', view: 'members', filter: { status: 'Suspended' } }),
  J('Team', '8c · Members · no search results', { page: 'team', view: 'members', filter: { q: 'zzqx' } }),
  J('Team', '9 · Invite member', { page: 'team', view: 'members', dialog: 'invite' }),
  J('Team', '10 · Invitation management', { page: 'team', view: 'invitations' }),
  J('Team', '10b · Invitations · expired', { page: 'team', view: 'invitations', filter: { status: 'Expired' } }),
  J('Team', '10c · Invitation details (pending)', { page: 'team', view: 'invitations', id: 'INV-7012' }),
  J('Team', '10d · Revoke invitation confirmation', { page: 'team', view: 'invitations', dialog: 'revoke' }),
  J('Team', '11 · Member details', { page: 'team', view: 'member', id: 'MBR-1002' }),
  J('Team', '11b · Member · pending approval', { page: 'team', view: 'member', id: 'MBR-1012' }),
  J('Team', '11c · Member · suspended membership', { page: 'team', view: 'member', id: 'MBR-1010' }),
  J('Team', '11d · Member · last active owner (protected)', { page: 'team', view: 'member', id: 'MBR-1001' }),
  J('Team', '12 · Edit member role', { page: 'team', view: 'member', id: 'MBR-1003', dialog: 'role' }),
  J('Team', '12b · Edit role · last owner warning', { page: 'team', view: 'member', id: 'MBR-1001', dialog: 'role' }),
  J('Team', '13 · Bulk · change role', { page: 'team', view: 'members', select: ['MBR-1006', 'MBR-1013', 'MBR-1012'], dialog: 'bulk-role' }),
  J('Team', '13b · Bulk · remove (protected members skipped)', { page: 'team', view: 'members', select: ['MBR-1001', 'MBR-1008', 'MBR-1010'], dialog: 'bulk-remove' }),
  J('Team', '13c · Last Owner protection dialog', { page: 'team', view: 'members', dialog: 'last-owner' }),
  J('Roles', '14 · Roles dashboard', { page: 'roles' }),
  J('Roles', '15 · Role list', { page: 'roles', view: 'list' }),
  J('Roles', '16 · Role details · system role', { page: 'roles', view: 'role', id: 'exam-mgr' }),
  J('Roles', '16b · Role details · inactive custom role', { page: 'roles', view: 'role', id: 'c-contract-rev' }),
  J('Roles', '17 · Create custom role', { page: 'roles', view: 'new' }),
  J('Roles', '17b · Duplicate a system role', { page: 'roles', view: 'new', id: 'reviewer' }),
  J('Roles', '18 · Edit custom role', { page: 'roles', view: 'edit', id: 'c-content-lead' }),
  J('Roles', '19 · Permission matrix', { page: 'roles', view: 'matrix' }),
  J('Roles', '20 · Role assignment', { page: 'roles', view: 'assign', filter: { member: 'MBR-1006' }, id: 'c-content-lead' }),
  J('Roles', '21 · Role change history', { page: 'roles', view: 'history' }),
  J('Settings & activity', '22 · Workspace settings', { page: 'ws-settings' }),
  J('Settings & activity', '22b · Workspace settings · view only', { page: 'ws-settings' }, { p: 'daniel' }),
  J('Settings & activity', '23 · Account settings', { page: 'account' }),
  J('Settings & activity', '24 · Notification preferences', { page: 'notify' }),
  J('Settings & activity', '25 · Workspace activity log', { page: 'activity' }),
  J('Settings & activity', '25b · Activity · security events', { page: 'activity', filter: { type: 'security' } }),
  J('States', 'S · Loading', { page: 'team', view: 'members' }, { mode: 'loading' }),
  J('States', 'S · Empty team', { page: 'team', view: 'members' }, { mode: 'empty' }),
  J('States', 'S · Error', { page: 'team', view: 'members' }, { mode: 'error' }),
  J('States', 'S · No permission (reviewer → role assignment)', { page: 'roles', view: 'assign' }, { p: 'daniel' }),
  J('States', 'S · Unauthorized action (reviewer invites)', { page: 'team', view: 'members', dialog: 'invite' }, { p: 'daniel' }),
  J('States', 'S · New organization (Brightpath team)', { page: 'team' }, { p: 'nusrat' }),
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const firstOrg = (p: Persona, members: Member[]) => { const uid = PERSONAS.find((x) => x.id === p)!.userId; return members.find((m) => m.userId === uid && m.status === 'Active')!.orgId; };
const accountOf = (p: Persona): Account => { const u = GLOBAL_USERS.find((x) => x.id === PERSONAS.find((y) => y.id === p)!.userId)!; return { first: u.first, last: u.last, email: u.email, phone: u.id === 'USR-10011' ? '+44 7700 900123' : '', photo: null, title: '' }; };
const NOTIFS: Record<string, Notif[]> = {
  'ORG-2001': [
    { id: 1, icon: 'user', tone: 'text-warning', title: 'Samuel Okoye accepted an invitation and needs approval', time: '2 days ago', unread: true },
    { id: 2, icon: 'clock', tone: 'text-warning', title: 'Invitation to marcus.bell@atlas-eng.example expires tomorrow', time: '5 h ago', unread: true },
    { id: 3, icon: 'settings', tone: 'text-info', title: 'Sophie Laurent changed the workspace time zone', time: 'Yesterday', unread: false },
  ] as Notif[],
  'ORG-2003': [{ id: 1, icon: 'mail', tone: 'text-info', title: 'Lena Brooks invited p.adeyemi@atlas-eng.example', time: '4 days ago', unread: true }] as Notif[],
  'ORG-2004': [
    { id: 1, icon: 'clipboard', tone: 'text-warning', title: 'Your organization is awaiting VCS verification', time: '1 h ago', unread: true },
    { id: 2, icon: 'alert', tone: 'text-error', title: 'Authorization letter is still missing', time: '1 h ago', unread: true },
  ] as Notif[],
  'ORG-2002': [] as Notif[],
};
let seq = 0;

export const GeneratedComponent = () => {
  const [persona, setPersona] = useState<Persona>('oliver');
  const [members, setMembers] = useState<Member[]>(MEMBERS0);
  const [orgId, setOrgId] = useState('ORG-2001');
  const [route, setRoute] = useState<VRoute>({ page: 'dashboard' });
  const [jump, setJump] = useState('');
  const [orgs, setOrgs] = useState<OrgProfile[]>(ORGS0);
  const [invites, setInvites] = useState<Invite[]>(INVITES0);
  const [custom, setCustom] = useState<Record<string, Role[]>>(CUSTOM_ROLES0);
  const [activity, setActivity] = useState<Activity[]>(ACTIVITY0);
  const [roleHistory, setRoleHistory] = useState<RoleEvent[]>(ROLE_HISTORY0);
  const [ws, setWsAll] = useState<Record<string, WsSettings>>({});
  const [account, setAccount] = useState<Account>(accountOf('oliver'));
  const [notif, setNotif] = useState<NotifPrefs>(NOTIF_DEFAULT);
  const [dataMode, setDataMode] = useState<DataMode>('ready');
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const me = GLOBAL_USERS.find((u) => u.id === PERSONAS.find((p) => p.id === persona)!.userId)!;
  const actor = `${account.first} ${account.last}`;
  const go = (r: VRoute) => { setRoute(r); setJump(''); top.current?.scrollIntoView({ block: 'start' }); };
  const ctx: VendorCtxT = {
    route, go, toast: push, persona, me, orgId, setOrgId, dataMode, orgs, setOrgs, members, setMembers, invites, setInvites, custom, setCustom,
    activity, log: (a) => setActivity((xs) => [{ ...a, id: `ACT-${5102 + ++seq}`, at: NOW, orgId, actor }, ...xs]),
    roleHistory, logRole: (e) => setRoleHistory((xs) => [{ ...e, id: `RH-${400 + ++seq}`, at: NOW, orgId, admin: actor }, ...xs]),
    ws, setWs: (id, s) => setWsAll((w) => ({ ...w, [id]: s })), account, setAccount, notif, setNotif,
  };
  const switchPersona = (p: Persona, ms = members) => { setPersona(p); setOrgId(firstOrg(p, ms)); setAccount(accountOf(p)); };
  const setV = (v: VStatus, id = orgId) => setOrgs((os) => os.map((o) => (o.id === id ? { ...o, vstatus: v } : o)));
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    setMembers(MEMBERS0); setInvites(INVITES0); setCustom(CUSTOM_ROLES0); setOrgs(ORGS0);
    const p = j.p ?? 'oliver'; setPersona(p); const oid = j.org ?? firstOrg(p, MEMBERS0); setOrgId(oid); setAccount(accountOf(p));
    if (j.v) setOrgs(ORGS0.map((o) => (o.id === oid ? { ...o, vstatus: j.v! } : o)));
    setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); top.current?.scrollIntoView({ block: 'start' });
  };
  const reset = () => { setMembers(MEMBERS0); setInvites(INVITES0); setCustom(CUSTOM_ROLES0); setOrgs(ORGS0); setActivity(ACTIVITY0); setRoleHistory(ROLE_HISTORY0); setWsAll({}); setNotif(NOTIF_DEFAULT); setDataMode('ready'); switchPersona('oliver', MEMBERS0); go({ page: 'dashboard' }); };
  const org = orgs.find((o) => o.id === orgId)!;
  const r = route;
  const crumbs = useMemo(() => {
    const W = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    const L: Record<string, string> = { dashboard: 'Dashboard', org: 'Organization profile', team: 'Team management', roles: 'Roles & permissions', 'ws-settings': 'Workspace settings', account: 'Account settings', notify: 'Notification preferences', activity: 'Activity log' };
    const sec = { label: L[r.page], onClick: () => go({ page: r.page }) };
    const V: Record<string, string> = { edit: 'Edit profile', preview: 'Public preview', verification: 'Verification', completion: 'Profile completion', members: 'Members', invitations: 'Invitations', member: 'Member details', list: 'Roles', role: 'Role details', new: 'Create role', matrix: 'Permission matrix', assign: 'Assign role', history: 'Change history' };
    const mid = r.view === 'member' ? [{ label: 'Members', onClick: () => go({ page: 'team', view: 'members' }) }] : r.view === 'role' || (r.view === 'edit' && r.page === 'roles') ? [{ label: 'Roles', onClick: () => go({ page: 'roles', view: 'list' }) }] : [];
    return r.view ? [W, sec, ...mid, { label: r.page === 'roles' && r.view === 'edit' ? 'Edit role' : V[r.view] ?? r.view }] : [W, { label: L[r.page] }];
  }, [r, org.name]);
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${r.page}-${r.view ?? ''}-${r.id ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${(r.select ?? []).join()}-${orgId}-${persona}-${dataMode}`;
  return (
    <VendorCtx.Provider value={ctx}>
      <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
        <div className="bg-brand-dark text-white">
          <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
            <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="store" size={13} /><span className="hidden sm:inline">VCS Vendor Portal prototype</span><span className="sm:hidden">Prototype</span></span>
            <span className="hidden text-white/70 2xl:inline">Milestone 7 · sample data · nothing is sent or enforced</span>
            <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
              <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[140px] sm:max-w-[220px]')}>
                <option value="">Current screen</option>
                {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
              </select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
              <select aria-label="Signed-in person" value={persona} onChange={(e) => { switchPersona(e.target.value as Persona); go({ page: 'dashboard' }); }} className={cx(sel, 'max-w-[120px] sm:max-w-[190px]')}>{PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>)}</select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Verification</span>
              <select aria-label="Simulated verification status of the active organization" value={org.vstatus} onChange={(e) => setV(e.target.value as VStatus)} className={sel}>{(['Pending Verification', 'Approved', 'More Information Required', 'Suspended'] as VStatus[]).map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Data</span>
              <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
            <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
          </div>
        </div>
        <VendorShell crumbs={crumbs} notifs={NOTIFS[orgId] ?? []}>
          <div key={keyOf}>
            {r.page === 'dashboard' && <DashboardPage />}
            {r.page === 'org' && ({ edit: <OrgEdit />, preview: <OrgPreviewPage />, verification: <VerificationPage />, completion: <CompletionPage /> }[r.view ?? ''] ?? <OrgOverview />)}
            {r.page === 'team' && ({ members: <MemberList />, invitations: <InvitationsPage />, member: <MemberPage id={r.id} /> }[r.view ?? ''] ?? <TeamHome />)}
            {r.page === 'roles' && ({ list: <RoleList />, role: <RolePage id={r.id} />, new: <RoleEditor mode="new" id={r.id} />, edit: <RoleEditor mode="edit" id={r.id} />, matrix: <MatrixPage />, assign: <AssignPage />, history: <HistoryPage /> }[r.view ?? ''] ?? <RolesHome />)}
            {r.page === 'ws-settings' && <WorkspaceSettings />}
            {r.page === 'account' && <AccountSettings />}
            {r.page === 'notify' && <NotificationPrefs />}
            {r.page === 'activity' && <ActivityLog />}
          </div>
        </VendorShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </VendorCtx.Provider>
  );
};
