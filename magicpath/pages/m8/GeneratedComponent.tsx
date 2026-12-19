/* VCS · Milestone 8 · Vendor Portal – Question Management — interactive prototype.
   Builds on the approved Milestone 7 Vendor Portal (shell, organization context and RBAC) and adds question banks, nine question editors,
   candidate preview, import/export, review workflow, version history and analytics.
   Demonstration data only: no question is saved, imported, approved or published, and no file is read or generated. */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import type { Notif } from './vcs/shell';
import { ACTIVITY0, CUSTOM_ROLES0, GLOBAL_USERS, INVITES0, MEMBERS0, NOW, ORGS0, ROLE_HISTORY0, type Activity, type Invite, type Member, type OrgProfile, type Persona, type Role, type RoleEvent, type WsSettings } from './vp/data';
import { NoPermission, PageHead, VendorCtx, VendorShell, type Account, type DataMode, type NavExt, type NotifPrefs, type VRoute, type VendorCtxT } from './vp/kit';
import { DashboardPage } from './vp/dashboard';
import { CompletionPage, OrgEdit, OrgOverview, OrgPreviewPage, VerificationPage } from './vp/org';
import { InvitationsPage, MemberList, MemberPage, TeamHome } from './vp/team';
import { AssignPage, HistoryPage, MatrixPage, RoleEditor, RoleList, RolePage, RolesHome } from './vp/roles';
import { AccountSettings, ActivityLog, NOTIF_DEFAULT, NotificationPrefs, WorkspaceSettings } from './vp/settings';
import { BANKS0, IMPORTS0, QACTIVITY0, QUESTIONS0, type Bank, type ImportRec, type QAct, type Question } from './qm/data';
import { QmCtx, useQm, type QmCtxT } from './qm/kit';
import { BankDetails, BankForm, BankList, QmDashboard } from './qm/home';
import { AllQuestions, ComparePage, QuestionDetails, RestorePage, VersionsPage } from './qm/questions';
import { PreviewPage, QuestionEditor, TypeSelect } from './qm/editor';
import { ExportPage, ImportCenter, ImportHistory, ImportWizard, TemplatesPage } from './qm/io';
import { ReviewDashboard, ReviewHistory, ReviewQueue, ReviewWorkspace } from './qm/review';
import { AnalyticsPage, QualityPage, UsagePage } from './qm/analytics';

/* ---------------- personas (Milestone 7 members, chosen to show question permissions) ---------------- */
const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = [
  { id: 'oliver', userId: 'USR-10011', label: 'Oliver Whitfield', hint: 'Owner · full access' },
  { id: 'priya', userId: 'USR-10012', label: 'Priya Nair', hint: 'Question Author · create, edit, import' },
  { id: 'daniel', userId: 'USR-10013', label: 'Daniel Mensah', hint: 'Reviewer · approve questions' },
  { id: 'lucia', userId: 'USR-10105', label: 'Lucía Romero', hint: 'Content Lead · author and reviewer' },
  { id: 'tomasz', userId: 'USR-10104', label: 'Tomasz Nowak', hint: 'Analyst · view only' },
  { id: 'elena', userId: 'USR-10103', label: 'Elena Petrova', hint: 'Finance Manager · no question access' },
];

/* ---------------- navigation ---------------- */
const SEC: Record<string, string> = { home: 'qb', banks: 'qb', 'bank-new': 'qb', bank: 'qb', 'bank-edit': 'qb', questions: 'all', question: 'all', edit: 'all', preview: 'all', versions: 'all', compare: 'all', restore: 'all', new: 'create', create: 'create', import: 'io', templates: 'io', 'import-upload': 'io', 'import-history': 'io', export: 'io', review: 'review', 'review-queue': 'review', 'review-ws': 'review', 'review-history': 'review', analytics: 'an', quality: 'an', usage: 'an' };
const LABEL: Record<string, string> = { home: 'Dashboard', banks: 'Question banks', 'bank-new': 'Create bank', bank: 'Bank details', 'bank-edit': 'Edit bank', questions: 'All questions', question: 'Question details', edit: 'Edit question', preview: 'Preview', versions: 'Version history', compare: 'Compare versions', restore: 'Restore version', new: 'Create question', create: 'Question editor', import: 'Import', templates: 'Templates', 'import-upload': 'Import file', 'import-history': 'Import history', export: 'Export', review: 'Review', 'review-queue': 'Review queue', 'review-ws': 'Review workspace', 'review-history': 'Review history', analytics: 'Analytics', quality: 'Quality', usage: 'Usage in exams' };
function useNav(): NavExt {
  const { can, questions, meId } = useQm();
  const q = (view: string): VRoute => ({ page: 'qm', view });
  const waiting = questions.filter((x) => x.status === 'In Review' && (!x.assignment || x.assignment.reviewerId === meId) && x.authorId !== meId).length;
  return {
    groups: can.view ? [{ title: 'Question Management', items: [
      { key: 'qb', label: 'Question Bank', icon: 'book', route: q('home') },
      { key: 'all', label: 'All Questions', icon: 'list', route: q('questions') },
      { key: 'create', label: 'Create Question', icon: 'plus', route: q('new'), hidden: !can.create },
      { key: 'io', label: 'Import Questions', icon: 'upload', route: q('import'), hidden: !can.io },
      { key: 'review', label: 'Review Queue', icon: 'inbox', route: q('review'), hidden: !can.approve, badge: can.approve ? waiting : undefined },
      { key: 'an', label: 'Question Analytics', icon: 'chart', route: q('analytics') },
    ] }] : [],
    future: [
      { title: 'Examination Management', items: [{ id: 'exam-builder', label: 'Exam Builder', icon: 'clipboard', milestone: 'Later milestone' }, { id: 'exam-templates', label: 'Exam Templates', icon: 'layers', milestone: 'Later milestone' }, { id: 'eval', label: 'Evaluation Settings', icon: 'sliders', milestone: 'Later milestone' }] },
      { title: 'Coming in later milestones', items: [{ id: 'products', label: 'Products & Marketplace', icon: 'store', milestone: 'Later milestone' }, { id: 'sales', label: 'Sales & Analytics', icon: 'trending-up', milestone: 'Later milestone' }, { id: 'finance', label: 'Finance & Payouts', icon: 'wallet', milestone: 'Later milestone' }] },
    ],
    activeKey: (r) => (r.page === 'qm' ? SEC[r.view ?? 'home'] ?? 'qb' : null),
  };
}

function QmRoutes({ r }: { r: VRoute }) {
  const { can } = useQm();
  if (!can.view) return <><PageHead title="Question Management" /><NoPermission perm="qb.view" what="view questions" /></>;
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <QmDashboard />, banks: <BankList />, 'bank-new': <BankForm mode="new" />, 'bank-edit': <BankForm mode="edit" id={r.id} />, bank: <BankDetails id={r.id} />,
    questions: <AllQuestions />, question: <QuestionDetails id={r.id} />, versions: <VersionsPage id={r.id} />, compare: <ComparePage id={r.id} />, restore: <RestorePage id={r.id} />,
    new: <TypeSelect />, create: <QuestionEditor mode="create" />, edit: <QuestionEditor mode="edit" id={r.id} />, preview: <PreviewPage id={r.id} />,
    import: <ImportCenter />, templates: <TemplatesPage />, 'import-upload': <ImportWizard />, 'import-history': <ImportHistory />, export: <ExportPage />,
    review: <ReviewDashboard />, 'review-queue': <ReviewQueue />, 'review-ws': <ReviewWorkspace id={r.id} />, 'review-history': <ReviewHistory />,
    analytics: <AnalyticsPage />, quality: <QualityPage />, usage: <UsagePage />,
  };
  return <>{M[v] ?? <QmDashboard />}</>;
}
function Shell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const ext = useNav();
  return <VendorShell crumbs={crumbs} notifs={notifs} ext={ext}>{children}</VendorShell>;
}

/* ---------------- jump list ---------------- */
type Jump = { g: string; label: string; r: VRoute; p?: Persona; org?: string; mode?: DataMode };
const J = (g: string, label: string, r: VRoute, x: Partial<Jump> = {}): Jump => ({ g, label, r, ...x });
const Q = (view: string, x: Partial<VRoute> = {}): VRoute => ({ page: 'qm', view, ...x });
const JUMP: Jump[] = [
  J('Dashboard & banks', '1 · Question bank dashboard', Q('home')),
  J('Dashboard & banks', '2 · Question bank list', Q('banks')),
  J('Dashboard & banks', '2b · Banks · archived filter', Q('banks', { filter: { status: 'Archived' } })),
  J('Dashboard & banks', '2c · Banks · no search results', Q('banks', { filter: { q: 'zzqx', status: '' } })),
  J('Dashboard & banks', '3 · Create question bank', Q('bank-new')),
  J('Dashboard & banks', '3b · Edit question bank', Q('bank-edit', { id: 'QB-102' })),
  J('Dashboard & banks', '4 · Bank details', Q('bank', { id: 'QB-101' })),
  J('Dashboard & banks', '4b · Bank details · empty bank', Q('bank', { id: 'QB-107', filter: { tab: 'questions' } })),
  J('Dashboard & banks', '5 · Bank settings', Q('bank', { id: 'QB-101', filter: { tab: 'settings' } })),
  J('Dashboard & banks', '5b · Archive bank used in published exams', Q('bank', { id: 'QB-101', dialog: 'archive' })),
  J('Questions', '6 · All questions', Q('questions')),
  J('Questions', '6b · Questions · drafts filter', Q('questions', { filter: { status: 'Draft' } })),
  J('Questions', '6c · Questions · no search results', Q('questions', { filter: { q: 'kubernetes pod' } })),
  J('Questions', '6d · Bulk · move to bank', Q('questions', { select: ['Q-NW-1005', 'Q-NW-1012', 'Q-NW-1004'], dialog: 'move' })),
  J('Questions', '6e · Bulk · archive (used in published exams)', Q('questions', { select: ['Q-NW-1001', 'Q-NW-1009', 'Q-NW-1012'], dialog: 'archive' })),
  J('Questions', '6f · Bulk · submit for review', Q('questions', { select: ['Q-NW-1005', 'Q-NW-1012', 'Q-NW-1001'], dialog: 'submit' })),
  J('Questions', '7 · Question details · published', Q('question', { id: 'Q-NW-1001' })),
  J('Questions', '7b · Details · draft', Q('question', { id: 'Q-NW-1005' })),
  J('Questions', '7c · Details · in review (assignment pending)', Q('question', { id: 'Q-NW-1004' })),
  J('Questions', '7d · Details · changes requested', Q('question', { id: 'Q-NW-1006' })),
  J('Questions', '7e · Details · approved', Q('question', { id: 'Q-NW-1003' })),
  J('Questions', '7f · Details · rejected', Q('question', { id: 'Q-NW-1010' })),
  J('Questions', '7g · Details · archived', Q('question', { id: 'Q-NW-1011' })),
  J('Questions', '7h · Details · new version available', Q('question', { id: 'Q-NW-1015' })),
  J('Questions', '7i · Details · usage in exams', Q('question', { id: 'Q-NW-1001', filter: { tab: 'usage' } })),
  J('Questions', '7j · Details · review history', Q('question', { id: 'Q-NW-1006', filter: { tab: 'review' } })),
  J('Editors', '8 · Question type selection', Q('new')),
  J('Editors', '9–10 · Editor · single-answer multiple choice', Q('create', { filter: { type: 'mcq' } })),
  J('Editors', '11 · Editor · multiple select', Q('create', { filter: { type: 'msq' } })),
  J('Editors', '12 · Editor · true / false', Q('create', { filter: { type: 'tf' } })),
  J('Editors', '13 · Editor · fill in the blank', Q('create', { filter: { type: 'fib' } })),
  J('Editors', '14 · Editor · short answer', Q('create', { filter: { type: 'short' } })),
  J('Editors', '15 · Editor · essay', Q('create', { filter: { type: 'essay' } })),
  J('Editors', '16 · Editor · scenario-based', Q('create', { filter: { type: 'scenario' } })),
  J('Editors', '17 · Editor · matching', Q('create', { filter: { type: 'match' } })),
  J('Editors', '18 · Editor · ordering', Q('create', { filter: { type: 'order' } })),
  J('Editors', '19 · Candidate preview · all types', Q('preview')),
  J('Editors', '19b · Preview · scenario with answers', Q('preview', { filter: { type: 'scenario', answers: '1' } })),
  J('Editors', '20 · Edit published question (new version)', Q('edit', { id: 'Q-NW-1001' })),
  J('Editors', '20b · Edit · changes requested', Q('edit', { id: 'Q-NW-1006' }), { p: 'lucia' }),
  J('Editors', '20c · Edit · locked while in review', Q('edit', { id: 'Q-NW-1007' })),
  J('Import & export', '21 · Import centre', Q('import')),
  J('Import & export', '22 · Import templates', Q('templates')),
  J('Import & export', '23 · Upload file', Q('import-upload')),
  J('Import & export', '23b · Upload in progress', Q('import-upload', { filter: { step: 'upload', file: 'uploading' } })),
  J('Import & export', '24 · Column mapping', Q('import-upload', { filter: { step: 'map' } })),
  J('Import & export', '25 · Validation results (errors, duplicate)', Q('import-upload', { filter: { step: 'validate' } })),
  J('Import & export', '26 · Import preview & confirmation', Q('import-upload', { filter: { step: 'confirm' } })),
  J('Import & export', '26b · Import in progress', Q('import-upload', { filter: { step: 'running' } })),
  J('Import & export', '27 · Import history', Q('import-history')),
  J('Import & export', '28 · Export configuration', Q('export')),
  J('Import & export', '28b · Export confirmation', Q('export', { filter: { scope: 'selected' }, select: ['Q-NW-1001', 'Q-NW-1002', 'Q-NW-1009'], dialog: 'confirm' })),
  J('Review & versions', '29 · Review dashboard', Q('review'), { p: 'daniel' }),
  J('Review & versions', '30 · Review queue', Q('review-queue'), { p: 'daniel' }),
  J('Review & versions', '30b · Queue · assigned to me', Q('review-queue', { filter: { who: 'me' } }), { p: 'daniel' }),
  J('Review & versions', '31 · Review workspace', Q('review-ws', { id: 'Q-NW-1007' }), { p: 'daniel' }),
  J('Review & versions', '31b · Request changes (reason required)', Q('review-ws', { id: 'Q-NW-1007', dialog: 'changes' }), { p: 'daniel' }),
  J('Review & versions', '31c · Reject (reason required)', Q('review-ws', { id: 'Q-NW-1013', dialog: 'reject' }), { p: 'daniel' }),
  J('Review & versions', '31d · Author can’t review own question', Q('review-ws', { id: 'Q-NW-1013' }), { p: 'lucia' }),
  J('Review & versions', '32 · Review assignment', Q('review-queue', { id: 'Q-NW-1004', dialog: 'assign' })),
  J('Review & versions', '33 · Review history', Q('review-history')),
  J('Review & versions', '34 · Version history', Q('versions', { id: 'Q-NW-1001' })),
  J('Review & versions', '35 · Version comparison', Q('compare', { id: 'Q-NW-1001', filter: { a: '1', b: '3' } })),
  J('Review & versions', '36 · Restore version as draft', Q('restore', { id: 'Q-NW-1001', filter: { v: '1' } })),
  J('Analytics', '37 · Question analytics', Q('analytics')),
  J('Analytics', '38 · Quality overview', Q('quality')),
  J('Analytics', '39 · Usage overview', Q('usage')),
  J('States & permissions', 'S · Loading', Q('home'), { mode: 'loading' }),
  J('States & permissions', 'S · Empty organization', Q('home'), { mode: 'empty' }),
  J('States & permissions', 'S · Error loading questions', Q('questions'), { mode: 'error' }),
  J('States & permissions', 'S · Author view (no review access)', Q('home'), { p: 'priya' }),
  J('States & permissions', 'S · Permission denied · author opens review', Q('review-queue'), { p: 'priya' }),
  J('States & permissions', 'S · View-only analyst', Q('questions'), { p: 'tomasz' }),
  J('States & permissions', 'S · No question access (finance)', Q('home'), { p: 'elena' }),
  J('States & permissions', 'S · Reviewer at another organization (Atlas)', Q('home'), { p: 'daniel', org: 'ORG-2003' }),
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const firstOrg = (p: Persona, members: Member[]) => { const uid = PERSONAS.find((x) => x.id === p)!.userId; return members.find((m) => m.userId === uid && m.status === 'Active')!.orgId; };
const accountOf = (p: Persona): Account => { const u = GLOBAL_USERS.find((x) => x.id === PERSONAS.find((y) => y.id === p)!.userId)!; return { first: u.first, last: u.last, email: u.email, phone: u.id === 'USR-10011' ? '+44 7700 900123' : '', photo: null, title: '' }; };
const NOTIFS: Record<string, Notif[]> = {
  'ORG-2001': [
    { id: 1, icon: 'inbox', tone: 'text-info', title: 'Q-NW-1007 was assigned to Daniel Mensah for review (due 19 Dec)', time: '1 day ago', unread: true },
    { id: 2, icon: 'refresh', tone: 'text-warning', title: 'Aiko Tanaka requested changes on Q-NW-1006', time: '8 days ago', unread: true },
    { id: 3, icon: 'upload', tone: 'text-info', title: 'Import IMP-3014 finished with 3 rows not imported', time: '2 days ago', unread: false },
  ] as Notif[],
  'ORG-2003': [{ id: 1, icon: 'eye', tone: 'text-info', title: 'Q-AT-2003 is waiting for review', time: '6 days ago', unread: true }] as Notif[],
  'ORG-2004': [{ id: 1, icon: 'clipboard', tone: 'text-warning', title: 'Your organization is awaiting VCS verification', time: '1 h ago', unread: true }] as Notif[],
  'ORG-2002': [] as Notif[],
};
let seq = 0;

export const GeneratedComponent = () => {
  const [persona, setPersona] = useState<Persona>('oliver');
  const [members, setMembers] = useState<Member[]>(MEMBERS0);
  const [orgId, setOrgId] = useState('ORG-2001');
  const [route, setRoute] = useState<VRoute>({ page: 'qm', view: 'home' });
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
  const [questions, setQuestions] = useState<Question[]>(QUESTIONS0);
  const [banks, setBanks] = useState<Bank[]>(BANKS0);
  const [imports, setImports] = useState<ImportRec[]>(IMPORTS0);
  const [qact, setQact] = useState<QAct[]>(QACTIVITY0);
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
  const qctx: QmCtxT = { questions, setQuestions, banks, setBanks, imports, setImports, qact, logQ: (a) => setQact((xs) => [{ ...a, id: `QA-${910 + ++seq}`, at: NOW, orgId, who: actor }, ...xs]) };
  const switchPersona = (p: Persona, ms = members) => { setPersona(p); setOrgId(firstOrg(p, ms)); setAccount(accountOf(p)); };
  const resetData = () => { setMembers(MEMBERS0); setInvites(INVITES0); setCustom(CUSTOM_ROLES0); setOrgs(ORGS0); setQuestions(QUESTIONS0); setBanks(BANKS0); setImports(IMPORTS0); setQact(QACTIVITY0); };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    resetData();
    const p = j.p ?? 'oliver'; setPersona(p); setOrgId(j.org ?? firstOrg(p, MEMBERS0)); setAccount(accountOf(p));
    setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); top.current?.scrollIntoView({ block: 'start' });
  };
  const reset = () => { resetData(); setActivity(ACTIVITY0); setRoleHistory(ROLE_HISTORY0); setWsAll({}); setNotif(NOTIF_DEFAULT); setDataMode('ready'); switchPersona('oliver', MEMBERS0); go({ page: 'qm', view: 'home' }); };
  const org = orgs.find((o) => o.id === orgId)!;
  const r = route;
  const crumbs = useMemo(() => {
    const W = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    if (r.page === 'qm') { const v = r.view ?? 'home'; const QM = { label: 'Question Management', onClick: () => go({ page: 'qm', view: 'home' }) };
      const mid = ['question', 'edit', 'versions', 'compare', 'restore'].includes(v) && r.id ? [{ label: 'All questions', onClick: () => go({ page: 'qm', view: 'questions' }) }, ...(v !== 'question' ? [{ label: r.id, onClick: () => go({ page: 'qm', view: 'question', id: r.id }) }] : [])] : ['bank', 'bank-edit'].includes(v) ? [{ label: 'Question banks', onClick: () => go({ page: 'qm', view: 'banks' }) }] : v === 'review-ws' ? [{ label: 'Review queue', onClick: () => go({ page: 'qm', view: 'review-queue' }) }] : [];
      return v === 'home' ? [W, { label: 'Question Management' }] : [W, QM, ...mid, { label: v === 'question' && r.id ? r.id : LABEL[v] ?? v }]; }
    const L: Record<string, string> = { dashboard: 'Dashboard', org: 'Organization profile', team: 'Team management', roles: 'Roles & permissions', 'ws-settings': 'Workspace settings', account: 'Account settings', notify: 'Notification preferences', activity: 'Activity log' };
    return r.view ? [W, { label: L[r.page], onClick: () => go({ page: r.page }) }, { label: r.view }] : [W, { label: L[r.page] }];
  }, [r, org.name]);
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${r.page}-${r.view ?? ''}-${r.id ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${(r.select ?? []).join()}-${orgId}-${persona}-${dataMode}`;
  return (
    <VendorCtx.Provider value={ctx}>
      <QmCtx.Provider value={qctx}>
        <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
          <div className="bg-brand-dark text-white">
            <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
              <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="book" size={13} /><span className="hidden sm:inline">VCS Question Management prototype</span><span className="sm:hidden">Prototype</span></span>
              <span className="hidden text-white/70 2xl:inline">Milestone 8 · sample data · nothing is saved, imported or approved</span>
              <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
                <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[140px] sm:max-w-[240px]')}>
                  <option value="">Current screen</option>
                  {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
                </select></label>
              <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
                <select aria-label="Signed-in person" value={persona} onChange={(e) => { switchPersona(e.target.value as Persona); go({ page: 'qm', view: 'home' }); }} className={cx(sel, 'max-w-[120px] sm:max-w-[220px]')}>{PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>)}</select></label>
              <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Data</span>
                <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
              <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
            </div>
          </div>
          <Shell crumbs={crumbs} notifs={NOTIFS[orgId] ?? []}>
            <div key={keyOf}>
              {r.page === 'qm' && <QmRoutes r={r} />}
              {r.page === 'dashboard' && <DashboardPage />}
              {r.page === 'org' && ({ edit: <OrgEdit />, preview: <OrgPreviewPage />, verification: <VerificationPage />, completion: <CompletionPage /> }[r.view ?? ''] ?? <OrgOverview />)}
              {r.page === 'team' && ({ members: <MemberList />, invitations: <InvitationsPage />, member: <MemberPage id={r.id} /> }[r.view ?? ''] ?? <TeamHome />)}
              {r.page === 'roles' && ({ list: <RoleList />, role: <RolePage id={r.id} />, new: <RoleEditor mode="new" id={r.id} />, edit: <RoleEditor mode="edit" id={r.id} />, matrix: <MatrixPage />, assign: <AssignPage />, history: <HistoryPage /> }[r.view ?? ''] ?? <RolesHome />)}
              {r.page === 'ws-settings' && <WorkspaceSettings />}
              {r.page === 'account' && <AccountSettings />}
              {r.page === 'notify' && <NotificationPrefs />}
              {r.page === 'activity' && <ActivityLog />}
            </div>
          </Shell>
          <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
        </div>
      </QmCtx.Provider>
    </VendorCtx.Provider>
  );
};
