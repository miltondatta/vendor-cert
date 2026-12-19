/* VCS · Milestone 12 · Candidate Portal — interactive prototype.
   The candidate workspace of the single VCS account: dashboard, Explore Exams (on the Milestone 2 marketplace catalogue), product details,
   wishlist, My Exams with entitlements and attempt limits, pre-exam instructions, learning, study planner, performance, results,
   readiness reports, purchases, invoices, subscription, account settings, help, and switching to a vendor workspace on the same account.
   Sample data only: nothing is charged, sent, started or recorded outside this demo. The exam interface itself is Milestone 13. */
import { useMemo, useRef, useState } from 'react';
import { Icon } from './vcs/icons';
import { ToastViewport, cx, focusRing, useToasts } from './vcs/ui';
import type { Notif } from './vcs/shell';
import { CANDIDATES, CERT_GOALS0, ENTITLEMENTS0, GOAL0, NOTIF_PREFS0, ORDERS0, SESSIONS0, TICKETS0, WISHLIST0, productOf, type CandidateId, type Entitlement, type Goal, type Order, type PlanId, type Session, type Ticket } from './cp/data';
import { CandidateShell, CpCtx, type CRoute, type CpCtxT, type DataMode, type Prefs, type Profile } from './cp/kit';
import { Dashboard, Explore, ProductDetails, Wishlist } from './cp/home';
import { ExamDetails, MyExams, PreExam } from './cp/exams';
import { Calendar, MyLearning, PlannerDashboard, SessionDetails, SessionForm, StudyGoals } from './cp/learning';
import { Performance, ReadinessReport, ResultDetails, ResultsList, findAttempt } from './cp/results';
import { InvoicePreview, PurchaseDetails, PurchaseHistory, SubscriptionBilling } from './cp/billing';
import { BecomeVendor, CertGoals, HelpSupport, MyProfile, NotificationSettings, Preferences, Security, WorkspaceDone, WorkspaceSwitch } from './cp/account';

type Fx = 'window-open' | 'no-goal';
type J = { g: string; label: string; r: CRoute; p?: CandidateId; mode?: DataMode; fx?: Fx };
const JUMP: J[] = [
  { g: 'Dashboard', label: '1 · Dashboard', r: { page: 'dashboard' } },
  { g: 'Dashboard', label: '2 · Dashboard – new candidate', r: { page: 'dashboard' }, p: 'farah' },
  { g: 'Dashboard', label: '3 · Dashboard – active (exam window open)', r: { page: 'dashboard' }, fx: 'window-open' },
  { g: 'Dashboard', label: 'Dashboard – loading', r: { page: 'dashboard' }, mode: 'loading' },
  { g: 'Dashboard', label: 'Dashboard – error', r: { page: 'dashboard' }, mode: 'error' },
  { g: 'Explore', label: '4 · Explore Exams', r: { page: 'explore' } },
  { g: 'Explore', label: '5 · Search results', r: { page: 'search', q: 'accountant' } },
  { g: 'Explore', label: 'Search – filtered by category', r: { page: 'search', filter: { category: 'Accounting & Finance' } } },
  { g: 'Explore', label: 'Search – no results', r: { page: 'search', q: 'quantum welding' } },
  { g: 'Explore', label: '6 · Product details', r: { page: 'product', id: 'p-csa-mock' } },
  { g: 'Explore', label: '7 · Product reviews', r: { page: 'product', id: 'p-csa-mock', tab: 'reviews' } },
  { g: 'Explore', label: 'Product – coverage', r: { page: 'product', id: 'p-cma', tab: 'coverage' } },
  { g: 'Explore', label: 'Product – owned (Start/Continue, no Purchase)', r: { page: 'product', id: 'p-idp' } },
  { g: 'Explore', label: 'Product – access expired', r: { page: 'product', id: 'p-hrp' } },
  { g: 'Explore', label: 'Checkout (simulated)', r: { page: 'product', id: 'p-pdp', dialog: 'buy' } },
  { g: 'Explore', label: 'Checkout – free product', r: { page: 'product', id: 'p-asp', dialog: 'buy' } },
  { g: 'Explore', label: '8 · Wishlist', r: { page: 'wishlist' } },
  { g: 'Explore', label: 'Wishlist – empty', r: { page: 'wishlist' }, p: 'farah' },
  { g: 'My Exams', label: '9 · My Exams – all', r: { page: 'my-exams' } },
  { g: 'My Exams', label: '10 · My Exams – not started', r: { page: 'my-exams', tab: 'Not started' } },
  { g: 'My Exams', label: '11 · My Exams – in progress', r: { page: 'my-exams', tab: 'In progress' } },
  { g: 'My Exams', label: '12 · My Exams – completed', r: { page: 'my-exams', tab: 'Completed' } },
  { g: 'My Exams', label: '13 · My Exams – expired', r: { page: 'my-exams', tab: 'Expired' } },
  { g: 'My Exams', label: 'My Exams – no purchases', r: { page: 'my-exams' }, p: 'farah' },
  { g: 'My Exams', label: '14 · Exam details', r: { page: 'exam', id: 'ENT-30418' } },
  { g: 'My Exams', label: 'Exam details – expired access', r: { page: 'exam', id: 'ENT-30107' } },
  { g: 'My Exams', label: '15 · Pre-exam instructions (retake)', r: { page: 'instructions', id: 'ENT-30418' } },
  { g: 'My Exams', label: 'Pre-exam – scheduled window', r: { page: 'instructions', id: 'ENT-30642' } },
  { g: 'My Exams', label: 'Pre-exam – continue attempt', r: { page: 'instructions', id: 'ENT-30533' } },
  { g: 'My Exams', label: 'Pre-exam – expired (blocked)', r: { page: 'instructions', id: 'ENT-30107' } },
  { g: 'My Exams', label: 'Permission denied – not your exam', r: { page: 'instructions', id: 'ENT-99999' } },
  { g: 'Learning', label: '16 · My Learning', r: { page: 'learning' } },
  { g: 'Learning', label: 'My Learning – no history', r: { page: 'learning' }, p: 'farah' },
  { g: 'Learning', label: '17 · Planner dashboard', r: { page: 'planner' } },
  { g: 'Learning', label: 'Planner – no study plan', r: { page: 'planner' }, p: 'farah' },
  { g: 'Learning', label: '18 · Calendar – month', r: { page: 'calendar', tab: 'month' } },
  { g: 'Learning', label: '19 · Calendar – week', r: { page: 'calendar', tab: 'week' } },
  { g: 'Learning', label: 'Calendar – day', r: { page: 'calendar', tab: 'day' } },
  { g: 'Learning', label: '20 · Create session', r: { page: 'session-new' } },
  { g: 'Learning', label: '21 · Session details', r: { page: 'session', id: 'SS-504' } },
  { g: 'Learning', label: 'Edit session', r: { page: 'session-edit', id: 'SS-504' } },
  { g: 'Learning', label: '22 · Study goals', r: { page: 'goals' } },
  { g: 'Learning', label: 'Study goals – none set', r: { page: 'goals' }, fx: 'no-goal' },
  { g: 'Performance', label: '23 · Performance', r: { page: 'performance' } },
  { g: 'Performance', label: '24 · Domain performance', r: { page: 'performance', tab: 'domains' } },
  { g: 'Performance', label: '25 · Attempt analysis', r: { page: 'performance', tab: 'attempts' } },
  { g: 'Performance', label: 'Performance – no data', r: { page: 'performance' }, p: 'farah' },
  { g: 'Results', label: '26 · Results list', r: { page: 'results' } },
  { g: 'Results', label: '27 · Result details', r: { page: 'result', id: 'ATT-71877' } },
  { g: 'Results', label: '28 · Domain results', r: { page: 'result', id: 'ATT-71877', tab: 'domains' } },
  { g: 'Results', label: '29 · Question review', r: { page: 'result', id: 'ATT-71877', tab: 'review' } },
  { g: 'Results', label: 'Question review – locked by vendor policy', r: { page: 'result', id: 'ATT-71950', tab: 'review' } },
  { g: 'Results', label: 'Question review – access expired', r: { page: 'result', id: 'ATT-70655', tab: 'review' } },
  { g: 'Results', label: 'Result – practice question set', r: { page: 'result', id: 'ATT-72104' } },
  { g: 'Results', label: '30 · Readiness report', r: { page: 'readiness', id: 'ENT-30418' } },
  { g: 'Results', label: 'Results – none yet', r: { page: 'results' }, p: 'farah' },
  { g: 'Purchases & billing', label: '31 · Purchase history', r: { page: 'purchases' } },
  { g: 'Purchases & billing', label: '32 · Purchase details', r: { page: 'purchase', id: 'ORD-C-612131' } },
  { g: 'Purchases & billing', label: 'Purchase – refunded order', r: { page: 'purchase', id: 'ORD-C-608220' } },
  { g: 'Purchases & billing', label: '33 · Invoice preview', r: { page: 'invoice', id: 'INV-C-2026-0412' } },
  { g: 'Purchases & billing', label: '34 · Subscription & Billing', r: { page: 'billing' } },
  { g: 'Purchases & billing', label: 'Subscription – free plan', r: { page: 'billing' }, p: 'farah' },
  { g: 'Purchases & billing', label: 'Purchase history – none', r: { page: 'purchases' }, p: 'farah' },
  { g: 'Account', label: '35 · My Profile', r: { page: 'profile' } },
  { g: 'Account', label: '36 · Certification goals', r: { page: 'cert-goals' } },
  { g: 'Account', label: '37 · Preferences', r: { page: 'preferences' } },
  { g: 'Account', label: '38 · Notifications', r: { page: 'notifications' } },
  { g: 'Account', label: '39 · Security', r: { page: 'security' } },
  { g: 'Account', label: '40 · Help & Support', r: { page: 'help' } },
  { g: 'Account', label: 'Help – contact support form', r: { page: 'help', tab: 'contact' } },
  { g: 'Account', label: 'Help – ticket history', r: { page: 'help', tab: 'tickets' } },
  { g: 'Workspaces', label: 'Switch to vendor workspace', r: { page: 'workspace', id: 'ORG-2001' } },
  { g: 'Workspaces', label: 'Become a Vendor (candidate-only account)', r: { page: 'become-vendor' }, p: 'farah' },
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const NOTIFS: Record<CandidateId, Notif[]> = {
  amara: [
    { id: 1, icon: 'calendar', tone: 'text-info', title: 'Scheduled mock: AML Specialist on 22 Dec, 09:00–21:00', time: '1 h ago', unread: true },
    { id: 2, icon: 'alert', tone: 'text-warning', title: 'Management Accountant access ends 03 Jan — 1 attempt left', time: 'Yesterday', unread: true },
    { id: 3, icon: 'help', tone: 'text-info', title: 'Support replied to SUP-49702', time: 'Today', unread: true },
    { id: 4, icon: 'check-circle', tone: 'text-success', title: 'Purchase confirmed: AML Specialist – Practice Exam', time: '5 days ago', unread: false },
  ],
  farah: [{ id: 1, icon: 'sparkle', tone: 'text-info', title: 'Welcome to VCS — find your first mock exam', time: 'Yesterday', unread: true }],
};
const profileOf = (c: CandidateId): Profile => { const x = CANDIDATES[c]; return { first: x.user.first, last: x.user.last, display: x.display, email: x.user.email, phone: x.phone, country: x.user.country, tz: x.tz, lang: 'English', title: x.title, org: x.org, industry: x.industry, level: x.level, interests: x.interests, photo: false }; };
const PREFS0 = (c: CandidateId): Prefs => ({ lang: 'English', currency: 'USD', tz: CANDIDATES[c].tz, dateFmt: 'DD MMM YYYY', theme: 'Light', reduceMotion: false, largeText: false, highContrast: false, captions: true });
const LABEL: Record<string, string> = { dashboard: 'Dashboard', explore: 'Explore Exams', search: 'Search results', product: 'Exam details', wishlist: 'Wishlist', 'my-exams': 'My Exams', exam: 'Exam details', instructions: 'Instructions', learning: 'My Learning', planner: 'Study Planner', calendar: 'Calendar', session: 'Session', 'session-new': 'New session', 'session-edit': 'Edit session', goals: 'Study goals', performance: 'Performance', results: 'Results & Reports', result: 'Result', readiness: 'Readiness report', purchases: 'Purchase History', purchase: 'Order', invoice: 'Invoice', billing: 'Subscription & Billing', profile: 'My Profile', 'cert-goals': 'Certification goals', preferences: 'Preferences', notifications: 'Notifications', security: 'Security', help: 'Help & Support', workspace: 'Switch workspace', 'workspace-done': 'Vendor workspace', 'become-vendor': 'Become a Vendor' };
const PARENT: Record<string, string> = { search: 'explore', product: 'explore', wishlist: 'explore', exam: 'my-exams', instructions: 'my-exams', calendar: 'planner', session: 'planner', 'session-new': 'planner', 'session-edit': 'planner', goals: 'planner', result: 'results', readiness: 'results', purchase: 'purchases', invoice: 'purchases', 'cert-goals': 'profile' };

export const GeneratedComponent = () => {
  const [cid, setCid] = useState<CandidateId>('amara');
  const [route, setRoute] = useState<CRoute>({ page: 'dashboard' });
  const [dataMode, setDataMode] = useState<DataMode>('ready');
  const [jump, setJump] = useState('');
  const [ents, setEnts] = useState<Entitlement[]>(ENTITLEMENTS0.amara);
  const [orders, setOrders] = useState<Order[]>(ORDERS0.amara);
  const [wish, setWish] = useState(WISHLIST0.amara);
  const [sessions, setSessions] = useState<Session[]>(SESSIONS0.amara);
  const [goal, setGoal] = useState<Goal | null>(GOAL0.amara);
  const [certGoals, setCertGoals] = useState(CERT_GOALS0.amara);
  const [profile, setProfile] = useState<Profile>(profileOf('amara'));
  const [prefs, setPrefs] = useState<Prefs>(PREFS0('amara'));
  const [notif, setNotif] = useState(NOTIF_PREFS0);
  const [tickets, setTickets] = useState<Ticket[]>(TICKETS0.amara);
  const [plan, setPlan] = useState<PlanId>(CANDIDATES.amara.plan);
  const [nonce, setNonce] = useState(0);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const go = (r: CRoute) => { setRoute(r); setJump(''); top.current?.scrollIntoView({ block: 'start' }); };
  const load = (c: CandidateId, fx?: Fx) => {
    setCid(c); setEnts(fx === 'window-open' ? ENTITLEMENTS0[c].map((e) => (e.scheduled ? { ...e, scheduled: { date: '2026-12-18', from: '09:00', to: '21:00' } } : e)) : ENTITLEMENTS0[c]);
    setOrders(ORDERS0[c]); setWish(WISHLIST0[c]); setSessions(SESSIONS0[c]); setGoal(fx === 'no-goal' ? null : GOAL0[c]); setCertGoals(CERT_GOALS0[c]);
    setProfile(profileOf(c)); setPrefs(PREFS0(c)); setNotif(NOTIF_PREFS0); setTickets(TICKETS0[c]); setPlan(CANDIDATES[c].plan);
  };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    load(j.p ?? 'amara', j.fx); setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); setNonce((n) => n + 1); top.current?.scrollIntoView({ block: 'start' });
  };
  const switchCand = (c: CandidateId) => { load(c); setDataMode('ready'); go({ page: 'dashboard' }); setNonce((n) => n + 1); };
  const reset = () => { switchCand('amara'); };
  const ctx: CpCtxT = { cid, route, go, toast: push, dataMode, ents, setEnts, orders, setOrders, wish, setWish, sessions, setSessions, goal, setGoal, certGoals, setCertGoals, profile, setProfile, prefs, setPrefs, notif, setNotif, tickets, setTickets, plan, setPlan, subUsed: 1, workspace: 'candidate', setWorkspace: () => undefined };
  const r = route;
  const crumbs = useMemo(() => {
    const root = { label: 'Candidate workspace', onClick: () => go({ page: 'dashboard' }) };
    if (r.page === 'dashboard') return [root, { label: 'Dashboard' }];
    const parent = PARENT[r.page];
    const detail = r.page === 'product' ? productOf(r.id ?? '')?.title : r.page === 'exam' || r.page === 'instructions' ? ents.find((e) => e.id === r.id) && productOf(ents.find((e) => e.id === r.id)!.productId).title : r.page === 'result' ? (findAttempt(ents, r.id) ? `Attempt ${findAttempt(ents, r.id)!.a.n}` : r.id) : r.page === 'purchase' || r.page === 'invoice' ? r.id : undefined;
    return [root, ...(parent ? [{ label: LABEL[parent], onClick: () => go({ page: parent }) }] : []), { label: detail ? (r.page === 'instructions' ? `${detail} · Instructions` : detail) : LABEL[r.page] ?? r.page }];
  }, [r, ents]);
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${r.page}-${r.id ?? ''}-${r.tab ?? ''}-${r.q ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${cid}-${dataMode}-${nonce}`;
  const P = r.page;
  return (
    <CpCtx.Provider value={ctx}>
      <div ref={top} className="flex h-screen min-h-[600px] w-full flex-col overflow-hidden bg-app text-ink" style={{ fontFamily: 'var(--font-body)' }}>
        <div className="bg-brand-dark text-white">
          <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">
            <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="grad-cap" size={13} /><span className="hidden sm:inline">VCS Candidate Portal prototype</span><span className="sm:hidden">Prototype</span></span>
            <span className="hidden text-white/70 2xl:inline">Milestone 12 · sample data · nothing is charged, sent or started</span>
            <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
              <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[140px] sm:max-w-[260px]')}>
                <option value="">Current screen</option>
                {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
              </select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
              <select aria-label="Signed-in person" value={cid} onChange={(e) => switchCand(e.target.value as CandidateId)} className={cx(sel, 'max-w-[120px] sm:max-w-[260px]')}>
                <option value="amara">Amara Okafor · candidate + vendor member</option><option value="farah">Farah Siddiqui · new candidate only</option>
              </select></label>
            <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Data</span>
              <select aria-label="Simulated data state" value={dataMode} onChange={(e) => setDataMode(e.target.value as DataMode)} className={sel}><option value="ready">Sample data</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option></select></label>
            <button onClick={reset} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button>
          </div>
        </div>
        <CandidateShell crumbs={crumbs} notifs={NOTIFS[cid]}>
          <div key={keyOf}>
            {P === 'dashboard' && <Dashboard />}
            {(P === 'explore' || P === 'search') && <Explore />}
            {P === 'product' && <ProductDetails id={r.id} />}
            {P === 'wishlist' && <Wishlist />}
            {P === 'my-exams' && <MyExams />}
            {P === 'exam' && <ExamDetails id={r.id} />}
            {P === 'instructions' && <PreExam id={r.id} />}
            {P === 'learning' && <MyLearning />}
            {P === 'planner' && <PlannerDashboard />}
            {P === 'calendar' && <Calendar />}
            {P === 'session-new' && <SessionForm />}
            {P === 'session-edit' && <SessionForm id={r.id} />}
            {P === 'session' && <SessionDetails id={r.id} />}
            {P === 'goals' && <StudyGoals />}
            {P === 'performance' && <Performance />}
            {P === 'results' && <ResultsList />}
            {P === 'result' && <ResultDetails id={r.id} />}
            {P === 'readiness' && <ReadinessReport id={r.id} />}
            {P === 'purchases' && <PurchaseHistory />}
            {P === 'purchase' && <PurchaseDetails id={r.id} />}
            {P === 'invoice' && <InvoicePreview id={r.id} />}
            {P === 'billing' && <SubscriptionBilling />}
            {P === 'profile' && <MyProfile />}
            {P === 'cert-goals' && <CertGoals />}
            {P === 'preferences' && <Preferences />}
            {P === 'notifications' && <NotificationSettings />}
            {P === 'security' && <Security />}
            {P === 'help' && <HelpSupport />}
            {P === 'workspace' && <WorkspaceSwitch id={r.id} />}
            {P === 'workspace-done' && <WorkspaceDone id={r.id} />}
            {P === 'become-vendor' && <BecomeVendor />}
          </div>
        </CandidateShell>
        <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
      </div>
    </CpCtx.Provider>
  );
};
