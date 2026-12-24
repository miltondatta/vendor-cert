/* VCS · Milestone 13 · Examination Environment — interactive prototype.
   Builds on the approved Milestone 12 Candidate Portal (same pages, data and identity). Replaces only the portal's pre-exam route with the
   exam start screen, and adds the distraction-free exam room, interruption/resume, submission, time expiry and evaluation status, handing
   results back to the Milestone 12 result pages. Timer, autosave, network and evaluation are simulated in the browser; nothing is stored. */
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import type { Notif } from '@/layouts/AppShell';
import { CANDIDATES, CERT_GOALS0, ENTITLEMENTS0, GOAL0, NOTIF_PREFS0, NOW, ORDERS0, SESSIONS0, TICKETS0, WISHLIST0, productOf, productOfEnt, type Attempt, type CandidateId, type Entitlement, type Goal, type Order, type PlanId, type Session as StudySession, type Ticket } from '@/data/domain/candidate';
import { CandidateShell, CpCtx, type CRoute, type CpCtxT, type DataMode, type Prefs, type Profile } from '@/features/candidate/portal/kit';
import { Dashboard, Explore, ProductDetails, Wishlist } from '@/features/candidate/portal/home';
import { ExamDetails, MyExams, PreExam } from '@/features/candidate/portal/exams';
import { Calendar, MyLearning, PlannerDashboard, SessionDetails, SessionForm, StudyGoals } from '@/features/candidate/portal/learning';
import { Performance, ReadinessReport, ResultDetails, ResultsList, findAttempt } from '@/features/candidate/portal/results';
import { InvoicePreview, PurchaseDetails, PurchaseHistory, SubscriptionBilling } from '@/features/candidate/portal/billing';
import { BecomeAcademy, CertGoals, HelpSupport, MyProfile, NotificationSettings, Preferences, Security, WorkspaceDone, WorkspaceSwitch } from '@/features/candidate/portal/account';
import { PROFILES, creditOf, profileByEnt, type Resp } from '@/data/domain/examProfiles';
import { ExCtx, newAttemptId, newSession, qsOf, type Session } from '@/features/examination/engine';
import { ExamStart, ResumeScreen, type ResumeReason } from '@/features/examination/start';
import { ExamRoom } from '@/features/examination/room';
import { ExamDone } from '@/features/examination/finish';

/* ---------------- demonstration fixtures ---------------- */
type PId = 'cma' | 'idp' | 'aml';
type Fx = { p: PId; s?: Partial<Session>; fill?: boolean; noSession?: boolean } | { start: 'aml-open' | 'limit' } ;
type J = { g: string; label: string; r: CRoute; fx?: Fx; mode?: DataMode };
const CMA_ANS: Record<number, Resp> = { 1: 1, 2: [0, 2], 3: false, 4: ['variable', ''], 7: { m1: 'r1', m2: 'r2' } };
const cma = (n: number, x: Partial<Session> = {}): Fx => ({ p: 'cma', s: { current: n, visited: [1, 2, 3, 4, 5, 6, 7, 8, n], answers: CMA_ANS, flags: [4], save: 'saved', lastSaved: '2026-12-18T10:41:52', elapsed: 660, remaining: 240 * 60 - 660, ...x } });
const JUMP: J[] = [
  { g: 'Lifecycle', label: 'My Exams (start of the journey)', r: { page: 'my-exams' } },
  { g: 'Lifecycle', label: 'Exam details', r: { page: 'exam', id: 'ENT-30418' } },
  { g: 'Lifecycle', label: '1 · Exam start screen', r: { page: 'instructions', id: 'ENT-30418' } },
  { g: 'Lifecycle', label: '2 · Pre-exam system readiness (section-based exam)', r: { page: 'instructions', id: 'ENT-30642' }, fx: { start: 'aml-open' } },
  { g: 'Lifecycle', label: '3 · Examination confirmation', r: { page: 'instructions', id: 'ENT-30418', dialog: 'confirm' } },
  { g: 'Lifecycle', label: 'Exam start – scheduled, window not open', r: { page: 'instructions', id: 'ENT-30642' } },
  { g: 'Lifecycle', label: 'Exam start – attempt limit reached', r: { page: 'instructions', id: 'ENT-30418' }, fx: { start: 'limit' } },
  { g: 'Question types', label: '4 · Single-choice MCQ', r: { page: 'take', id: 'ENT-30418' }, fx: cma(1) },
  { g: 'Question types', label: '5 · Multiple select', r: { page: 'take', id: 'ENT-30418' }, fx: cma(2) },
  { g: 'Question types', label: '6 · True / False', r: { page: 'take', id: 'ENT-30418' }, fx: cma(3) },
  { g: 'Question types', label: '7 · Fill in the blank (two blanks)', r: { page: 'take', id: 'ENT-30418' }, fx: cma(4) },
  { g: 'Question types', label: '8 · Short answer', r: { page: 'take', id: 'ENT-30533' }, fx: { p: 'idp' } },
  { g: 'Question types', label: '9 · Essay', r: { page: 'take', id: 'ENT-30533' }, fx: { p: 'idp', s: { current: 36, lockedUpTo: 35, visited: [35, 36], answers: { 35: 'Reaction, learning, behaviour and results.', 36: 'I would start with a needs analysis across the three countries, interviewing managers and recent starters to understand what the classroom induction achieves today.' }, save: 'saved', lastSaved: '2026-12-17T20:47:10' } } },
  { g: 'Question types', label: '10 · Scenario-based (linked questions)', r: { page: 'take', id: 'ENT-30418' }, fx: cma(5) },
  { g: 'Question types', label: '11 · Matching', r: { page: 'take', id: 'ENT-30418' }, fx: cma(7) },
  { g: 'Question types', label: '12 · Ordering', r: { page: 'take', id: 'ENT-30418' }, fx: cma(8) },
  { g: 'Question types', label: 'MCQ with image (section-based exam)', r: { page: 'take', id: 'ENT-30642' }, fx: { p: 'aml' } },
  { g: 'Navigation', label: '13 · Question navigation panel', r: { page: 'take', id: 'ENT-30418', dialog: 'nav' }, fx: cma(5) },
  { g: 'Navigation', label: 'Sequential – earlier questions locked', r: { page: 'take', id: 'ENT-30533' }, fx: { p: 'idp', s: { current: 37, lockedUpTo: 36, visited: [35, 36, 37], answers: { 35: 'Reaction, learning, behaviour, results', 36: 'Needs analysis first, then a blended design with short modules, live sessions per time zone, captions, and Kirkpatrick-based evaluation at 30 and 90 days.' } } } },
  { g: 'Navigation', label: 'Section-based – section 1 finished', r: { page: 'take', id: 'ENT-30642' }, fx: { p: 'aml', s: { section: 1, current: 49, visited: [1, 2, 3, 49], answers: { 1: 0, 2: [0, 2], 3: ['higher'] }, breakUsed: true, remaining: 210 * 60 - 1500, elapsed: 1500 } } },
  { g: 'Navigation', label: 'Section transition and break', r: { page: 'take', id: 'ENT-30642', dialog: 'section-end' }, fx: { p: 'aml', s: { current: 48, visited: [1, 2, 3, 48], answers: { 1: 0, 2: [0], 3: ['higher'] } } } },
  { g: 'Navigation', label: 'Break between sections (timer paused)', r: { page: 'take', id: 'ENT-30642' }, fx: { p: 'aml', s: { section: 1, current: 49, visited: [1, 49], onBreak: 562, breakUsed: true } } },
  { g: 'Navigation', label: '14 · Question review panel', r: { page: 'take', id: 'ENT-30418', dialog: 'review' }, fx: cma(8) },
  { g: 'Navigation', label: '15 · Flagged questions view', r: { page: 'take', id: 'ENT-30418', dialog: 'flagged' }, fx: cma(8, { flags: [4, 6, 41] }) },
  { g: 'Navigation', label: '16 · Instructions drawer', r: { page: 'take', id: 'ENT-30418', dialog: 'help' }, fx: cma(2) },
  { g: 'Saving & network', label: '17 · Autosave – saving', r: { page: 'take', id: 'ENT-30418' }, fx: cma(1, { save: 'saving', slow: true, pending: [1] }) },
  { g: 'Saving & network', label: '18 · Autosave – saved', r: { page: 'take', id: 'ENT-30418' }, fx: cma(3) },
  { g: 'Saving & network', label: '19 · Autosave – failed (retry)', r: { page: 'take', id: 'ENT-30418' }, fx: cma(4, { save: 'failed', pending: [4] }) },
  { g: 'Saving & network', label: '20 · Network interruption', r: { page: 'take', id: 'ENT-30418' }, fx: cma(7, { net: 'offline', save: 'offline', pending: [7] }) },
  { g: 'Saving & network', label: '21 · Reconnection – sync fails, then retry', r: { page: 'take', id: 'ENT-30418' }, fx: cma(7, { net: 'offline', save: 'offline', pending: [4, 7], lossSeen: true, syncFail: true }) },
  { g: 'Session', label: '22 · Session interrupted (browser closed)', r: { page: 'exam-resume', id: 'ENT-30418', tab: 'closed' }, fx: cma(8) },
  { g: 'Session', label: 'Page refreshed during the exam', r: { page: 'exam-resume', id: 'ENT-30418', tab: 'refresh' }, fx: cma(8) },
  { g: 'Session', label: 'Network drop ended the session', r: { page: 'exam-resume', id: 'ENT-30418', tab: 'network' }, fx: cma(7, { pending: [7] }) },
  { g: 'Session', label: '23 · Resume examination (reopened from My Exams)', r: { page: 'instructions', id: 'ENT-30533' } },
  { g: 'Session', label: 'Resume unavailable – window ended', r: { page: 'exam-resume', id: 'ENT-30533', tab: 'late' } },
  { g: 'Session', label: '24 · Exit confirmation', r: { page: 'take', id: 'ENT-30418', dialog: 'exit' }, fx: cma(3) },
  { g: 'Session', label: 'Exit not permitted (instructions explain)', r: { page: 'take', id: 'ENT-30642', dialog: 'help' }, fx: { p: 'aml' } },
  { g: 'Timer', label: 'Timer – normal', r: { page: 'take', id: 'ENT-30418' }, fx: cma(1) },
  { g: 'Timer', label: 'Timer – warning (under 10 min)', r: { page: 'take', id: 'ENT-30418' }, fx: cma(2, { remaining: 9 * 60 + 30 }) },
  { g: 'Timer', label: 'Timer – critical (under 2 min)', r: { page: 'take', id: 'ENT-30418' }, fx: cma(2, { remaining: 95 }) },
  { g: 'Timer', label: '28 · Time expired', r: { page: 'take', id: 'ENT-30418' }, fx: cma(2, { remaining: 4 }) },
  { g: 'Submission', label: '25 · Submission summary', r: { page: 'take', id: 'ENT-30418', dialog: 'summary' }, fx: cma(8) },
  { g: 'Submission', label: '26 · Submission confirmation', r: { page: 'take', id: 'ENT-30418', dialog: 'submit' }, fx: cma(8) },
  { g: 'Submission', label: '27 · Submission processing', r: { page: 'exam-done', id: 'ENT-30418' }, fx: { ...cma(100), fill: true, s: { ...(cma(100) as { s: Partial<Session> }).s, status: 'submitted', stage: 'processing', submittedAt: '2026-12-18T13:52:10' } } },
  { g: 'Evaluation', label: '29 · Evaluation – automatic in progress', r: { page: 'exam-done', id: 'ENT-30418' }, fx: { p: 'cma', fill: true, s: { status: 'submitted', stage: 'auto', submittedAt: '2026-12-18T13:52:10', remaining: 1300 } } },
  { g: 'Evaluation', label: 'Evaluation – manual review pending (essay)', r: { page: 'exam-done', id: 'ENT-30533' }, fx: { p: 'idp', fill: true, s: { status: 'submitted', stage: 'manual', submittedAt: '2026-12-18T11:12:40', remaining: 600 } } },
  { g: 'Evaluation', label: 'Evaluation – failed, requires review', r: { page: 'exam-done', id: 'ENT-30418' }, fx: { p: 'cma', fill: true, s: { status: 'submitted', stage: 'failed', stageFail: true, submittedAt: '2026-12-18T13:52:10', remaining: 1300 } } },
  { g: 'Evaluation', label: '30 · Evaluation completed – result hand-off', r: { page: 'exam-done', id: 'ENT-30418' }, fx: { p: 'cma', fill: true, s: { status: 'submitted', stage: 'completed', submittedAt: '2026-12-18T13:52:10', remaining: 1300 } } },
  { g: 'Evaluation', label: 'Result page', r: { page: 'result', id: 'ATT-73103' }, fx: { p: 'cma', fill: true, s: { status: 'submitted', stage: 'completed', submittedAt: '2026-12-18T13:52:10', remaining: 1300 } } },
  { g: 'Portal', label: 'Dashboard', r: { page: 'dashboard' } },
  { g: 'Portal', label: 'Results & Reports', r: { page: 'results' } },
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];
const SIMS: [string, string][] = [['net-off', 'Lose connection'], ['net-on', 'Restore connection'], ['fail-next', 'Make the next save fail'], ['sync-fail', 'Make the next sync fail'], ['slow', 'Slow saves (9 s)'], ['close', 'Close the browser'], ['refresh', 'Refresh the page'], ['t-9m', 'Set 9:30 left'], ['t-90', 'Set 1:30 left'], ['t-5', 'Set 0:05 left'], ['fill', 'Answer remaining sample items']];
/** Prototype helper: answers unanswered sample items (≈72% matching the key) so a submitted demo attempt has a realistic score. */
function fillSample(s: Session): Session {
  const answers = { ...s.answers }; const pr = PROFILES.find((p) => p.id === s.profileId)!;
  qsOf(s).forEach((q) => { if (pr.prior && q.n <= pr.prior.upTo) return; if (answers[q.n] != null || q.type !== 'mcq' || !q.placeholder) return; if ((q.n * 13) % 100 < 6) return; const k = q.key as number; answers[q.n] = (q.n * 37) % 100 < 72 ? k : (k + 1) % 4; });
  if (pr.id === 'cma') Object.assign(answers, { 1: 1, 2: [0, 2], 3: false, 4: ['variable', 'fixed'], 5: 1, 6: 1, 7: { m1: 'r1', m2: 'r2', m3: 'r3', m4: 'r4' }, 8: ['o2', 'o1', 'o3', 'o4'], 41: 1, 76: 1 });
  if (pr.id === 'idp') Object.assign(answers, { 35: 'Reaction, learning, behaviour and results.', 36: 'Start with a needs analysis, then design short online modules with live sessions per time zone, captions and accessible materials, and evaluate with Kirkpatrick levels at 30 and 90 days.', 37: 1, 38: true });
  const n = qsOf(s).length; return { ...s, answers, visited: Array.from({ length: n }, (_, i) => i + 1), current: n, lockedUpTo: pr.policy.navigation === 'linear' ? n - 1 : s.lockedUpTo, section: pr.policy.navigation === 'section' ? 2 : s.section };
}
void creditOf;

const NOTIFS: Record<CandidateId, Notif[]> = {
  amara: [{ id: 1, icon: 'calendar', tone: 'text-info', title: 'Scheduled mock: AML Specialist on 22 Dec, 09:00–21:00', time: '1 h ago', unread: true }, { id: 2, icon: 'alert', tone: 'text-warning', title: 'Management Accountant access ends 03 Jan — 1 attempt left', time: 'Yesterday', unread: true }],
  farah: [{ id: 1, icon: 'sparkle', tone: 'text-info', title: 'Welcome to VCS — find your first mock exam', time: 'Yesterday', unread: true }],
};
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
  const [dataMode, setDataMode] = useKeep<DataMode>('dataMode', 'ready');
  const [jump, setJump] = useState('');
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
  const [nonce, setNonce] = useState(0);
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);
  const go = (r: CRoute) => { setRoute(r); setJump(''); top.current?.scrollIntoView({ block: 'start' }); };
  const load = (c: CandidateId) => {
    setCid(c); setEnts(ENTITLEMENTS0[c]); setOrders(ORDERS0[c]); setWish(WISHLIST0[c]); setSessions(SESSIONS0[c]); setGoal(GOAL0[c]); setCertGoals(CERT_GOALS0[c]);
    setProfile(profileOfC(c)); setPrefs(PREFS0(c)); setNotif(NOTIF_PREFS0); setTickets(TICKETS0[c]); setPlan(CANDIDATES[c].plan); setEx({});
  };
  const applyFx = (fx?: Fx) => {
    let es = ENTITLEMENTS0.amara.map((e) => ({ ...e, history: [...e.history] }));
    const sess: Record<string, Session> = {};
    if (fx && 'start' in fx) {
      if (fx.start === 'aml-open') es = es.map((e) => (e.id === 'ENT-30642' ? { ...e, scheduled: { date: '2026-12-18', from: '09:00', to: '21:00' } } : e));
      if (fx.start === 'limit') es = es.map((e) => (e.id === 'ENT-30418' ? { ...e, history: [...e.history, { id: 'ATT-73103', n: 3, started: '2026-12-16T09:00', submitted: '2026-12-16T12:41', minutes: 221, answered: 100, correct: [29, 25, 18], status: 'Submitted' } as Attempt] } : e));
    } else if (fx) {
      const pr = PROFILES.find((p) => p.id === fx.p)!;
      if (fx.p === 'aml') es = es.map((e) => (e.id === pr.entId ? { ...e, scheduled: { date: '2026-12-18', from: '09:00', to: '21:00' } } : e));
      let att: Attempt;
      const e = es.find((x) => x.id === pr.entId)!;
      const open = e.history.find((a) => a.status === 'In progress');
      if (open) att = open; else { att = { id: newAttemptId(es, e.history.length + 1), n: e.history.length + 1, started: NOW, minutes: 0, answered: 0, correct: [], status: 'In progress' }; es = es.map((x) => (x.id === e.id ? { ...x, history: [...x.history, att] } : x)); }
      let s = { ...newSession(pr, e, att), ...(fx.s ?? {}) } as Session;
      if (fx.s?.visited) s.visited = [...new Set(fx.s.visited)];
      if (fx.fill) s = { ...fillSample(s), ...(fx.s ?? {}), answers: fillSample(s).answers, visited: fillSample(s).visited } as Session;
      if (fx.s?.status === 'submitted' && fx.s.stage === 'completed') { /* result already written to the M12 record */ }
      if (!fx.noSession) sess[pr.entId] = s;
    }
    setEnts(es); setEx(sess);
  };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    load('amara'); applyFx(j.fx); setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); setNonce((n) => n + 1);
  };
  const switchCand = (c: CandidateId) => { load(c); setDataMode('ready'); go({ page: 'my-exams' }); setNonce((n) => n + 1); };
  const exCtx = { sessions: ex, setS: (id: string, f: (s: Session) => Session) => setEx((m) => (m[id] ? { ...m, [id]: f(m[id]) } : m)), putS: (s: Session) => setEx((m) => ({ ...m, [s.entId]: s })) };
  const simulate = (k: string) => {
    const id = route.id; if (!id || !ex[id]) return; const S = (f: (s: Session) => Session) => exCtx.setS(id, f);
    if (k === 'net-off') S((s) => ({ ...s, net: 'offline', save: 'offline', lossSeen: false }));
    if (k === 'net-on') S((s) => ({ ...s, net: 'online' }));
    if (k === 'fail-next') { S((s) => ({ ...s, failNext: true })); push({ tone: 'info', title: 'Prototype: the next save will fail' }); }
    if (k === 'sync-fail') { S((s) => ({ ...s, syncFail: true })); push({ tone: 'info', title: 'Prototype: the next sync will fail once' }); }
    if (k === 'slow') S((s) => ({ ...s, slow: !s.slow }));
    if (k === 'close') go({ page: 'exam-resume', id, tab: 'closed' });
    if (k === 'refresh') go({ page: 'exam-resume', id, tab: 'refresh' });
    if (k === 't-9m') S((s) => ({ ...s, remaining: 570 }));
    if (k === 't-90') S((s) => ({ ...s, remaining: 90 }));
    if (k === 't-5') S((s) => ({ ...s, remaining: 5 }));
    if (k === 'fill') { S(fillSample); push({ tone: 'info', title: 'Prototype: sample items answered' }); }
  };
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
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${P}-${r.id ?? ''}-${r.tab ?? ''}-${r.q ?? ''}-${r.dialog ?? ''}-${JSON.stringify(r.filter ?? {})}-${cid}-${dataMode}-${nonce}`;
  const focused = P === 'take' || P === 'exam-done';
  return (
    <CpCtx.Provider value={ctx}>
      <ExCtx.Provider value={exCtx}>
        <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
          {(() => { const bar = (<>
              {!embed && <><span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="clipboard" size={13} /><span className="hidden sm:inline">VCS Examination Environment prototype</span><span className="sm:hidden">Prototype</span></span>
              <span className="hidden text-white/70 2xl:inline">Simulated timer, autosave and evaluation · nothing is stored</span></>}
              {!(embed && cid !== 'amara') && <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
                <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[130px] sm:max-w-[280px]')}>
                  <option value="">Current screen</option>
                  {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
                </select></label>}
              {embed && cid !== 'amara' && <span className="text-white/70">Screen jumps use Amara's sample data</span>}
              {P === 'take' && r.id && ex[r.id] && <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Simulate</span>
                <select aria-label="Simulate an exam event (prototype only)" value="" onChange={(e) => simulate(e.target.value)} className={cx(sel, 'max-w-[110px] sm:max-w-[200px]')}><option value="">Simulate…</option>{SIMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
              {!embed && <>{!focused && <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
                <select aria-label="Signed-in person" value={cid} onChange={(e) => switchCand(e.target.value as CandidateId)} className={cx(sel, 'max-w-[110px] sm:max-w-[240px]')}><option value="amara">Amara Okafor · candidate</option><option value="farah">Farah Siddiqui · new candidate</option></select></label>}
              <button onClick={() => doJump('My Exams (start of the journey)')} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button></>}
          </>); return embed ? (embed.tools ? createPortal(<div className="flex flex-wrap items-center gap-2">{bar}</div>, embed.tools) : null) : <div className="bg-brand-dark text-white"><div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">{bar}</div></div>; })()}
          {focused ? (
            <div key={keyOf} className={cx('flex min-h-0 flex-1 flex-col', P === 'exam-done' && 'overflow-y-auto')}>
              {P === 'exam-done' && <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="badge-check" size={16} /></span><span className="text-[14px] font-semibold">VCS · Exam submission</span><button onClick={() => go({ page: 'my-exams' })} className={cx('ms-auto text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>My Exams</button></div></header>}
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
