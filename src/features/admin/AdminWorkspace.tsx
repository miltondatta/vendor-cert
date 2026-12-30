/* VCS · Platform Admin workspace — Finance and Settings.
   Adds Finance (dashboard, transactions, refunds, commission, payouts, reports) and Platform Configuration (settings, audit logs)
   to the shell and operations modules, which are reused unchanged.
   No payment, refund, commission or payout provider is contacted from here — financial operations here reconcile
   records already recorded elsewhere; they do not take money or call a payment processor directly. */
import { useEffect, useRef, useState } from 'react';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, useToasts } from '@/components/ui';
import { ACTIVITY0, ADMIN, type Activity } from '@/data/domain/admin';
import { ADMIN_NOTIFS, AdminCtx, AdminShell, NAV, type AdminCtxT, type AdminRoute, type DataMode } from '@/features/admin/core/kit';
import type { NavGroup, Notif } from '@/layouts/AppShell';
import { CASES0, MOD_HISTORY0, ORGS_M5, REPORTS0, TAX0, TAX_HISTORY0, USERS_M5, type ModEvent, type TaxChange } from '@/data/domain/adminOperations';
import { OpsCtx, type OpsCtxT } from '@/features/admin/operations/kit';
import { ApplicationPage, ApplicationsPage } from '@/features/organization-applications/review';
import { REVIEW, type QueueSummary } from '@/features/organization-applications/api';
import { useApi } from '@/services/auth/useApi';
import { CategoriesPage, DomainsPage, ExplorerPage, IndustriesPage, SubcategoriesPage, TaxHistoryPage, TaxonomyHome } from '@/features/admin/operations/taxonomy';
import { CasePage, ModHistoryPage, ModerationHome, QueuePage, ReportsPage } from '@/features/admin/operations/moderation';
import { DashboardPage } from '@/features/admin/core/dashboard';
import { AuditLogPage } from '@/features/admin/core/audit';
import { UserDetailPage } from '@/features/admin/core/userDetail';
import { UsersPage } from '@/features/admin/core/users';
import { CreateUserPage } from '@/features/admin/core/createUser';
import { RolesModule } from '@/features/admin/core/roles';
import { CreateOrgPage, OrgDetailPage, OrgsPage } from '@/features/admin/core/orgs';
import { AUDIT0, PAYOUTS0, PLANS0, REFUNDS0, RULES0, type AuditEvent, type CommissionRule, type Cur, type Payout, type Plan, type Refund } from '@/data/domain/platformFinance';
import { FinCtx, type FinCtxT, type Settings } from '@/features/admin/finance/kit';
import { FinanceHome, RefundsPage, TransactionPage, TransactionsPage } from '@/features/admin/finance/finance';
import { CommissionHome, RulePage, RulesPage, SimulationPage } from '@/features/admin/finance/commission';
import { AccountPage, AccountsPage, PayoutListPage, PayoutPage, PayoutsHome } from '@/features/admin/finance/payouts';
import { CommissionReport, PayoutReport, ReportsHome, RevenueReport, AcademyEarningsReport } from '@/features/admin/finance/reports';
import { BlueprintModule } from '@/features/admin/blueprints/BlueprintModule';
import { TemplatesModule } from '@/features/admin/certification-templates/TemplatesModule';
import { GeneralSettings, NotificationSettings, PaymentSettings, PricingSettings, SecuritySettings } from '@/features/admin/finance/settings';

/** Payout statuses still awaiting a Platform Admin decision — what the "Academy Payouts" sidebar badge counts. */
const PAYOUT_PENDING: ReadonlySet<Payout['status']> = new Set(['Requested', 'Under review', 'On hold']);
const buildNavM6 = (pendingApps: number, pendingPayouts: number): NavGroup[] => [
  NAV[0],
  { id: 'ops', label: 'Platform Operations', items: [
    { id: 'verify', label: 'Applications', icon: 'clipboard', ...(pendingApps ? { badge: pendingApps } : {}) },
    { id: 'taxonomy', label: 'Industry & Taxonomy', icon: 'tags' },
    { id: 'moderation', label: 'Content Moderation', icon: 'flag' },
  ] },
  { id: 'blueprints', label: 'Certification Management', items: [
    { id: 'bp-authorities', label: 'Certification Authorities', icon: 'landmark' },
    { id: 'bp-catalog', label: 'Certifications', icon: 'award' },
    { id: 'bp-templates', label: 'Examination Templates', icon: 'layers' },
    { id: 'bp-discovery', label: 'Research Workspace', icon: 'sparkle' },
    { id: 'tpl-library', label: 'Official Templates', icon: 'file' },
    { id: 'tpl-verify', label: 'Template Verification', icon: 'badge-check' },
    { id: 'tpl-reviews', label: 'Template Reviews', icon: 'clock' },
    { id: 'tpl-reports', label: 'Change Reports', icon: 'flag' },
    { id: 'tpl-sources', label: 'Source Monitoring', icon: 'globe' },
  ] },
  { id: 'finance', label: 'Finance', items: [
    { id: 'fin-home', label: 'Finance Dashboard', icon: 'chart' },
    { id: 'fin-tx', label: 'Transactions', icon: 'receipt' },
    { id: 'fin-commission', label: 'Commission Management', icon: 'percent' },
    { id: 'fin-payouts', label: 'Academy Payouts', icon: 'banknote', ...(pendingPayouts ? { badge: pendingPayouts } : {}) },
    { id: 'fin-reports', label: 'Financial Reports', icon: 'file' },
  ] },
  { id: 'config', label: 'Platform Configuration', items: [
    { id: 'set-general', label: 'General Settings', icon: 'settings' },
    { id: 'set-payment', label: 'Payment Settings', icon: 'credit-card' },
    { id: 'set-pricing', label: 'Subscription & Pricing', icon: 'tags' },
    { id: 'set-notify', label: 'Notification Settings', icon: 'bell' },
    { id: 'set-security', label: 'Security Settings', icon: 'shield' },
    { id: 'set-audit', label: 'Audit Logs', icon: 'clipboard' },
  ] },
];
const NOTIFS_M6: Notif[] = [
  { id: 21, icon: 'banknote', tone: 'text-warning', title: 'EduPath requested a payout above its settled balance (PO-2612-21)', time: '20 min ago', unread: true },
  { id: 22, icon: 'alert', tone: 'text-error', title: 'Chargeback opened on an Atlas Engineering order', time: '3 h ago', unread: true },
  { id: 23, icon: 'percent', tone: 'text-info', title: 'CR-008 overlaps CR-007 for Engineering mock exams', time: 'Yesterday', unread: true },
  ...ADMIN_NOTIFS.slice(0, 2),
];
const SECTION_LABEL: Record<string, string> = { roles: 'Role & Permission Management', 'bp-authorities': 'Certification Authorities', 'bp-catalog': 'Certifications', 'bp-templates': 'Examination Templates', 'bp-discovery': 'Research Workspace', 'tpl-library': 'Official Templates', 'tpl-verify': 'Template Verification', 'tpl-reviews': 'Template Reviews', 'tpl-reports': 'Change Reports', 'tpl-sources': 'Source Monitoring', verify: 'Organization Applications', taxonomy: 'Industry & Taxonomy', moderation: 'Content Moderation', 'fin-home': 'Finance Dashboard', 'fin-tx': 'Transactions', 'fin-commission': 'Commission Management', 'fin-payouts': 'Academy Payouts', 'fin-reports': 'Financial Reports', 'set-general': 'General Settings', 'set-payment': 'Payment Settings', 'set-pricing': 'Subscription & Pricing', 'set-notify': 'Notification Settings', 'set-security': 'Security Settings', 'set-audit': 'Audit Logs' };
const VIEW_LABEL: Record<string, string> = { matrix: 'Permission matrix', assign: 'Assign roles', role: 'Role', new: 'New research', list: 'List', industries: 'Industries', categories: 'Categories', subcategories: 'Subcategories', domains: 'Certification domains', explorer: 'Hierarchy explorer', history: 'Change history', queue: 'Moderation queue', reports: 'Reported content', refunds: 'Refunds', rules: 'Commission rules', simulate: 'Simulation', accounts: 'Academy accounts', revenue: 'Revenue report', academies: 'Academy earnings report', commission: 'Commission report', payouts: 'Payout report' };
const GROUP_OF = (s: string) => (s === 'roles' ? 'Platform Administration' : s.startsWith('bp-') || s.startsWith('tpl-') ? 'Certification Management' : s.startsWith('fin-') ? 'Finance' : s.startsWith('set-') ? 'Platform Configuration' : 'Platform Operations');
/** One user's tabs share a page, so switching tabs does not load the account again; and picking a person keeps the search. */
const keyOf = (r: AdminRoute) => JSON.stringify(r.name === 'user' ? { ...r, tab: undefined } : r.name === 'ext' && r.section === 'roles' && r.view === 'assign' ? { ...r, id: undefined, filter: undefined } : r);
let seq = 0;

export const AdminHost = ({ initialRoute, embed }: { initialRoute?: AdminRoute; embed?: Embed<AdminRoute> & { /** Sections the account's platform roles include. */ canSee?: (section: string) => boolean } }) => {
  const [route0, setRoute0] = useState<AdminRoute>(initialRoute ?? { name: 'ext', section: 'fin-home' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [users, setUsersRaw] = useKeep('users', USERS_M5);
  const [orgs, setOrgsRaw] = useKeep('orgs', ORGS_M5);
  const [tax, setTax] = useKeep('tax', TAX0);
  const [taxHistory, setTaxHistory] = useKeep<TaxChange[]>('taxHistory', TAX_HISTORY0);
  const [cases, setCases] = useKeep('cases', CASES0);
  const [reports, setReports] = useKeep('reports', REPORTS0);
  const [modHistory, setModHistory] = useKeep<ModEvent[]>('modHistory', MOD_HISTORY0);
  const [activity, setActivity] = useKeep<Activity[]>('activity', ACTIVITY0);
  const [rules, setRules] = useKeep<CommissionRule[]>('rules', RULES0);
  const [refunds, setRefunds] = useKeep<Refund[]>('refunds', REFUNDS0);
  const [payouts, setPayouts] = useKeep<Payout[]>('payouts', PAYOUTS0);
  const [plans, setPlans] = useKeep<Plan[]>('plans', PLANS0);
  const [audit, setAudit] = useKeep<AuditEvent[]>('audit', AUDIT0);
  const [settings, setSettings] = useKeep<Settings>('settings', {});
  const [cur, setCur] = useKeep<Cur>('cur', 'USD');
  const [dataMode] = useState<DataMode>('ready');
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const nowStamp = () => { const d = new Date(); return `2026-12-18T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const go = (r: AdminRoute) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const ctx: AdminCtxT = {
    route, go, toast: push, users, setUsers: (f) => setUsersRaw(f), orgs, setOrgs: (f) => setOrgsRaw(f), activity,
    log: (a) => setActivity((xs) => [{ ...a, id: `x${++seq}`, at: nowStamp(), actor: ADMIN.name }, ...xs]),
    nowStamp, dataMode, denied: false,
  };
  const ops: OpsCtxT = {
    tax, setTax, taxHistory, logTax: (c) => setTaxHistory((h) => [{ ...c, id: `tc${++seq}`, at: nowStamp(), admin: ADMIN.name }, ...h]),
    cases, setCases, reports, setReports, modHistory, logMod: (e) => setModHistory((h) => [{ ...e, id: `me${++seq}`, at: nowStamp(), moderator: ADMIN.name }, ...h]),
  };
  const fin: FinCtxT = {
    rules, setRules, refunds, setRefunds, payouts, setPayouts, plans, setPlans, settings, setSettings, cur, setCur, audit,
    logAudit: (e) => setAudit((xs) => [{ ...e, id: `AUD-${90413 + ++seq}`, at: nowStamp(), admin: ADMIN.name, ip: '203.0.113.••' }, ...xs]),
  };
  const r = route;
  /* 'user'/'org' titles are generic rather than looked up by name: `r.id` is a
     real database id now, never one of the demo `users`/`orgs` records below
     (those stay only for the modules that still use sample data). Each detail page sets its own real
     page heading once it has fetched the record. */
  const UM = { label: 'User Management', onClick: () => go({ name: 'users' }) }, OM = { label: 'Organization Management', onClick: () => go({ name: 'orgs' }) };
  const head: { title: string; crumbs: { label: string; onClick?: () => void }[] } =
    r.name === 'dashboard' ? { title: 'Dashboard', crumbs: [{ label: 'Platform Administration' }, { label: 'Dashboard' }] }
    : r.name === 'users' ? { title: 'User Management', crumbs: [{ label: 'Platform Administration' }, { label: 'User Management' }] }
    : r.name === 'user-new' ? { title: 'Create platform user', crumbs: [{ label: 'Platform Administration' }, UM, { label: 'Create platform user' }] }
    : r.name === 'user' ? { title: 'User', crumbs: [{ label: 'Platform Administration' }, UM, { label: 'User' }] }
    : r.name === 'orgs' ? { title: 'Organization Management', crumbs: [{ label: 'Platform Administration' }, { label: 'Organization Management' }] }
    : r.name === 'org' ? { title: 'Organization', crumbs: [{ label: 'Platform Administration' }, OM, { label: 'Organization' }] }
    : r.name === 'org-new' ? { title: 'Create organization', crumbs: [{ label: 'Platform Administration' }, OM, { label: 'Create organization' }] }
    : extHead(r);
  function extHead(x: AdminRoute) {
    if (x.name !== 'ext') return { title: '', crumbs: [] };
    const Sx = SECTION_LABEL[x.section] ?? x.section;
    const home = { label: Sx, onClick: () => go({ name: 'ext', section: x.section, view: 'home' }) };
    const detail: Record<string, [string, string, string]> = { authority: ['Certification Authorities', 'bp-authorities', 'home'], cert: ['Certifications', 'bp-catalog', 'home'], request: ['Examination Templates', 'bp-templates', 'home'], template: ['Official Templates', 'tpl-library', 'home'], application: ['Organization Applications', 'verify', 'home'], case: ['Moderation queue', 'moderation', 'queue'], tx: ['Transactions', 'fin-tx', 'list'], rule: ['Commission rules', 'fin-commission', 'rules'], payout: ['Payout requests', 'fin-payouts', 'list'], account: ['Academy accounts', 'fin-payouts', 'accounts'] };
    const d = x.view ? detail[x.view] : undefined;
    const leaf = x.view === 'application' ? 'Application' : d ? x.id ?? x.view! : x.section === 'roles' && x.view === 'history' ? 'Assignment history' : x.view && x.view !== 'home' ? VIEW_LABEL[x.view] : undefined;
    const mid = d && d[1] === x.section && d[0] !== Sx ? [{ label: d[0], onClick: () => go({ name: 'ext', section: d[1], view: d[2] }) }] : [];
    return { title: leaf ? `${Sx} · ${leaf}` : Sx, crumbs: [{ label: GROUP_OF(x.section) }, ...(leaf ? [home, ...mid, { label: leaf }] : [{ label: Sx }])] };
  }
  const v = r.name === 'ext' ? r.view ?? '' : '';
  // What waits for a reviewer. Read again whenever another page opens.
  const queue = useApi<QueueSummary>(!embed?.canSee || embed.canSee('verify') ? `${REVIEW}/summary` : null);
  const waiting = (['pending_review', 'resubmitted', 'under_review'] as const).reduce((n, s) => n + (queue.data?.byStatus[s] ?? 0), 0);
  useEffect(() => { void queue.reload(); }, [keyOf(r)]); // eslint-disable-line react-hooks/exhaustive-deps
  const navM6 = buildNavM6(waiting, payouts.filter((p) => PAYOUT_PENDING.has(p.status)).length);
  return (
    <AdminCtx.Provider value={ctx}>
    <OpsCtx.Provider value={ops}>
    <FinCtx.Provider value={fin}>
      <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
        <AdminShell title={head.title} crumbs={head.crumbs} nav={embed?.canSee ? navM6.map((g) => ({ ...g, items: g.items.filter((i) => embed.canSee!(i.id)) })).filter((g) => g.items.length) : navM6} notifs={NOTIFS_M6}>
          <div key={keyOf(r) + dataMode}>
            {r.name === 'dashboard' && <DashboardPage />}
            {r.name === 'users' && <UsersPage filter={r.filter} select={r.select} bulk={r.bulk} />}
            {r.name === 'user-new' && <CreateUserPage />}
            {r.name === 'ext' && r.section === 'roles' && <RolesModule view={r.view} id={r.id} filter={r.filter} />}
            {r.name === 'user' && <UserDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'orgs' && <OrgsPage filter={r.filter} />}
            {r.name === 'org' && <OrgDetailPage id={r.id} type={r.type ?? 'Academy'} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'org-new' && <CreateOrgPage step={r.step} />}
            {r.name === 'ext' && r.section.startsWith('bp-') && <BlueprintModule section={r.section} view={v} />}
            {r.name === 'ext' && r.section.startsWith('tpl-') && <TemplatesModule section={r.section} view={v} />}
            {r.name === 'ext' && r.section === 'verify' && (r.view === 'application' && r.id ? <ApplicationPage id={r.id} /> : <ApplicationsPage filter={r.filter} />)}
            {r.name === 'ext' && r.section === 'taxonomy' && ({ industries: <IndustriesPage />, categories: <CategoriesPage />, subcategories: <SubcategoriesPage />, domains: <DomainsPage />, explorer: <ExplorerPage />, history: <TaxHistoryPage /> }[v] ?? <TaxonomyHome />)}
            {r.name === 'ext' && r.section === 'moderation' && ({ queue: <QueuePage />, case: <CasePage />, reports: <ReportsPage />, history: <ModHistoryPage /> }[v] ?? <ModerationHome />)}
            {r.name === 'ext' && r.section === 'fin-home' && <FinanceHome />}
            {r.name === 'ext' && r.section === 'fin-tx' && (v === 'tx' ? <TransactionPage /> : v === 'refunds' ? <RefundsPage /> : <TransactionsPage />)}
            {r.name === 'ext' && r.section === 'fin-commission' && ({ rules: <RulesPage />, rule: <RulePage />, simulate: <SimulationPage /> }[v] ?? <CommissionHome />)}
            {r.name === 'ext' && r.section === 'fin-payouts' && ({ list: <PayoutListPage />, payout: <PayoutPage />, accounts: <AccountsPage />, account: <AccountPage /> }[v] ?? <PayoutsHome />)}
            {r.name === 'ext' && r.section === 'fin-reports' && ({ revenue: <RevenueReport />, academies: <AcademyEarningsReport />, commission: <CommissionReport />, payouts: <PayoutReport /> }[v] ?? <ReportsHome />)}
            {r.name === 'ext' && r.section === 'set-general' && <GeneralSettings />}
            {r.name === 'ext' && r.section === 'set-payment' && <PaymentSettings />}
            {r.name === 'ext' && r.section === 'set-pricing' && <PricingSettings />}
            {r.name === 'ext' && r.section === 'set-notify' && <NotificationSettings />}
            {r.name === 'ext' && r.section === 'set-security' && <SecuritySettings />}
            {r.name === 'ext' && r.section === 'set-audit' && <AuditLogPage />}
          </div>
        </AdminShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </FinCtx.Provider>
    </OpsCtx.Provider>
    </AdminCtx.Provider>
  );
};
