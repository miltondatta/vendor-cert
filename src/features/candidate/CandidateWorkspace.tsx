/* VCS · Candidate workspace, including the examination environment.
   Reached only after a real Keycloak sign-in (see src/app/App.tsx). Business data (purchases,
   study sessions, exam attempts, results…) is still sample data held in browser storage, not the
   backend's — see src/app/App.tsx's own header comment. The exam timer, autosave, network
   handling and evaluation are all simulated in the browser; nothing here is stored for real,
   because none of it is real anywhere yet. */
import { useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import type { Notif } from '@/layouts/AppShell';
import { CANDIDATES, CERT_GOALS0, ENTITLEMENTS0, GOAL0, NOTIF_PREFS0, ORDERS0, SESSIONS0, TICKETS0, WISHLIST0, productOf, productOfEnt, type CandidateId, type Entitlement, type Goal, type Order, type PlanId, type Session as StudySession, type Ticket } from '@/data/domain/candidate';
import { CandidateShell, CpCtx, type CRoute, type CpCtxT, type DataMode, type Prefs, type Profile } from '@/features/candidate/portal/kit';
import { Dashboard, Explore, ProductDetails, Wishlist } from '@/features/candidate/portal/home';
import { ExamDetails, MyExams, PreExam } from '@/features/candidate/portal/exams';
import { Calendar, MyLearning, PlannerDashboard, SessionDetails, SessionForm, StudyGoals } from '@/features/candidate/portal/learning';
import { Performance, ReadinessReport, ResultDetails, ResultsList, findAttempt } from '@/features/candidate/portal/results';
import { InvoicePreview, PurchaseDetails, PurchaseHistory, SubscriptionBilling } from '@/features/candidate/portal/billing';
import { BecomeAcademy, CertGoals, HelpSupport, MyProfile, NotificationSettings, Preferences, Security, WorkspaceDone, WorkspaceSwitch } from '@/features/candidate/portal/account';
import { creditOf, profileByEnt } from '@/data/domain/examProfiles';
import { ExCtx, type Session } from '@/features/examination/engine';
import { ExamStart, ResumeScreen, type ResumeReason } from '@/features/examination/start';
import { ExamRoom } from '@/features/examination/room';
import { ExamDone } from '@/features/examination/finish';

void creditOf;

const NOTIFS: Record<CandidateId, Notif[]> = { amara: [], farah: [] };
const profileOfC = (c: CandidateId): Profile => { const x = CANDIDATES[c]; return { first: x.user.first, last: x.user.last, display: x.display, email: x.user.email, phone: x.phone, country: x.user.country, tz: x.tz, lang: 'English', title: x.title, org: x.org, industry: x.industry, level: x.level, interests: x.interests, photo: false }; };
const PREFS0 = (c: CandidateId): Prefs => ({ lang: 'English', currency: 'USD', tz: CANDIDATES[c].tz, dateFmt: 'DD MMM YYYY', theme: 'Light', reduceMotion: false, largeText: false, highContrast: false, captions: true });
const LABEL: Record<string, string> = { dashboard: 'Dashboard', explore: 'Explore Exams', search: 'Search results', product: 'Exam details', wishlist: 'Wishlist', 'my-exams': 'My Exams', exam: 'Exam details', instructions: 'Exam start', learning: 'My Learning', planner: 'Study Planner', calendar: 'Calendar', session: 'Session', 'session-new': 'New session', 'session-edit': 'Edit session', goals: 'Study goals', performance: 'Performance', results: 'Results & Reports', result: 'Result', readiness: 'Readiness report', purchases: 'Purchase History', purchase: 'Order', invoice: 'Invoice', billing: 'Subscription & Billing', profile: 'My Profile', 'cert-goals': 'Certification goals', preferences: 'Preferences', notifications: 'Notifications', security: 'Security', help: 'Help & Support', workspace: 'Switch workspace', 'workspace-done': 'Academy workspace', 'become-academy': 'Register your Academy', 'exam-resume': 'Resume exam' };
const PARENT: Record<string, string> = { search: 'explore', product: 'explore', wishlist: 'explore', exam: 'my-exams', instructions: 'my-exams', 'exam-resume': 'my-exams', calendar: 'planner', session: 'planner', 'session-new': 'planner', 'session-edit': 'planner', goals: 'planner', result: 'results', readiness: 'results', purchase: 'purchases', invoice: 'purchases', 'cert-goals': 'profile' };

export const CandidateHost = ({ embed }: { embed?: Embed<CRoute, CandidateId> } = {}) => {
  const c0: CandidateId = embed ? embed.persona : 'amara';
  const [cid0, setCid0] = useState<CandidateId>(c0);
  const cid = embed ? embed.persona : cid0; const setCid = embed ? embed.setPersona : setCid0;
  const [route0, setRoute0] = useState<CRoute>({ page: 'my-exams' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [dataMode] = useKeep<DataMode>('dataMode', 'ready');
  const [ents, setEnts] = useKeep<Entitlement[]>('ents', ENTITLEMENTS0[c0]);
  const [orders, setOrders] = useKeep<Order[]>('orders', ORDERS0[c0]);
  const [wish, setWish] = useKeep('wish', WISHLIST0[c0]);
  const [sessions, setSessions] = useKeep<StudySession[]>('sessions', SESSIONS0[c0]);
  const [goal, setGoal] = useKeep<Goal | null>('goal', GOAL0[c0]);
  const [certGoals, setCertGoals] = useKeep('certGoals', CERT_GOALS0[c0]);
  const [profile, setProfile] = useKeep<Profile>('profile', profileOfC(c0));
  const [prefs, setPrefs] = useKeep<Prefs>('prefs', PREFS0(c0));
  const [notif, setNotif] = useKeep('notif', NOTIF_PREFS0);
  const [tickets, setTickets] = useKeep<Ticket[]>('tickets', TICKETS0[c0]);
  const [plan, setPlan] = useKeep<PlanId>('plan', CANDIDATES[c0].plan);
  const [ex, setEx] = useKeep<Record<string, Session>>('ex', {});
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const go = (r: CRoute) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const exCtx = { sessions: ex, setS: (id: string, f: (s: Session) => Session) => setEx((m) => (m[id] ? { ...m, [id]: f(m[id]) } : m)), putS: (s: Session) => setEx((m) => ({ ...m, [s.entId]: s })) };
  const ctx: CpCtxT = { cid, route, go, toast: push, dataMode, ents, setEnts, orders, setOrders, wish, setWish, sessions, setSessions, goal, setGoal, certGoals, setCertGoals, profile, setProfile, prefs, setPrefs, notif, setNotif, tickets, setTickets, plan, setPlan, subUsed: 1, workspace: 'candidate', setWorkspace: () => undefined };
  const r = route; const P = r.page;
  const crumbs = useMemo(() => {
    const root = { label: 'Candidate workspace', onClick: () => go({ page: 'dashboard' }) };
    if (P === 'dashboard') return [root, { label: 'Dashboard' }];
    const parent = PARENT[P];
    const ent = ents.find((e) => e.id === r.id);
    const detail = P === 'product' ? productOf(r.id ?? '')?.title : (P === 'exam' || P === 'instructions' || P === 'exam-resume') && ent ? productOfEnt(ent).title : P === 'result' ? (findAttempt(ents, r.id, r.filter?.ent) ? `Attempt ${findAttempt(ents, r.id, r.filter?.ent)!.a.n}` : r.id) : P === 'purchase' || P === 'invoice' ? r.id : undefined;
    return [root, ...(parent ? [{ label: LABEL[parent], onClick: () => go({ page: parent }) }] : []), { label: detail ? (P === 'instructions' ? `${detail} · Exam start` : detail) : LABEL[P] ?? P }];
  }, [r, ents]); // eslint-disable-line react-hooks/exhaustive-deps
  const keyOf = `${P}-${r.id ?? ''}-${r.tab ?? ''}-${r.q ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${cid}-${dataMode}`;
  const focused = P === 'take' || P === 'exam-done';
  return (
    <CpCtx.Provider value={ctx}>
      <ExCtx.Provider value={exCtx}>
        <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
          {focused ? (
            <div key={keyOf} className={cx('flex min-h-0 flex-1 flex-col', P === 'exam-done' && 'overflow-y-auto')}>
              {P === 'exam-done' && <header className="border-b border-line bg-surface"><div className="flex items-center gap-3 px-4 py-3 md:px-6 lg:px-8"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="badge-check" size={16} /></span><span className="text-[14px] font-semibold">VCS · Exam submission</span><button onClick={() => go({ page: 'my-exams' })} className={cx('ms-auto text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>My Exams</button></div></header>}
              {P === 'take' ? <ExamRoom id={r.id} /> : <ExamDone id={r.id} />}
            </div>
          ) : (
            <CandidateShell crumbs={crumbs} notifs={NOTIFS[cid]}>
              <div key={keyOf}>
                {P === 'dashboard' && <Dashboard />}
                {(P === 'explore' || P === 'search') && <Explore />}
                {P === 'product' && <ProductDetails id={r.id} />}
                {P === 'wishlist' && <Wishlist />}
                {P === 'my-exams' && <MyExams />}
                {P === 'exam' && <ExamDetails id={r.id} />}
                {P === 'instructions' && (profileByEnt(r.id) ? <ExamStart id={r.id} /> : <PreExam id={r.id} />)}
                {P === 'exam-resume' && <ResumeScreen entId={r.id ?? ''} reason={(r.tab as ResumeReason) ?? 'reopen'} />}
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
                {P === 'become-academy' && <BecomeAcademy />}
              </div>
            </CandidateShell>
          )}
          <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
        </div>
      </ExCtx.Provider>
    </CpCtx.Provider>
  );
};
