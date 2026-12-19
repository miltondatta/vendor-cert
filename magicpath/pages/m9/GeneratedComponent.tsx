/* VCS · Milestone 9 · Vendor Portal – Examination Management — interactive prototype.
   Builds on the approved Milestone 7 Vendor Portal (shell, organization context, RBAC) and Milestone 8 question banks and versions.
   Adds the examination dashboard and list, the seven-step creation wizard, question selection with pinned versions, eight evaluation
   methods, availability, candidate preview, validation, review, publishing and version management.
   Demonstration data only: no examination is saved, reviewed, published or taken, and no product or payment is created. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { EACT0, EXAMS0, ecur, type EAct, type Exam } from './em/data';
import { EGate, EmCtx, useEm, type EmCtxT } from './em/kit';
import { EvalSettingsPage, ExamDashboard, ExamDetails, ExamList, TemplatesPage as ExamTemplates } from './em/home';
import { BasicStep, PoolStep, RandomStep, RulesStep, SectionsStep, SelectStep, SnapshotStep, StructureStep, WizardIntro } from './em/wizard';
import { EvalStep, ScoringStep } from './em/evaluation';
import { AccessStep, AttemptsStep, AvailabilityStep, EligibilityStep, ExamPreview, SimSummary, SubmitStep, ValidateStep } from './em/availability';
import { ExamCompare, ExamReviewDashboard, ExamReviewHistory, ExamReviewQueue, ExamReviewWorkspace, ExamVersions, NewVersionPage, PublishPage } from './em/review';

/* ---------------- personas (Milestone 7 members, chosen to show examination permissions) ---------------- */
const PERSONAS: { id: Persona; userId: string; label: string; hint: string }[] = [
  { id: 'oliver', userId: 'USR-10011', label: 'Oliver Whitfield', hint: 'Owner · full access' },
  { id: 'amara', userId: 'USR-10004', label: 'Amara Okafor', hint: 'Exam Manager · author of most exams' },
  { id: 'ben', userId: 'USR-10110', label: 'Ben Carter', hint: 'Exam Manager · assigned exam reviewer' },
  { id: 'lucia', userId: 'USR-10105', label: 'Lucía Romero', hint: 'Content Lead · builds exams, can’t publish' },
  { id: 'daniel', userId: 'USR-10013', label: 'Daniel Mensah', hint: 'Question Reviewer · views exams only' },
  { id: 'tomasz', userId: 'USR-10104', label: 'Tomasz Nowak', hint: 'Analyst · view only' },
  { id: 'elena', userId: 'USR-10103', label: 'Elena Petrova', hint: 'Finance Manager · no exam access' },
];

/* ---------------- navigation ---------------- */
const QSEC: Record<string, string> = { home: 'qb', banks: 'qb', 'bank-new': 'qb', bank: 'qb', 'bank-edit': 'qb', questions: 'all', question: 'all', edit: 'all', preview: 'all', versions: 'all', compare: 'all', restore: 'all', new: 'create', create: 'create', import: 'io', templates: 'io', 'import-upload': 'io', 'import-history': 'io', export: 'io', review: 'review', 'review-queue': 'review', 'review-ws': 'review', 'review-history': 'review', analytics: 'an', quality: 'an', usage: 'an' };
const ESEC: Record<string, string> = { home: 'e-home', list: 'e-list', exam: 'e-list', edit: 'e-list', preview: 'e-list', sim: 'e-list', versions: 'e-list', compare: 'e-list', 'new-version': 'e-list', publish: 'e-list', new: 'e-new', templates: 'e-tpl', 'eval-settings': 'e-eval', review: 'e-rev', 'review-queue': 'e-rev', 'review-ws': 'e-rev', 'review-history': 'e-rev' };
const QLABEL: Record<string, string> = { home: 'Dashboard', banks: 'Question banks', 'bank-new': 'Create bank', bank: 'Bank details', 'bank-edit': 'Edit bank', questions: 'All questions', question: 'Question details', edit: 'Edit question', preview: 'Preview', versions: 'Version history', compare: 'Compare versions', restore: 'Restore version', new: 'Create question', create: 'Question editor', import: 'Import', templates: 'Templates', 'import-upload': 'Import file', 'import-history': 'Import history', export: 'Export', review: 'Review', 'review-queue': 'Review queue', 'review-ws': 'Review workspace', 'review-history': 'Review history', analytics: 'Analytics', quality: 'Quality', usage: 'Usage in exams' };
const ELABEL: Record<string, string> = { home: 'Dashboard', list: 'All examinations', new: 'Create examination', templates: 'Exam templates', 'eval-settings': 'Evaluation settings', review: 'Exam review', 'review-queue': 'Review queue', 'review-ws': 'Review workspace', 'review-history': 'Review history', edit: 'Edit', preview: 'Preview', sim: 'Simulation summary', versions: 'Version history', compare: 'Compare versions', 'new-version': 'New version', publish: 'Publish' };
function useNav(): NavExt {
  const { can, questions, meId } = useQm();
  const em = useEm();
  const q = (view: string): VRoute => ({ page: 'qm', view });
  const e = (view: string): VRoute => ({ page: 'em', view });
  const waiting = questions.filter((x) => x.status === 'In Review' && (!x.assignment || x.assignment.reviewerId === meId) && x.authorId !== meId).length;
  const eWaiting = em.exams.filter((x) => x.status === 'In Review' && (!x.assignment || x.assignment.reviewerId === meId) && x.authorId !== meId).length;
  return {
    groups: [
      ...(can.view ? [{ title: 'Question Management', items: [
        { key: 'qb', label: 'Question Bank', icon: 'book' as const, route: q('home') },
        { key: 'all', label: 'All Questions', icon: 'list' as const, route: q('questions') },
        { key: 'create', label: 'Create Question', icon: 'plus' as const, route: q('new'), hidden: !can.create },
        { key: 'io', label: 'Import Questions', icon: 'upload' as const, route: q('import'), hidden: !can.io },
        { key: 'review', label: 'Review Queue', icon: 'inbox' as const, route: q('review'), hidden: !can.approve, badge: can.approve ? waiting : undefined },
        { key: 'an', label: 'Question Analytics', icon: 'chart' as const, route: q('analytics') },
      ] }] : []),
      ...(em.can.view ? [{ title: 'Examination Management', items: [
        { key: 'e-home', label: 'Exam Dashboard', icon: 'dashboard' as const, route: e('home') },
        { key: 'e-list', label: 'All Examinations', icon: 'clipboard' as const, route: e('list') },
        { key: 'e-new', label: 'Create Examination', icon: 'plus' as const, route: e('new'), hidden: !em.can.create },
        { key: 'e-tpl', label: 'Exam Templates', icon: 'layers' as const, route: e('templates') },
        { key: 'e-eval', label: 'Evaluation Settings', icon: 'sliders' as const, route: e('eval-settings') },
        { key: 'e-rev', label: 'Exam Review Queue', icon: 'inbox' as const, route: e('review'), hidden: !em.can.publish, badge: em.can.publish ? eWaiting : undefined },
      ] }] : []),
    ],
    future: [{ title: 'Other modules', items: [{ id: 'products', label: 'Products & Marketplace', icon: 'store', milestone: 'Milestone 10' }, { id: 'sales', label: 'Sales & Analytics', icon: 'trending-up', milestone: 'Later milestone' }, { id: 'finance', label: 'Finance & Payouts', icon: 'wallet', milestone: 'Later milestone' }] }],
    activeKey: (r) => (r.page === 'qm' ? QSEC[r.view ?? 'home'] ?? 'qb' : r.page === 'em' ? ESEC[r.view ?? 'home'] ?? 'e-home' : null),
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

/** Wizard steps; `draw`, `method` and `pass` filters let the jump list demonstrate specific states on a draft. */
function EditRouter({ r }: { r: VRoute }) {
  const { examById, update, editBlock, org, go } = useEm();
  const e = examById(r.id);
  const f = r.filter ?? {};
  useEffect(() => {
    if (!e || editBlock(e)) return;
    if (f.method || f.pass || f.draw) update(e.id, (c) => ({ ...c, evaluation: { ...c.evaluation, ...(f.method ? { method: f.method as typeof c.evaluation.method } : {}), ...(f.pass ? { passPct: Number(f.pass) } : {}) }, pool: f.draw ? { ...c.pool, draw: Number(f.draw) } : c.pool }));
  }, []);
  if (!e || e.orgId !== org.id) return <><PageHead title="Examination not found" back={{ label: 'All examinations', onClick: () => go({ page: 'em', view: 'list' }) }} /></>;
  const S: Record<string, ReactNode> = {
    basic: <BasicStep e={e} />, structure: <StructureStep e={e} />, rules: <RulesStep e={e} />, pool: <PoolStep e={e} />, select: <SelectStep e={e} />, random: <RandomStep e={e} />, sections: <SectionsStep e={e} />, snapshot: <SnapshotStep e={e} />,
    eval: <EvalStep e={e} />, scoring: <ScoringStep e={e} />, availability: <AvailabilityStep e={e} />, attempts: <AttemptsStep e={e} />, access: <AccessStep e={e} />, eligibility: <EligibilityStep e={e} />, validate: <ValidateStep e={e} />, submit: <SubmitStep e={e} />,
  };
  return <>{S[f.step ?? 'basic'] ?? S.basic}</>;
}
function EmRoutes({ r }: { r: VRoute }) {
  const v = r.view ?? 'home';
  const M: Record<string, ReactNode> = {
    home: <ExamDashboard />, list: <ExamList />, exam: <ExamDetails id={r.id} />, templates: <ExamTemplates />, 'eval-settings': <EvalSettingsPage />,
    new: <EGate need="create" what="create examinations"><WizardIntro /></EGate>, edit: <EditRouter r={r} />, preview: <ExamPreview id={r.id} />, sim: <SimSummary id={r.id} />,
    review: <ExamReviewDashboard />, 'review-queue': <EGate need="publish" what="review examinations"><ExamReviewQueue /></EGate>, 'review-ws': <ExamReviewWorkspace id={r.id} />, 'review-history': <ExamReviewHistory />,
    publish: <PublishPage id={r.id} />, versions: <ExamVersions id={r.id} />, compare: <ExamCompare id={r.id} />, 'new-version': <NewVersionPage id={r.id} />,
  };
  return <EGate need="view" what="view examinations">{M[v] ?? <ExamDashboard />}</EGate>;
}
function Shell({ crumbs, notifs, children }: { crumbs: { label: string; onClick?: () => void }[]; notifs: Notif[]; children: ReactNode }) {
  const ext = useNav();
  return <VendorShell crumbs={crumbs} notifs={notifs} ext={ext}>{children}</VendorShell>;
}

/* ---------------- jump list ---------------- */
type Jump = { g: string; label: string; r: VRoute; p?: Persona; org?: string; mode?: DataMode };
const J = (g: string, label: string, r: VRoute, x: Partial<Jump> = {}): Jump => ({ g, label, r, ...x });
const E = (view: string, x: Partial<VRoute> = {}): VRoute => ({ page: 'em', view, ...x });
const W = (id: string, step: string, filter: Record<string, string> = {}): VRoute => ({ page: 'em', view: 'edit', id, filter: { step, ...filter } });
const G1 = 'Dashboard & examinations', G2 = 'Creation wizard', G3 = 'Question selection', G4 = 'Evaluation & scoring', G5 = 'Availability, preview & validation', G6 = 'Review', G7 = 'Publishing & versions', G8 = 'States & permissions';
const JUMP: Jump[] = [
  J(G1, '1 · Examination dashboard', E('home')),
  J(G1, '2 · All examinations', E('list')),
  J(G1, '2b · Examinations · drafts filter', E('list', { filter: { status: 'Draft' } })),
  J(G1, '2c · Examinations · no search results', E('list', { filter: { q: 'kubernetes' } })),
  J(G1, '2d · Bulk · submit drafts for review', E('list', { select: ['EX-NW-03', 'EX-NW-09', 'EX-NW-11', 'EX-NW-01'], dialog: 'submit' })),
  J(G1, '2e · Bulk · archive (includes published)', E('list', { select: ['EX-NW-01', 'EX-NW-05', 'EX-NW-04'], dialog: 'archive' })),
  J(G1, '2f · Export summaries (visual only)', E('list', { select: ['EX-NW-01', 'EX-NW-02', 'EX-NW-06'], dialog: 'export' })),
  J(G1, '3 · Examination details · published', E('exam', { id: 'EX-NW-01' })),
  J(G1, '3b · Details · new version created (v1 live, v2 draft)', E('exam', { id: 'EX-NW-02' })),
  J(G1, '3c · Details · in review (review assigned)', E('exam', { id: 'EX-NW-04' })),
  J(G1, '3d · Details · approved', E('exam', { id: 'EX-NW-05' })),
  J(G1, '3e · Details · scheduled', E('exam', { id: 'EX-NW-06' })),
  J(G1, '3f · Details · changes requested', E('exam', { id: 'EX-NW-07' })),
  J(G1, '3g · Details · archived', E('exam', { id: 'EX-NW-08' })),
  J(G1, '3h · Details · rejected', E('exam', { id: 'EX-NW-10' })),
  J(G1, '3i · Details · structure tab', E('exam', { id: 'EX-NW-01', filter: { tab: 'structure' } })),
  J(G1, '3j · Details · usage & performance (sample)', E('exam', { id: 'EX-NW-01', filter: { tab: 'usage' } })),
  J(G1, 'T · Exam templates', E('templates')),
  J(G2, '4 · Create examination · introduction', E('new')),
  J(G2, '5 · Basic information', W('EX-NW-11', 'basic')),
  J(G2, '5b · Basic · missing required information', W('EX-NW-09', 'basic')),
  J(G2, '6 · Structure · multiple sections', W('EX-NW-07', 'structure')),
  J(G2, '6b · Structure · single section', W('EX-NW-11', 'structure')),
  J(G2, '7 · Exam rules & candidate instructions', W('EX-NW-07', 'rules')),
  J(G3, '8 · Question pool selection', W('EX-NW-11', 'pool')),
  J(G3, '9 · Question selection workspace', W('EX-NW-07', 'select')),
  J(G3, '10 · Randomized pool configuration', W('EX-NW-03', 'random')),
  J(G3, '10b · Pool · insufficient eligible questions', W('EX-NW-03', 'random', { draw: '60' })),
  J(G3, '11 · Section question distribution', W('EX-NW-07', 'sections')),
  J(G3, '12 · Version snapshot · newer version available', W('EX-NW-11', 'snapshot')),
  J(G3, '12b · Snapshot · versions not approved', W('EX-NW-09', 'snapshot')),
  J(G4, '13 · Evaluation settings overview', E('eval-settings')),
  J(G4, '14 · Pass/Fail configuration', W('EX-NW-11', 'eval', { method: 'passfail' })),
  J(G4, '15 · Percentage-based configuration', W('EX-NW-11', 'eval', { method: 'percent' })),
  J(G4, '16 · Weighted scoring configuration', W('EX-NW-07', 'eval', { method: 'weighted' })),
  J(G4, '16b · Invalid scoring weights', W('EX-NW-09', 'eval')),
  J(G4, '17 · Domain-based scoring', W('EX-NW-07', 'eval', { method: 'domain' })),
  J(G4, '18 · Scaled scoring configuration', W('EX-NW-07', 'eval')),
  J(G4, '19 · Rubric / manual evaluation', W('EX-NW-11', 'eval')),
  J(G4, '20 · Readiness estimate configuration', W('EX-NW-03', 'eval')),
  J(G4, '21 · Hybrid evaluation', W('EX-NW-11', 'eval', { method: 'hybrid' })),
  J(G4, '21b · Invalid passing threshold', W('EX-NW-11', 'eval', { method: 'passfail', pass: '120' })),
  J(G4, '22 · Negative marking & partial credit', W('EX-NW-11', 'scoring')),
  J(G5, '23 · Availability settings', W('EX-NW-07', 'availability')),
  J(G5, '23b · Availability · invalid scheduling', W('EX-NW-09', 'availability')),
  J(G5, '24 · Attempt policy', W('EX-NW-11', 'attempts')),
  J(G5, '25 · Access & security settings', W('EX-NW-07', 'access')),
  J(G5, '26 · Candidate eligibility', W('EX-NW-07', 'eligibility')),
  J(G5, '27 · Exam preview (section-based)', E('preview', { id: 'EX-NW-07' })),
  J(G5, '27b · Exam preview · randomized', E('preview', { id: 'EX-NW-03' })),
  J(G5, '28 · Exam simulation summary', E('sim', { id: 'EX-NW-07' })),
  J(G5, '28b · Simulation · readiness estimate', E('sim', { id: 'EX-NW-03' })),
  J(G5, '29 · Validation · blocking errors', W('EX-NW-09', 'validate')),
  J(G5, '29b · Validation · warnings only', W('EX-NW-07', 'validate')),
  J(G5, '29c · Submit for review', W('EX-NW-07', 'submit')),
  J(G6, '30 · Exam review dashboard', E('review'), { p: 'ben' }),
  J(G6, '31 · Exam review queue', E('review-queue'), { p: 'ben' }),
  J(G6, '31b · Queue · assigned to me', E('review-queue', { filter: { who: 'me' } }), { p: 'ben' }),
  J(G6, '32 · Examination review workspace', E('review-ws', { id: 'EX-NW-04' }), { p: 'ben' }),
  J(G6, '32b · Request changes (reason required)', E('review-ws', { id: 'EX-NW-04', dialog: 'changes' }), { p: 'ben' }),
  J(G6, '32c · Reject (reason required)', E('review-ws', { id: 'EX-NW-04', dialog: 'reject' }), { p: 'ben' }),
  J(G6, '32d · Author can’t review own examination', E('review-ws', { id: 'EX-NW-04' }), { p: 'amara' }),
  J(G6, '33 · Exam review assignment', E('review-queue', { id: 'EX-NW-04', dialog: 'assign' })),
  J(G6, '34 · Exam review history', E('review-history')),
  J(G7, '35 · Publish examination', E('publish', { id: 'EX-NW-05' })),
  J(G7, '35b · Publishing confirmation', E('publish', { id: 'EX-NW-05', dialog: 'publish' })),
  J(G7, '36 · Examination version history', E('versions', { id: 'EX-NW-01' })),
  J(G7, '37 · Version comparison', E('compare', { id: 'EX-NW-01', filter: { a: '1', b: '2' } })),
  J(G7, '37b · Compare published v1 with draft v2', E('compare', { id: 'EX-NW-02', filter: { a: '1', b: '2' } })),
  J(G7, '38 · Create new examination version', E('new-version', { id: 'EX-NW-01' })),
  J(G7, '38b · New version · draft already exists', E('new-version', { id: 'EX-NW-02' })),
  J(G7, '38c · Published version is read-only', W('EX-NW-01', 'basic')),
  J(G8, 'S · Loading', E('home'), { mode: 'loading' }),
  J(G8, 'S · Empty examination list', E('list'), { mode: 'empty' }),
  J(G8, 'S · Error loading examinations', E('home'), { mode: 'error' }),
  J(G8, 'S · Content Lead · evaluation view only', W('EX-NW-03', 'eval'), { p: 'lucia' }),
  J(G8, 'S · Content Lead · can’t publish', E('publish', { id: 'EX-NW-05' }), { p: 'lucia' }),
  J(G8, 'S · Question reviewer opens exam review queue', E('review-queue'), { p: 'daniel' }),
  J(G8, 'S · Analyst · view only list', E('list'), { p: 'tomasz' }),
  J(G8, 'S · Analyst · permission denied to create', E('new'), { p: 'tomasz' }),
  J(G8, 'S · Finance · no examination access', E('home'), { p: 'elena' }),
  J(G8, 'S · Another organization (Atlas)', E('home'), { p: 'daniel', org: 'ORG-2003' }),
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const firstOrg = (p: Persona, members: Member[]) => { const uid = PERSONAS.find((x) => x.id === p)!.userId; return members.find((m) => m.userId === uid && m.status === 'Active')!.orgId; };
const accountOf = (p: Persona): Account => { const u = GLOBAL_USERS.find((x) => x.id === PERSONAS.find((y) => y.id === p)!.userId)!; return { first: u.first, last: u.last, email: u.email, phone: u.id === 'USR-10011' ? '+44 7700 900123' : '', photo: null, title: '' }; };
const NOTIFS: Record<string, Notif[]> = {
  'ORG-2001': [
    { id: 1, icon: 'inbox', tone: 'text-info', title: 'EX-NW-04 was assigned to Ben Carter for review (due 21 Dec)', time: '3 days ago', unread: true },
    { id: 2, icon: 'refresh', tone: 'text-warning', title: 'Ben Carter requested changes on EX-NW-07', time: '7 days ago', unread: true },
    { id: 3, icon: 'book', tone: 'text-info', title: 'Q-NW-1001 v3 is approved — EX-NW-01 still uses v2', time: '4 weeks ago', unread: false },
  ] as Notif[],
  'ORG-2003': [{ id: 1, icon: 'badge-check', tone: 'text-info', title: 'EX-AT-01 has been live since 2 Jun', time: '6 months ago', unread: false }] as Notif[],
  'ORG-2004': [] as Notif[], 'ORG-2002': [] as Notif[],
};
let seq = 0;

export const GeneratedComponent = () => {
  const [persona, setPersona] = useState<Persona>('oliver');
  const [members, setMembers] = useState<Member[]>(MEMBERS0);
  const [orgId, setOrgId] = useState('ORG-2001');
  const [route, setRoute] = useState<VRoute>({ page: 'em', view: 'home' });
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
  const [exams, setExams] = useState<Exam[]>(EXAMS0);
  const [eact, setEact] = useState<EAct[]>(EACT0);
  const [nonce, setNonce] = useState(0);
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
  const ectx: EmCtxT = { exams, setExams, eact, logE: (a) => setEact((xs) => [{ ...a, id: `EA-${400 + ++seq}`, at: NOW, orgId, who: actor }, ...xs]) };
  const switchPersona = (p: Persona, ms = members) => { setPersona(p); setOrgId(firstOrg(p, ms)); setAccount(accountOf(p)); };
  const resetData = () => { setMembers(MEMBERS0); setInvites(INVITES0); setCustom(CUSTOM_ROLES0); setOrgs(ORGS0); setQuestions(QUESTIONS0); setBanks(BANKS0); setImports(IMPORTS0); setQact(QACTIVITY0); setExams(EXAMS0); setEact(EACT0); };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    resetData();
    const p = j.p ?? 'oliver'; setPersona(p); setOrgId(j.org ?? firstOrg(p, MEMBERS0)); setAccount(accountOf(p));
    setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); setNonce((n) => n + 1); top.current?.scrollIntoView({ block: 'start' });
  };
  const reset = () => { resetData(); setActivity(ACTIVITY0); setRoleHistory(ROLE_HISTORY0); setWsAll({}); setNotif(NOTIF_DEFAULT); setDataMode('ready'); switchPersona('oliver', MEMBERS0); go({ page: 'em', view: 'home' }); };
  const org = orgs.find((o) => o.id === orgId)!;
  const r = route;
  const exName = (id?: string) => { const x = exams.find((y) => y.id === id); return x ? ecur(x).cfg.basic.name || x.id : id ?? ''; };
  const crumbs = useMemo(() => {
    const Wk = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    if (r.page === 'em') { const v = r.view ?? 'home'; const EM = { label: 'Examination Management', onClick: () => go({ page: 'em', view: 'home' }) };
      if (v === 'home') return [Wk, { label: 'Examination Management' }];
      const perExam = ['exam', 'edit', 'preview', 'sim', 'versions', 'compare', 'new-version', 'publish'].includes(v) && r.id;
      const mid = perExam ? [{ label: 'All examinations', onClick: () => go({ page: 'em', view: 'list' }) }, ...(v !== 'exam' ? [{ label: r.id!, onClick: () => go({ page: 'em', view: 'exam', id: r.id }) }] : [])] : v === 'review-ws' ? [{ label: 'Review queue', onClick: () => go({ page: 'em', view: 'review-queue' }) }] : [];
      return [Wk, EM, ...mid, { label: v === 'exam' ? exName(r.id) : ELABEL[v] ?? v }]; }
    if (r.page === 'qm') { const v = r.view ?? 'home'; const QM = { label: 'Question Management', onClick: () => go({ page: 'qm', view: 'home' }) };
      return v === 'home' ? [Wk, { label: 'Question Management' }] : [Wk, QM, { label: v === 'question' && r.id ? r.id : QLABEL[v] ?? v }]; }
    const L: Record<string, string> = { dashboard: 'Dashboard', org: 'Organization profile', team: 'Team management', roles: 'Roles & permissions', 'ws-settings': 'Workspace settings', account: 'Account settings', notify: 'Notification preferences', activity: 'Activity log' };
    return r.view ? [Wk, { label: L[r.page], onClick: () => go({ page: r.page }) }, { label: r.view }] : [Wk, { label: L[r.page] }];
  }, [r, org.name, exams]);
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${r.page}-${r.view ?? ''}-${r.id ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${(r.select ?? []).join()}-${orgId}-${persona}-${dataMode}-${nonce}`;
  return (
    <VendorCtx.Provider value={ctx}>
      <QmCtx.Provider value={qctx}>
        <EmCtx.Provider value={ectx}>
          <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
            <div className="bg-brand-dark text-white">
              <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
                <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="clipboard" size={13} /><span className="hidden sm:inline">VCS Examination Management prototype</span><span className="sm:hidden">Prototype</span></span>
                <span className="hidden text-white/70 2xl:inline">Milestone 9 · sample data · nothing is saved, reviewed or published</span>
                <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
                  <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[140px] sm:max-w-[260px]')}>
                    <option value="">Current screen</option>
                    {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
                  </select></label>
                <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
                  <select aria-label="Signed-in person" value={persona} onChange={(e) => { switchPersona(e.target.value as Persona); go({ page: 'em', view: 'home' }); }} className={cx(sel, 'max-w-[120px] sm:max-w-[230px]')}>{PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>)}</select></label>
                <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Data</span>
                  <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
                <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
              </div>
            </div>
            <Shell crumbs={crumbs} notifs={NOTIFS[orgId] ?? []}>
              <div key={keyOf}>
                {r.page === 'em' && <EmRoutes r={r} />}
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
        </EmCtx.Provider>
      </QmCtx.Provider>
    </VendorCtx.Provider>
  );
};
