/* VCS · Milestone 5 · Platform Admin – Operations — interactive prototype.
   Adds Vendor Verification, Industry & Taxonomy and Content Moderation to the approved Milestone 4 shell.
   Milestone 4 screens (dashboard, users, organizations) are reused unchanged. Demonstration data only; every action is simulated. */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import { ACTIVITY0, ADMIN, ORG_NOTES, USER_NOTES, type Activity, type Note } from './admin/data';
import { ADMIN_NOTIFS, AdminCtx, AdminShell, NAV, orgById, userById, type AdminCtxT, type AdminRoute, type DataMode } from './admin/kit';
import type { NavGroup, Notif } from './vcs/shell';
import { APPS0, CASES0, MOD_HISTORY0, ORGS_M5, REPORTS0, TAX0, TAX_HISTORY0, USERS_M5, type Application, type ModEvent, type TaxChange } from './ops/data';
import { OpsCtx, type OpsCtxT } from './ops/kit';
import { AppDetailPage, VerifyDashboard, VerifyListPage } from './ops/verify';
import { CategoriesPage, DomainsPage, ExplorerPage, IndustriesPage, SubcategoriesPage, TaxHistoryPage, TaxonomyHome } from './ops/taxonomy';
import { CasePage, ModHistoryPage, ModerationHome, QueuePage, ReportsPage } from './ops/moderation';
import { DashboardPage } from './admin/dashboard';
import { CreateUserPage, ImportUsersPage, UserDetailPage, UsersPage } from './admin/users';
import { CreateOrgPage, OrgDetailPage, OrgsPage } from './admin/orgs';

const U = 'USR-10004', O = 'ORG-2004';
const X = (section: string, view: string, extra: Partial<Extract<AdminRoute, { name: 'ext' }>> = {}): AdminRoute => ({ name: 'ext', section, view, ...extra });
const JUMP: { g: string; label: string; r: AdminRoute }[] = [
  { g: 'M5 · Vendor Verification', label: 'V1 · Verification dashboard', r: X('verify', 'home') },
  { g: 'M5 · Vendor Verification', label: 'V2 · Vendor application list', r: X('verify', 'list') },
  { g: 'M5 · Vendor Verification', label: 'V2b · Bulk reviewer assignment', r: X('verify', 'list', { filter: { reviewer: 'unassigned' }, select: ['VAP-SAMPLE-1042', 'VAP-2026-1047', 'VAP-2026-1049'] }) },
  { g: 'M5 · Vendor Verification', label: 'V3 · Application details', r: X('verify', 'app', { id: 'VAP-2026-0998' }) },
  { g: 'M5 · Vendor Verification', label: 'V3b · Missing document (Brightpath)', r: X('verify', 'app', { id: 'VAP-SAMPLE-1042', tab: 'documents' }) },
  { g: 'M5 · Vendor Verification', label: 'V3c · Review in progress, checklist complete', r: X('verify', 'app', { id: 'VAP-2026-0971', tab: 'checklist' }) },
  { g: 'M5 · Vendor Verification', label: 'V4 · Assign reviewer', r: X('verify', 'app', { id: 'VAP-SAMPLE-1042', dialog: 'assign' }) },
  { g: 'M5 · Vendor Verification', label: 'V4b · Mark under review', r: X('verify', 'app', { id: 'VAP-2026-1038', dialog: 'under-review' }) },
  { g: 'M5 · Vendor Verification', label: 'V5 · Request more information', r: X('verify', 'app', { id: 'VAP-2026-0998', dialog: 'info' }) },
  { g: 'M5 · Vendor Verification', label: 'V6 · Approve vendor', r: X('verify', 'app', { id: 'VAP-2026-0971', dialog: 'approve' }) },
  { g: 'M5 · Vendor Verification', label: 'V7 · Reject application', r: X('verify', 'app', { id: 'VAP-2026-1031', dialog: 'reject' }) },
  { g: 'M5 · Vendor Verification', label: 'V8 · Review history', r: X('verify', 'app', { id: 'VAP-2026-0954', tab: 'history' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T9 · Taxonomy dashboard', r: X('taxonomy', 'home') },
  { g: 'M5 · Industry & Taxonomy', label: 'T10 · Industry management', r: X('taxonomy', 'industries') },
  { g: 'M5 · Industry & Taxonomy', label: 'T11 · Create industry', r: X('taxonomy', 'industries', { dialog: 'new' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T11b · Edit industry', r: X('taxonomy', 'industries', { dialog: 'edit', filter: { item: 'mfg' } }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T12 · Category management', r: X('taxonomy', 'categories', { id: 'it' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T13 · Create category', r: X('taxonomy', 'categories', { id: 'health', dialog: 'new' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T14 · Subcategory management', r: X('taxonomy', 'subcategories') },
  { g: 'M5 · Industry & Taxonomy', label: 'T15 · Create subcategory', r: X('taxonomy', 'subcategories', { dialog: 'new' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T16 · Hierarchy explorer', r: X('taxonomy', 'explorer') },
  { g: 'M5 · Industry & Taxonomy', label: 'T16b · Inactive items (Maritime)', r: X('taxonomy', 'explorer', { id: 'mar-deck', filter: { status: 'Inactive' } }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T17 · Certification domains', r: X('taxonomy', 'domains') },
  { g: 'M5 · Industry & Taxonomy', label: 'T17b · Create certification domain', r: X('taxonomy', 'domains', { dialog: 'new' }) },
  { g: 'M5 · Industry & Taxonomy', label: 'T18 · Taxonomy change history', r: X('taxonomy', 'history') },
  { g: 'M5 · Content Moderation', label: 'C19 · Moderation dashboard', r: X('moderation', 'home') },
  { g: 'M5 · Content Moderation', label: 'C20 · Moderation queue', r: X('moderation', 'queue') },
  { g: 'M5 · Content Moderation', label: 'C21 · Case details', r: X('moderation', 'case', { id: 'MOD-3101' }) },
  { g: 'M5 · Content Moderation', label: 'C21b · Escalated, hidden case', r: X('moderation', 'case', { id: 'MOD-3104' }) },
  { g: 'M5 · Content Moderation', label: 'C21c · Request changes', r: X('moderation', 'case', { id: 'MOD-3101', dialog: 'changes' }) },
  { g: 'M5 · Content Moderation', label: 'C21d · Reject content', r: X('moderation', 'case', { id: 'MOD-3103', dialog: 'reject' }) },
  { g: 'M5 · Content Moderation', label: 'C21e · Escalate case', r: X('moderation', 'case', { id: 'MOD-3106', dialog: 'escalate' }) },
  { g: 'M5 · Content Moderation', label: 'C22 · Reported content', r: X('moderation', 'reports') },
  { g: 'M5 · Content Moderation', label: 'C23 · Moderation history', r: X('moderation', 'history') },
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
const GROUPS = ['M5 · Vendor Verification', 'M5 · Industry & Taxonomy', 'M5 · Content Moderation', 'Shell & dashboard', 'User Management', 'Organization Management'];
const NAV_M5: NavGroup[] = [
  NAV[0],
  { id: 'ops', label: 'Platform Operations', items: [
    { id: 'verify', label: 'Vendor Verification', icon: 'clipboard', badge: 4 },
    { id: 'taxonomy', label: 'Industry & Taxonomy', icon: 'tags' },
    { id: 'moderation', label: 'Content Moderation', icon: 'flag' },
  ] },
  { id: 'later', label: 'Future modules', items: [
    { id: 'x-catalog', label: 'Products & pricing', icon: 'cart', disabled: true, hint: 'Later' },
    { id: 'x-finance', label: 'Finance', icon: 'wallet', disabled: true, hint: 'Later' },
    { id: 'x-audit', label: 'Audit log', icon: 'shield', disabled: true, hint: 'Later' },
    { id: 'x-settings', label: 'Platform settings', icon: 'settings', disabled: true, hint: 'Later' },
  ] },
];
const NOTIFS_M5: Notif[] = [
  { id: 11, icon: 'clock', tone: 'text-warning', title: 'Vertex Data Labs application is due in 1 day (Urgent)', time: '5 min ago', unread: true },
  { id: 12, icon: 'flag', tone: 'text-error', title: 'MOD-3104 escalated to Legal review', time: '2 h ago', unread: true },
  ...ADMIN_NOTIFS.slice(0, 3),
];
const SECTION_LABEL: Record<string, string> = { verify: 'Vendor Verification', taxonomy: 'Industry & Taxonomy', moderation: 'Content Moderation' };
const VIEW_LABEL: Record<string, string> = { list: 'Applications', industries: 'Industries', categories: 'Categories', subcategories: 'Subcategories', domains: 'Certification domains', explorer: 'Hierarchy explorer', history: 'Change history', queue: 'Moderation queue', reports: 'Reported content' };
const keyOf = (r: AdminRoute) => JSON.stringify(r);
let seq = 0;

export const GeneratedComponent = ({ initialRoute }: { initialRoute?: AdminRoute }) => {
  const [route, setRoute] = useState<AdminRoute>(initialRoute ?? { name: 'dashboard' });
  const [jumpLabel, setJumpLabel] = useState<string>('');
  const [users, setUsersRaw] = useState(USERS_M5);
  const [orgs, setOrgsRaw] = useState(ORGS_M5);
  const [apps, setApps] = useState<Application[]>(APPS0);
  const [tax, setTax] = useState(TAX0);
  const [taxHistory, setTaxHistory] = useState<TaxChange[]>(TAX_HISTORY0);
  const [cases, setCases] = useState(CASES0);
  const [reports, setReports] = useState(REPORTS0);
  const [modHistory, setModHistory] = useState<ModEvent[]>(MOD_HISTORY0);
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
  const ops: OpsCtxT = {
    apps, setApps, tax, setTax, taxHistory, logTax: (c) => setTaxHistory((h) => [{ ...c, id: `tc${++seq}`, at: nowStamp(), admin: ADMIN.name }, ...h]),
    cases, setCases, reports, setReports, modHistory, logMod: (e) => setModHistory((h) => [{ ...e, id: `me${++seq}`, at: nowStamp(), moderator: ADMIN.name }, ...h]),
  };
  /* Two-way link with Milestone 4: approving or rejecting an organization from Organization Management closes its open application. */
  useEffect(() => {
    setApps((as) => {
      let changed = false;
      const next = as.map((a) => {
        if (a.status === 'Approved' || a.status === 'Rejected') return a;
        const v = orgById(orgs, a.orgId)?.verification.status;
        if (v !== 'Verified' && v !== 'Rejected') return a;
        changed = true;
        const status = v === 'Verified' ? 'Approved' as const : 'Rejected' as const;
        return { ...a, status, decided: '2026-12-18', reviewer: a.reviewer ?? ADMIN.name, history: [{ id: `sync${++seq}`, at: nowStamp(), actor: ADMIN.name, kind: 'decision' as const, text: `${status === 'Approved' ? 'Approved' : 'Rejected'} from Organization Management` }, ...a.history] };
      });
      return changed ? next : as;
    });
  }, [orgs]);
  const reset = () => { setUsersRaw(USERS_M5); setOrgsRaw(ORGS_M5); setApps(APPS0); setTax(TAX0); setTaxHistory(TAX_HISTORY0); setCases(CASES0); setReports(REPORTS0); setModHistory(MOD_HISTORY0); setActivity(ACTIVITY0); setUserNotes(USER_NOTES); setOrgNotes(ORG_NOTES); setDataMode('ready'); setDenied(false); go({ name: 'dashboard' }); };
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
    : r.name === 'org-new' ? { title: 'Create organization', crumbs: [{ label: 'Platform Administration' }, OM, { label: 'Create organization' }] }
    : extHead(r);
  function extHead(x: AdminRoute) {
    if (x.name !== 'ext') return { title: '', crumbs: [] };
    const S = SECTION_LABEL[x.section] ?? x.section;
    const home = { label: S, onClick: () => go({ name: 'ext', section: x.section, view: 'home' }) };
    const leaf = x.view === 'app' ? x.id ?? 'Application' : x.view === 'case' ? x.id ?? 'Case' : x.view && x.view !== 'home' ? VIEW_LABEL[x.view] : undefined;
    const mid = x.view === 'app' ? [{ label: 'Applications', onClick: () => go({ name: 'ext', section: 'verify', view: 'list' }) }] : x.view === 'case' ? [{ label: 'Moderation queue', onClick: () => go({ name: 'ext', section: 'moderation', view: 'queue' }) }] : [];
    return { title: leaf ? `${S} · ${leaf}` : S, crumbs: [{ label: 'Platform Operations' }, ...(leaf ? [home, ...mid, { label: leaf }] : [{ label: S }])] };
  }
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  return (
    <AdminCtx.Provider value={ctx}>
    <OpsCtx.Provider value={ops}>
      <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
        <div className="bg-ink text-white">
          <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
            <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="shield" size={13} /><span className="hidden sm:inline">VCS Platform Admin prototype</span><span className="sm:hidden">Prototype</span></span>
            <span className="hidden text-white/60 2xl:inline">Milestone 5 · demonstration data · actions are simulated</span>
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
        <AdminShell title={head.title} crumbs={head.crumbs} nav={NAV_M5} notifs={NOTIFS_M5}>
          <div key={keyOf(r) + dataMode}>
            {r.name === 'dashboard' && <DashboardPage />}
            {r.name === 'users' && <UsersPage filter={r.filter} select={r.select} bulk={r.bulk} />}
            {r.name === 'user' && <UserDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'user-new' && <CreateUserPage />}
            {r.name === 'user-import' && <ImportUsersPage step={r.step} />}
            {r.name === 'orgs' && <OrgsPage filter={r.filter} />}
            {r.name === 'org' && <OrgDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'org-new' && <CreateOrgPage step={r.step} />}
            {r.name === 'ext' && r.section === 'verify' && (r.view === 'list' ? <VerifyListPage /> : r.view === 'app' ? <AppDetailPage /> : <VerifyDashboard />)}
            {r.name === 'ext' && r.section === 'taxonomy' && ({ industries: <IndustriesPage />, categories: <CategoriesPage />, subcategories: <SubcategoriesPage />, domains: <DomainsPage />, explorer: <ExplorerPage />, history: <TaxHistoryPage /> }[r.view ?? ''] ?? <TaxonomyHome />)}
            {r.name === 'ext' && r.section === 'moderation' && ({ queue: <QueuePage />, case: <CasePage />, reports: <ReportsPage />, history: <ModHistoryPage /> }[r.view ?? ''] ?? <ModerationHome />)}
          </div>
        </AdminShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </OpsCtx.Provider>
    </AdminCtx.Provider>
  );
};
