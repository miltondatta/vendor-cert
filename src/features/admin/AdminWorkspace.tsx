/* VCS · Milestone 6 · Platform Admin – Finance and Settings — interactive prototype.
   Adds Finance (dashboard, transactions, refunds, commission, payouts, reports) and Platform Configuration (settings, audit logs)
   to the approved Milestone 4 shell and Milestone 5 operations modules, which are reused unchanged.
   Demonstration data only: no payment, refund, commission or payout is processed and no provider is contacted. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import { ACTIVITY0, ADMIN, ORG_NOTES, USER_NOTES, type Activity, type Note } from '@/data/domain/admin';
import { ADMIN_NOTIFS, AdminCtx, AdminShell, NAV, orgById, userById, type AdminCtxT, type AdminRoute, type DataMode } from '@/features/admin/core/kit';
import type { NavGroup, Notif } from '@/layouts/AppShell';
import { APPS0, CASES0, MOD_HISTORY0, ORGS_M5, REPORTS0, TAX0, TAX_HISTORY0, USERS_M5, type Application, type ModEvent, type TaxChange } from '@/data/domain/adminOperations';
import { OpsCtx, type OpsCtxT } from '@/features/admin/operations/kit';
import { AppDetailPage, VerifyDashboard, VerifyListPage } from '@/features/admin/operations/verify';
import { CategoriesPage, DomainsPage, ExplorerPage, IndustriesPage, SubcategoriesPage, TaxHistoryPage, TaxonomyHome } from '@/features/admin/operations/taxonomy';
import { CasePage, ModHistoryPage, ModerationHome, QueuePage, ReportsPage } from '@/features/admin/operations/moderation';
import { DashboardPage } from '@/features/admin/core/dashboard';
import { CreateUserPage, ImportUsersPage, UserDetailPage, UsersPage } from '@/features/admin/core/users';
import { CreateOrgPage, OrgDetailPage, OrgsPage } from '@/features/admin/core/orgs';
import { AUDIT0, PAYOUTS0, PLANS0, REFUNDS0, RULES0, TXNS, type AuditEvent, type CommissionRule, type Cur, type Payout, type Plan, type Refund } from '@/data/domain/platformFinance';
import { FinCtx, type FinCtxT, type Settings } from '@/features/admin/finance/kit';
import { FinanceHome, RefundsPage, TransactionPage, TransactionsPage } from '@/features/admin/finance/finance';
import { CommissionHome, RulePage, RulesPage, SimulationPage } from '@/features/admin/finance/commission';
import { AccountPage, AccountsPage, PayoutListPage, PayoutPage, PayoutsHome } from '@/features/admin/finance/payouts';
import { CommissionReport, PayoutReport, ReportsHome, RevenueReport, AcademyEarningsReport } from '@/features/admin/finance/reports';
import { BlueprintModule, BlueprintProvider } from '@/features/admin/blueprints/BlueprintModule';
import { AuditLogs, GeneralSettings, NotificationSettings, PaymentSettings, PricingSettings, SecuritySettings } from '@/features/admin/finance/settings';

const U = 'USR-10004', O = 'ORG-2004';
const X = (section: string, view?: string, extra: Partial<Extract<AdminRoute, { name: 'ext' }>> = {}): AdminRoute => ({ name: 'ext', section, view, ...extra });
const txOf = (s: string) => TXNS.find((t) => t.status === s)?.id ?? TXNS[0]?.id ?? '';
const TX_OK = TXNS.find((t) => t.status === 'Successful' && t.discount > 0 && t.tax > 0)?.id ?? txOf('Successful');
const RF_OPEN = REFUNDS0.find((r) => r.status === 'Requested' || r.status === 'Under review');
const F = 'M6 · Finance', C = 'M6 · Commission', P = 'M6 · Academy payouts', R = 'M6 · Financial reports', S = 'M6 · Platform configuration';
const JUMP_M6: { g: string; label: string; r: AdminRoute }[] = [
  { g: F, label: 'F1 · Finance dashboard', r: X('fin-home') },
  { g: F, label: 'F2 · Transaction list', r: X('fin-tx', 'list') },
  { g: F, label: 'F2b · Failed payments filter', r: X('fin-tx', 'list', { filter: { status: 'Failed' } }) },
  { g: F, label: 'F3 · Transaction details', r: X('fin-tx', 'tx', { id: TX_OK }) },
  { g: F, label: 'F3b · Pending payment', r: X('fin-tx', 'tx', { id: txOf('Pending') }) },
  { g: F, label: 'F3c · Failed payment', r: X('fin-tx', 'tx', { id: txOf('Failed') }) },
  { g: F, label: 'F3d · Refunded transaction', r: X('fin-tx', 'tx', { id: txOf('Refunded') }) },
  { g: F, label: 'F3e · Chargeback (disputed)', r: X('fin-tx', 'tx', { id: txOf('Chargeback') }) },
  { g: F, label: 'F3f · Refund review dialog', r: X('fin-tx', 'tx', { id: RF_OPEN?.txnId ?? TX_OK, dialog: 'refund' }) },
  { g: F, label: 'F4 · Refund management', r: X('fin-tx', 'refunds') },
  { g: C, label: 'C5 · Commission dashboard', r: X('fin-commission') },
  { g: C, label: 'C6 · Commission rules', r: X('fin-commission', 'rules') },
  { g: C, label: 'C7 · Create commission rule', r: X('fin-commission', 'rules', { dialog: 'new' }) },
  { g: C, label: 'C7b · Edit rule (overlap warning)', r: X('fin-commission', 'rules', { dialog: 'edit', id: 'CR-008' }) },
  { g: C, label: 'C8 · Rule details (tiered)', r: X('fin-commission', 'rule', { id: 'CR-004' }) },
  { g: C, label: 'C8b · Rule with overlapping rule', r: X('fin-commission', 'rule', { id: 'CR-008' }) },
  { g: C, label: 'C8c · Scheduled rule', r: X('fin-commission', 'rule', { id: 'CR-006' }) },
  { g: C, label: 'C9 · Commission simulation', r: X('fin-commission', 'simulate') },
  { g: P, label: 'P10 · Payout dashboard', r: X('fin-payouts') },
  { g: P, label: 'P11 · Academy payout list', r: X('fin-payouts', 'list') },
  { g: P, label: 'P12 · Payout details (pending)', r: X('fin-payouts', 'payout', { id: 'PO-2612-09' }) },
  { g: P, label: 'P12b · Approved payout', r: X('fin-payouts', 'payout', { id: 'PO-2612-03' }) },
  { g: P, label: 'P12c · Processing payout', r: X('fin-payouts', 'payout', { id: 'PO-2612-02' }) },
  { g: P, label: 'P12d · Completed payout', r: X('fin-payouts', 'payout', { id: 'PO-2612-01' }) },
  { g: P, label: 'P12e · Failed payout', r: X('fin-payouts', 'payout', { id: 'PO-2610-02' }) },
  { g: P, label: 'P12f · Payout on hold', r: X('fin-payouts', 'payout', { id: 'PO-2612-07' }) },
  { g: P, label: 'P12g · Reject with reason', r: X('fin-payouts', 'payout', { id: 'PO-2612-09', dialog: 'reject' }) },
  { g: P, label: 'P13 · Payout review dialog', r: X('fin-payouts', 'payout', { id: 'PO-2612-09', dialog: 'approve' }) },
  { g: P, label: 'P13b · Insufficient balance warning', r: X('fin-payouts', 'payout', { id: 'PO-2612-21', dialog: 'approve' }) },
  { g: P, label: 'P14 · Academy financial account', r: X('fin-payouts', 'account', { id: 'ORG-2001' }) },
  { g: P, label: 'P14b · Academy accounts overview', r: X('fin-payouts', 'accounts') },
  { g: R, label: 'R15 · Report center', r: X('fin-reports') },
  { g: R, label: 'R16 · Revenue report', r: X('fin-reports', 'revenue') },
  { g: R, label: 'R17 · Academy earnings report', r: X('fin-reports', 'academies') },
  { g: R, label: 'R18 · Commission report', r: X('fin-reports', 'commission') },
  { g: R, label: 'R19 · Payout report', r: X('fin-reports', 'payouts') },
  { g: R, label: 'R20 · Report export preview', r: X('fin-reports', 'revenue', { dialog: 'preview' }) },
  { g: S, label: 'S21 · General settings', r: X('set-general') },
  { g: S, label: 'S22 · Payment settings', r: X('set-payment') },
  { g: S, label: 'S23 · Subscription & pricing', r: X('set-pricing') },
  { g: S, label: 'S24 · Notification settings', r: X('set-notify') },
  { g: S, label: 'S25 · Security settings', r: X('set-security') },
  { g: S, label: 'S26 · Audit logs', r: X('set-audit') },
  { g: S, label: 'S22b · Unconfigured payment provider', r: X('set-payment', undefined, { dialog: 'unconfigured' }) },
  { g: S, label: 'S27 · Settings change review', r: X('set-payment', undefined, { dialog: 'review' }) },
  { g: S, label: 'S26b · Audit event details', r: X('set-audit', undefined, { id: 'AUD-90377' }) },
];
const JUMP_PREV: { g: string; label: string; r: AdminRoute }[] = [
  { g: 'M5 · Platform Operations', label: 'V1 · Verification dashboard', r: X('verify', 'home') },
  { g: 'M5 · Platform Operations', label: 'V2 · Academy application list', r: X('verify', 'list') },
  { g: 'M5 · Platform Operations', label: 'V3 · Application details', r: X('verify', 'app', { id: 'VAP-2026-0998' }) },
  { g: 'M5 · Platform Operations', label: 'T9 · Taxonomy dashboard', r: X('taxonomy', 'home') },
  { g: 'M5 · Platform Operations', label: 'T16 · Hierarchy explorer', r: X('taxonomy', 'explorer') },
  { g: 'M5 · Platform Operations', label: 'C19 · Moderation dashboard', r: X('moderation', 'home') },
  { g: 'M5 · Platform Operations', label: 'C21 · Case details', r: X('moderation', 'case', { id: 'MOD-3101' }) },
  { g: 'M4 · Platform Administration', label: '2 · Platform Admin dashboard', r: { name: 'dashboard' } },
  { g: 'M4 · Platform Administration', label: '3 · User list', r: { name: 'users' } },
  { g: 'M4 · Platform Administration', label: '4 · User details', r: { name: 'user', id: U, tab: 'overview' } },
  { g: 'M4 · Platform Administration', label: '9 · Create user', r: { name: 'user-new' } },
  { g: 'M4 · Platform Administration', label: '13 · Organization list', r: { name: 'orgs' } },
  { g: 'M4 · Platform Administration', label: '14 · Org details', r: { name: 'org', id: O, tab: 'overview' } },
  { g: 'M4 · Platform Administration', label: '19 · Create organization wizard', r: { name: 'org-new' } },
];
const B = 'Certification Management';
const JUMP_BP: { g: string; label: string; r: AdminRoute }[] = [
  { g: B, label: 'B0 · Certification authorities', r: X('bp-authorities') },
  { g: B, label: 'B1 · Certifications', r: X('bp-catalog') },
  { g: B, label: 'B2 · Certification details (PMP)', r: X('bp-catalog', 'cert', { id: 'CERT-PMP' }) },
  { g: B, label: 'B2b · Examination templates', r: X('bp-templates') },
  { g: B, label: 'B2c · Template with history (illustrative sample)', r: X('bp-templates', 'template', { id: 'BP-SAMPLE-SVC' }) },
  { g: B, label: 'B3 · PMP 2026 template version (under review)', r: X('bp-templates', 'version', { id: 'BPV-PMP-2026' }) },
  { g: B, label: 'B3b · PMP 2026 domains', r: X('bp-templates', 'version', { id: 'BPV-PMP-2026', tab: 'domains' }) },
  { g: B, label: 'B3c · PMP 2026 evidence review', r: X('bp-templates', 'version', { id: 'BPV-PMP-2026', tab: 'evidence' }) },
  { g: B, label: 'B3d · PMP 2021 → 2026 comparison', r: X('bp-templates', 'version', { id: 'BPV-PMP-2026', tab: 'compare' }) },
  { g: B, label: 'B4 · CCNA v2.0 (research result)', r: X('bp-templates', 'version', { id: 'BPV-CCNA-20' }) },
  { g: B, label: 'B5 · Research workspace', r: X('bp-discovery') },
  { g: B, label: 'B6 · New research request', r: X('bp-discovery', 'new') },
  { g: B, label: 'B7 · Research job (PMP, approved)', r: X('bp-discovery', 'job', { id: 'JOB-0001' }) },
  { g: B, label: 'B7b · Research job (CCNA, awaiting approval)', r: X('bp-discovery', 'job', { id: 'JOB-0002' }) },
  { g: B, label: 'B7d · Research with gaps and a conflict (illustrative)', r: X('bp-discovery', 'job', { id: 'JOB-0007' }) },
  { g: B, label: 'B7c · Queued research job (AWS)', r: X('bp-discovery', 'job', { id: 'JOB-0003' }) },
];
const JUMP = [...JUMP_BP, ...JUMP_M6, ...JUMP_PREV];
const GROUPS = [B, F, C, P, R, S, 'M5 · Platform Operations', 'M4 · Platform Administration'];
const NAV_M6: NavGroup[] = [
  NAV[0],
  { id: 'ops', label: 'Platform Operations', items: [
    { id: 'verify', label: 'Academy Verification', icon: 'clipboard', badge: 4 },
    { id: 'taxonomy', label: 'Industry & Taxonomy', icon: 'tags' },
    { id: 'moderation', label: 'Content Moderation', icon: 'flag' },
  ] },
  { id: 'blueprints', label: 'Certification Management', items: [
    { id: 'bp-authorities', label: 'Certification Authorities', icon: 'landmark' },
    { id: 'bp-catalog', label: 'Certifications', icon: 'award' },
    { id: 'bp-templates', label: 'Examination Templates', icon: 'layers' },
    { id: 'bp-discovery', label: 'Research Workspace', icon: 'sparkle' },
  ] },
  { id: 'finance', label: 'Finance', items: [
    { id: 'fin-home', label: 'Finance Dashboard', icon: 'chart' },
    { id: 'fin-tx', label: 'Transactions', icon: 'receipt' },
    { id: 'fin-commission', label: 'Commission Management', icon: 'percent' },
    { id: 'fin-payouts', label: 'Academy Payouts', icon: 'banknote', badge: 2 },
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
const SECTION_LABEL: Record<string, string> = { 'bp-authorities': 'Certification Authorities', 'bp-catalog': 'Certifications', 'bp-templates': 'Examination Templates', 'bp-discovery': 'Research Workspace', verify: 'Academy Verification', taxonomy: 'Industry & Taxonomy', moderation: 'Content Moderation', 'fin-home': 'Finance Dashboard', 'fin-tx': 'Transactions', 'fin-commission': 'Commission Management', 'fin-payouts': 'Academy Payouts', 'fin-reports': 'Financial Reports', 'set-general': 'General Settings', 'set-payment': 'Payment Settings', 'set-pricing': 'Subscription & Pricing', 'set-notify': 'Notification Settings', 'set-security': 'Security Settings', 'set-audit': 'Audit Logs' };
const VIEW_LABEL: Record<string, string> = { new: 'New research', list: 'List', industries: 'Industries', categories: 'Categories', subcategories: 'Subcategories', domains: 'Certification domains', explorer: 'Hierarchy explorer', history: 'Change history', queue: 'Moderation queue', reports: 'Reported content', refunds: 'Refunds', rules: 'Commission rules', simulate: 'Simulation', accounts: 'Academy accounts', revenue: 'Revenue report', academies: 'Academy earnings report', commission: 'Commission report', payouts: 'Payout report' };
const GROUP_OF = (s: string) => (s.startsWith('bp-') ? 'Certification Management' : s.startsWith('fin-') ? 'Finance' : s.startsWith('set-') ? 'Platform Configuration' : 'Platform Operations');
const keyOf = (r: AdminRoute) => JSON.stringify(r);
let seq = 0;

export const AdminHost = ({ initialRoute, embed }: { initialRoute?: AdminRoute; embed?: Embed<AdminRoute> & { /** Sections the account's platform roles include. */ canSee?: (section: string) => boolean } }) => {
  const [route0, setRoute0] = useState<AdminRoute>(initialRoute ?? { name: 'ext', section: 'fin-home' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [jumpLabel, setJumpLabel] = useState<string>('');
  const [users, setUsersRaw] = useKeep('users', USERS_M5);
  const [orgs, setOrgsRaw] = useKeep('orgs', ORGS_M5);
  const [apps, setApps] = useKeep<Application[]>('apps', APPS0);
  const [tax, setTax] = useKeep('tax', TAX0);
  const [taxHistory, setTaxHistory] = useKeep<TaxChange[]>('taxHistory', TAX_HISTORY0);
  const [cases, setCases] = useKeep('cases', CASES0);
  const [reports, setReports] = useKeep('reports', REPORTS0);
  const [modHistory, setModHistory] = useKeep<ModEvent[]>('modHistory', MOD_HISTORY0);
  const [activity, setActivity] = useKeep<Activity[]>('activity', ACTIVITY0);
  const [userNotes, setUserNotes] = useKeep<Record<string, Note[]>>('userNotes', USER_NOTES);
  const [orgNotes, setOrgNotes] = useKeep<Record<string, Note[]>>('orgNotes', ORG_NOTES);
  const [rules, setRules] = useKeep<CommissionRule[]>('rules', RULES0);
  const [refunds, setRefunds] = useKeep<Refund[]>('refunds', REFUNDS0);
  const [payouts, setPayouts] = useKeep<Payout[]>('payouts', PAYOUTS0);
  const [plans, setPlans] = useKeep<Plan[]>('plans', PLANS0);
  const [audit, setAudit] = useKeep<AuditEvent[]>('audit', AUDIT0);
  const [settings, setSettings] = useKeep<Settings>('settings', {});
  const [cur, setCur] = useKeep<Cur>('cur', 'USD');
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
  const fin: FinCtxT = {
    rules, setRules, refunds, setRefunds, payouts, setPayouts, plans, setPlans, settings, setSettings, cur, setCur, audit,
    logAudit: (e) => setAudit((xs) => [{ ...e, id: `AUD-${90413 + ++seq}`, at: nowStamp(), admin: ADMIN.name, ip: '203.0.113.••' }, ...xs]),
  };
  /* Two-way link with Milestone 4 (unchanged from Milestone 5). */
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
  const reset = () => { setUsersRaw(USERS_M5); setOrgsRaw(ORGS_M5); setApps(APPS0); setTax(TAX0); setTaxHistory(TAX_HISTORY0); setCases(CASES0); setReports(REPORTS0); setModHistory(MOD_HISTORY0); setActivity(ACTIVITY0); setUserNotes(USER_NOTES); setOrgNotes(ORG_NOTES); setRules(RULES0); setRefunds(REFUNDS0); setPayouts(PAYOUTS0); setPlans(PLANS0); setAudit(AUDIT0); setSettings({}); setCur('USD'); setDataMode('ready'); setDenied(false); go({ name: 'ext', section: 'fin-home' }); };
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
    const Sx = SECTION_LABEL[x.section] ?? x.section;
    const home = { label: Sx, onClick: () => go({ name: 'ext', section: x.section, view: 'home' }) };
    const detail: Record<string, [string, string, string]> = { authority: ['Certification Authorities', 'bp-authorities', 'home'], cert: ['Certifications', 'bp-catalog', 'home'], template: ['Examination Templates', 'bp-templates', 'home'], version: ['Examination Templates', 'bp-templates', 'home'], job: ['Research Workspace', 'bp-discovery', 'home'], app: ['Applications', 'verify', 'list'], case: ['Moderation queue', 'moderation', 'queue'], tx: ['Transactions', 'fin-tx', 'list'], rule: ['Commission rules', 'fin-commission', 'rules'], payout: ['Payout requests', 'fin-payouts', 'list'], account: ['Academy accounts', 'fin-payouts', 'accounts'] };
    const d = x.view ? detail[x.view] : undefined;
    const leaf = d ? x.id ?? x.view! : x.view && x.view !== 'home' ? VIEW_LABEL[x.view] : undefined;
    const mid = d && d[1] === x.section && d[0] !== Sx ? [{ label: d[0], onClick: () => go({ name: 'ext', section: d[1], view: d[2] }) }] : [];
    return { title: leaf ? `${Sx} · ${leaf}` : Sx, crumbs: [{ label: GROUP_OF(x.section) }, ...(leaf ? [home, ...mid, { label: leaf }] : [{ label: Sx }])] };
  }
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const v = r.name === 'ext' ? r.view ?? '' : '';
  return (
    <AdminCtx.Provider value={ctx}>
    <OpsCtx.Provider value={ops}>
    <FinCtx.Provider value={fin}>
    <BlueprintProvider>
      <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
        {(() => { const bar = (<>
            {!embed && <><span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="shield" size={13} /><span className="hidden sm:inline">VCS Platform Admin prototype</span><span className="sm:hidden">Prototype</span></span>
            <span className="hidden text-white/60 2xl:inline">Demonstration data · no money is moved</span></>}
            <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Jump to</span>
              <select aria-label="Jump to prototype screen" value={jumpLabel} onChange={(e) => { const j = JUMP.find((x) => x.label === e.target.value); if (j) { setDenied(false); setDataMode('ready'); setRoute(j.r); setJumpLabel(j.label); top.current?.scrollIntoView({ block: 'start' }); } }} className={cx(sel, 'max-w-[150px] sm:max-w-[220px]')}>
                <option value="">Current screen</option>
                {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
              </select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Data</span>
              <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
            {!embed && <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Signed in as</span>
              <select aria-label="Simulated access" value={denied ? 'academy' : 'admin'} onChange={(e) => setDenied(e.target.value === 'academy')} className={sel}><option value="admin">Platform Admin</option><option value="academy">Academy admin · no access</option></select></label>}
            {!embed && <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>}
          </>); return embed ? (embed.tools ? createPortal(bar, embed.tools) : null) : <div className="bg-ink text-white"><div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">{bar}</div></div>; })()}
        <AdminShell title={head.title} crumbs={head.crumbs} nav={embed?.canSee ? NAV_M6.map((g) => ({ ...g, items: g.items.filter((i) => embed.canSee!(i.id)) })).filter((g) => g.items.length) : NAV_M6} notifs={NOTIFS_M6}>
          <div key={keyOf(r) + dataMode}>
            {r.name === 'dashboard' && <DashboardPage />}
            {r.name === 'users' && <UsersPage filter={r.filter} select={r.select} bulk={r.bulk} />}
            {r.name === 'user' && <UserDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'user-new' && <CreateUserPage />}
            {r.name === 'user-import' && <ImportUsersPage step={r.step} />}
            {r.name === 'orgs' && <OrgsPage filter={r.filter} />}
            {r.name === 'org' && <OrgDetailPage id={r.id} tab={r.tab} dialog={r.dialog} />}
            {r.name === 'org-new' && <CreateOrgPage step={r.step} />}
            {r.name === 'ext' && r.section.startsWith('bp-') && <BlueprintModule section={r.section} view={v} />}
            {r.name === 'ext' && r.section === 'verify' && (r.view === 'list' ? <VerifyListPage /> : r.view === 'app' ? <AppDetailPage /> : <VerifyDashboard />)}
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
            {r.name === 'ext' && r.section === 'set-audit' && <AuditLogs />}
          </div>
        </AdminShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </BlueprintProvider>
    </FinCtx.Provider>
    </OpsCtx.Provider>
    </AdminCtx.Provider>
  );
};
