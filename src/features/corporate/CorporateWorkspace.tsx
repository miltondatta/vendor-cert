/* VCS · Corporate workspace.
   Reached only after a real Keycloak sign-in with a Corporate role (see src/app/App.tsx). A
   Corporate's employee members switch to their own Candidate workspace with the same account;
   an exam assigned by their organization appears there once, marked as assigned by it. Business
   data (members, purchases, assignments, campaigns…) is still sample data held in browser
   storage, not the backend's — see src/app/App.tsx's own header comment. Nothing here is sent,
   charged or stored for real, because none of it is real anywhere yet. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import type { Notif } from '@/layouts/AppShell';
import { CANDIDATES, NOTIF_PREFS0, type Entitlement, type Order, type PlanId, type Session as StudySession, type Ticket } from '@/data/domain/candidate';
import { CandidateShell, CpCtx, type CRoute, type CpCtxT, type Prefs, type Profile } from '@/features/candidate/portal/kit';
import { Dashboard as CDashboard, Explore, ProductDetails } from '@/features/candidate/portal/home';
import { ExamDetails, MyExams, PreExam } from '@/features/candidate/portal/exams';
import { Performance, ReadinessReport, ResultDetails, ResultsList } from '@/features/candidate/portal/results';
import { MyProfile } from '@/features/candidate/portal/account';
import { PROFILES, profileByEnt } from '@/data/domain/examProfiles';
import { ExCtx, type Session } from '@/features/examination/engine';
import { ExamStart, ResumeScreen, type ResumeReason } from '@/features/examination/start';
import { ExamRoom } from '@/features/examination/room';
import { ExamDone } from '@/features/examination/finish';
import { ACTS0, AUDIT0, CAMPAIGNS0, DEPTS0, FARAH_ENT, MEMBERS0, NOTIF_SETTINGS0, NOW, ORDERS0, ORG0, TODAY, addDays, buildInventory, nameOf, productOf, type Act, type Assignment, type Audit, type Campaign, type COrder, type Dept, type Member, type OrgInfo, type Unit } from '@/data/domain/corporate';
import { CoCtx, CorpShell, PERSONAS, type CartLine, type CoCtxT, type DataMode, type KRoute, type PersonaId } from '@/features/corporate/portal/kit';
import { Dashboard, MyAssignments, PendingVerification, Register } from '@/features/corporate/portal/home';
import { DeptDetails, DeptForm, Departments } from '@/features/corporate/portal/people';
import { MembersModule, type MembersView } from '@/features/organization-members/MembersModule';
import { Cart, EntitlementDetails, Entitlements, Finance, InvoicePreview, Market, ProductPage, PurchaseDetails, Purchases } from '@/features/corporate/portal/commerce';
import { AssignWizard, AssignmentDetails, Assignments, BulkAssign, CampaignDetails, CampaignForm, Campaigns, Monitoring } from '@/features/corporate/portal/assign';
import { Analytics, ReportConfig, ReportPreview, Reports } from '@/features/corporate/portal/insight';
import { Settings } from '@/features/corporate/portal/settings';

/* The Milestone 13 exam engine runs Farah's organization-assigned exam with the same published exam profile as the CMA mock. */
if (!PROFILES.some((p) => p.entId === FARAH_ENT)) PROFILES.push({ ...PROFILES.find((p) => p.id === 'cma')!, entId: FARAH_ENT });

const NOTIFS: Notif[] = [];
const LABEL: Record<string, string> = { register: 'Register an organization', dashboard: 'Dashboard', 'my-assignments': 'My assigned exams', employees: 'Employees', employee: 'Employee', 'employee-new': 'Add employee', 'employee-edit': 'Edit employee', import: 'Bulk import', departments: 'Departments', department: 'Department', 'dept-new': 'Department form', roles: 'Roles & Permissions', market: 'Exam Marketplace', product: 'Product', cart: 'Cart', purchases: 'Purchases', purchase: 'Order', entitlements: 'Entitlements', entitlement: 'Entitlement', assignments: 'Assignments', assign: 'Assign exam', 'bulk-assign': 'Bulk assignment', assignment: 'Assignment', campaigns: 'Campaigns', campaign: 'Campaign', 'campaign-new': 'Campaign form', monitoring: 'Exam Monitoring', analytics: 'Analytics', reports: 'Reports', 'report-config': 'Configure report', report: 'Report preview', finance: 'Finance & Billing', invoice: 'Invoice', settings: 'Settings' };
const PARENT: Record<string, string> = { employee: 'employees', 'employee-new': 'employees', 'employee-edit': 'employees', import: 'employees', department: 'departments', 'dept-new': 'departments', product: 'market', cart: 'market', purchase: 'purchases', entitlement: 'entitlements', assign: 'assignments', 'bulk-assign': 'assignments', assignment: 'assignments', campaign: 'campaigns', 'campaign-new': 'campaigns', 'report-config': 'reports', report: 'reports', invoice: 'finance' };

const AMARA_ID = 'USR-10004';
const NEW_ORG: OrgInfo = { ...ORG0, id: 'ORG-2031', name: 'New organization', legal: 'New organization', status: 'New', created: TODAY, initials: 'NO' };
const ownerOf = (o: OrgInfo): Member => ({ id: 'CM-3001', userId: AMARA_ID, first: 'Account', last: 'owner', email: '', empId: '—', deptId: '', title: o.designation || 'Corporate Owner', managerId: null, location: o.country, roleId: 'owner', employment: 'Full-time', status: 'Active', joined: TODAY, invited: TODAY, lastActive: NOW, accountSince: '2025-03-02' });

import { assignmentsFromAttempts, orgEnts, unitsFromAttempts } from '@/features/corporate/sync';
export { assignmentsFromAttempts, orgEnts, unitsFromAttempts };

export type CorporateEmbed = Embed<KRoute, PersonaId> & { openCandidate: (r: CRoute) => void };
export const CorporateHost = ({ embed }: { embed?: CorporateEmbed } = {}) => {
  const inv0 = useMemo(() => buildInventory(), []);
  const [persona0, setPersona0] = useState<PersonaId>('owner');
  const persona = embed ? embed.persona : persona0; const setPersona = embed ? embed.setPersona : setPersona0;
  const [route0, setRoute0] = useState<KRoute>({ page: 'dashboard' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [dataMode] = useKeep<DataMode>('dataMode', 'ready');
  const [org, setOrg] = useKeep<OrgInfo>('org', ORG0);
  const [orgMode, setOrgMode] = useKeep<'harbor' | 'new' | 'pending'>('orgMode', 'harbor');
  const [members, setMembers] = useKeep<Member[]>('members', MEMBERS0);
  const [depts, setDepts] = useKeep<Dept[]>('depts', DEPTS0);
  const [units, setUnits] = useKeep<Unit[]>('units', inv0.units);
  const [assignments, setAssignments] = useKeep<Assignment[]>('assignments', inv0.assignments);
  const [campaigns, setCampaigns] = useKeep<Campaign[]>('campaigns', CAMPAIGNS0);
  const [orders, setOrders] = useKeep<COrder[]>('orders', ORDERS0);
  const [acts, setActs] = useKeep<Act[]>('acts', ACTS0);
  const [audit, setAudit] = useKeep<Audit[]>('audit', AUDIT0);
  const [notif, setNotif] = useKeep('notif', NOTIF_SETTINGS0);
  const [cart, setCart] = useKeep<CartLine[]>('cart', []);
  // Candidate workspace (Farah's own VCS account)
  const [ws, setWs] = useState<'corporate' | 'candidate'>('corporate');
  const [croute, setCroute] = useState<CRoute>({ page: 'my-exams' });
  const [ents, setEnts] = useKeep<Entitlement[]>('ents', []);
  const [corders, setCorders] = useKeep<Order[]>('corders', []);
  const [wish, setWish] = useKeep<{ productId: string; added: string }[]>('wish', []);
  const [sessions, setSessions] = useKeep<StudySession[]>('sessions', []);
  const [ex, setEx] = useKeep<Record<string, Session>>('ex', {});
  const [cprofile, setCprofile] = useKeep<Profile>('cprofile', () => { const x = CANDIDATES.farah; return { first: x.user.first, last: x.user.last, display: x.display, email: x.user.email, phone: x.phone, country: x.user.country, tz: x.tz, lang: 'English', title: 'Finance Analyst', org: org.name, industry: x.industry, level: x.level, interests: x.interests, photo: false }; });
  const [prefs, setPrefs] = useKeep<Prefs>('prefs', { lang: 'English', currency: 'USD', tz: CANDIDATES.farah.tz, dateFmt: 'DD MMM YYYY', theme: 'Light', reduceMotion: false, largeText: false, highContrast: false, captions: true });
  const [cnotif, setCnotif] = useKeep('cnotif', NOTIF_PREFS0);
  const [tickets, setTickets] = useKeep<Ticket[]>('tickets', []);
  const [plan, setPlan] = useKeep<PlanId>('plan', 'free');
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);

  const pdef = PERSONAS.find((p) => p.id === persona)!;
  const me = pdef.memberId ? members.find((m) => m.id === pdef.memberId) ?? null : members.find((m) => m.userId === AMARA_ID) ?? null;
  const go = (r: KRoute) => { setRoute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const log: CoCtxT['log'] = (a, au) => {
    const actor = me ? nameOf(me) : '';
    setActs((xs) => [{ ...a, id: `A-${Date.now()}-${xs.length}`, at: NOW, actor }, ...xs]);
    if (au) setAudit((xs) => [{ id: `AU-${9930 + xs.length}`, at: NOW, actor, action: au.action, target: au.target, result: 'Success', ip: '145.53.x.x' }, ...xs]);
  };
  const resetAll = () => { const i = buildInventory(); setOrg(ORG0); setOrgMode('harbor'); setMembers(MEMBERS0); setDepts(DEPTS0); setUnits(i.units); setAssignments(i.assignments); setCampaigns(CAMPAIGNS0); setOrders(ORDERS0); setActs(ACTS0); setAudit(AUDIT0); setNotif(NOTIF_SETTINGS0); setCart([]); setEnts([]); setEx({}); setWs('corporate'); return i; };
  const createOrg = (o: OrgInfo, verified: boolean) => { setOrg(o); setOrgMode(verified ? 'new' : 'pending'); setMembers([ownerOf(o)]); setDepts([]); setUnits([]); setAssignments([]); setCampaigns([]); setOrders([]); setActs([{ id: 'A-NEW', at: NOW, actor: 'Account owner', text: `registered ${o.name}`, icon: 'building', tone: 'brand', kind: 'other' }]); setAudit([{ id: 'AU-1', at: NOW, actor: 'Account owner', action: 'Registered organization', target: `${o.name} (${o.id})`, result: 'Success', ip: '102.89.x.x' }]); setCart([]); setPersona('amara'); go({ page: 'dashboard' }); };
  const activate = () => { setOrg((o) => ({ ...o, status: 'New' })); setOrgMode('new'); push({ tone: 'success', title: 'Organization verified', body: 'The workspace is active. No verification service was called.' }); };
  // When someone other than Amara opens the workspace while it still holds her sample
  // registration (she is its only member), restore Harbor Logistics as the default org.
  useEffect(() => { if (embed && persona !== 'amara' && orgMode !== 'harbor') resetAll(); }, [embed, persona, orgMode]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- workspace switch: corporate ⇄ Farah's own Candidate workspace ---- */
  const toCandidate = (r: CRoute = { page: 'my-exams' }) => {
    if (persona !== 'employee') { push({ tone: 'info', title: 'Candidate workspace', body: 'Only the Employee role switches to its own Candidate workspace.' }); return; }
    if (embed) { embed.openCandidate(r); return; }
    setEnts((prev) => orgEnts(assignments, org.name, prev)); setCroute(r); setWs('candidate'); top.current?.scrollIntoView({ block: 'start' });
  };
  const toCorporate = () => {
    // Attempt status flows back to the organization's assignment record (linked by entitlement id, never copied).
    setAssignments((as) => assignmentsFromAttempts(as, ents));
    setUnits((us) => unitsFromAttempts(us, assignments, ents));
    setWs('corporate'); go({ page: 'dashboard' });
  };

  const ctx: CoCtxT = { persona, me, route, go, toast: push, dataMode, org, setOrg, members, setMembers, depts, setDepts, units, setUnits, assignments, setAssignments, campaigns, setCampaigns, orders, setOrders, acts, log, audit, notif, setNotif, cart, setCart, toCandidate: () => toCandidate(), orgMode, createOrg, activate };
  const cgo = (r: CRoute) => { setCroute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const cpCtx: CpCtxT = { cid: 'farah', route: croute, go: cgo, toast: push, dataMode: 'ready', ents, setEnts, orders: corders, setOrders: setCorders, wish, setWish, sessions, setSessions, goal: null, setGoal: () => undefined, certGoals: { certs: [], date: '', academies: [], priorities: '', career: '' }, setCertGoals: () => undefined, profile: cprofile, setProfile: setCprofile, prefs, setPrefs, notif: cnotif, setNotif: setCnotif, tickets, setTickets, plan, setPlan, subUsed: 0, workspace: 'candidate', setWorkspace: () => undefined, extraWorkspaces: [{ label: `Corporate workspace · ${org.name}`, onSelect: toCorporate }] };
  const exCtx = { sessions: ex, setS: (id: string, f: (s: Session) => Session) => setEx((m) => (m[id] ? { ...m, [id]: f(m[id]) } : m)), putS: (s: Session) => setEx((m) => ({ ...m, [s.entId]: s })) };

  const r = route; const P = me ? r.page : 'register';
  const crumbs = useMemo(() => {
    const root = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    if (P === 'dashboard') return [root, { label: 'Dashboard' }];
    const parent = PARENT[P];
    const detail = P === 'product' ? productOf(r.id ?? '')?.title : P === 'department' ? depts.find((d) => d.id === r.id)?.name : ['purchase', 'entitlement', 'assignment', 'invoice'].includes(P) ? r.id : P === 'campaign' ? campaigns.find((c) => c.id === r.id)?.name : undefined;
    return [root, ...(parent ? [{ label: LABEL[parent], onClick: () => go({ page: parent }) }] : []), { label: detail ?? LABEL[P] ?? P }];
  }, [r, org, depts, campaigns]); // eslint-disable-line react-hooks/exhaustive-deps
  const keyOf = `${P}-${r.id ?? ''}-${r.tab ?? ''}-${r.dialog ?? ''}-${P === 'assign' || P === 'import' ? '' : JSON.stringify(r.filter ?? {})}-${persona}-${dataMode}`;
  const cP = croute.page; const focused = ws === 'candidate' && (cP === 'take' || cP === 'exam-done');
  const ckey = `${cP}-${croute.id ?? ''}-${croute.tab ?? ''}-${croute.dialog ?? ''}`;
  const ccrumbs = [{ label: 'Candidate workspace', onClick: () => cgo({ page: 'dashboard' }) }, { label: cP === 'my-exams' ? 'My Exams' : cP === 'instructions' ? 'Exam start' : cP === 'exam' ? 'Exam details' : cP === 'result' ? 'Result' : cP === 'results' ? 'Results & Reports' : cP.charAt(0).toUpperCase() + cP.slice(1) }];

  const page = (() => {
    if (P === 'register') return <Register />;
    switch (P) {
      case 'dashboard': return <Dashboard />;
      case 'my-assignments': return <MyAssignments />;
      case 'pending': return <PendingVerification />;
      case 'employees': case 'import': case 'employee-new': case 'employee-edit': case 'employee': case 'roles':
        return <MembersModule kind="corporate" view={P === 'roles' ? 'roles' : P === 'employee' || P === 'employee-edit' ? 'member' : (r.tab as MembersView | undefined) ?? 'members'} id={r.id} adding={P === 'employee-new' || r.dialog === 'invite-admin'} toast={push}
          go={(view, id) => go(view === 'member' ? { page: 'employee', id } : view === 'roles' ? { page: 'roles' } : { page: 'employees', tab: view === 'members' ? undefined : view })} />;
      case 'departments': return <Departments />;
      case 'dept-new': return <DeptForm id={r.id} />;
      case 'department': return <DeptDetails id={r.id} />;
      case 'market': return <Market />;
      case 'product': return <ProductPage id={r.id} />;
      case 'cart': return <Cart />;
      case 'purchases': return <Purchases />;
      case 'purchase': return <PurchaseDetails id={r.id} />;
      case 'entitlements': return <Entitlements />;
      case 'entitlement': return <EntitlementDetails id={r.id} />;
      case 'assignments': return <Assignments />;
      case 'assign': return <AssignWizard />;
      case 'bulk-assign': return <BulkAssign />;
      case 'assignment': return <AssignmentDetails id={r.id} />;
      case 'campaigns': return <Campaigns />;
      case 'campaign-new': return <CampaignForm id={r.id} />;
      case 'campaign': return <CampaignDetails id={r.id} />;
      case 'monitoring': return <Monitoring />;
      case 'analytics': return <Analytics />;
      case 'reports': return <Reports />;
      case 'report-config': return <ReportConfig id={r.id} />;
      case 'report': return <ReportPreview id={r.id} />;
      case 'finance': return <Finance />;
      case 'invoice': return <InvoicePreview id={r.id} />;
      case 'settings': return <Settings />;
      default: return <Dashboard />;
    }
  })();

  return (
    <CoCtx.Provider value={ctx}>
      <CpCtx.Provider value={cpCtx}>
        <ExCtx.Provider value={exCtx}>
          <div ref={top} className={cx('flex w-full flex-col overflow-hidden bg-app text-ink', embed ? 'min-h-0 flex-1' : 'h-screen min-h-[600px]')} style={{ fontFamily: 'var(--font-body)' }}>
            {ws === 'corporate' ? (
              <CorpShell crumbs={crumbs} notifs={P === 'register' ? [] : NOTIFS}><div key={keyOf}>{page}</div></CorpShell>
            ) : focused ? (
              <div key={ckey} className={cx('flex min-h-0 flex-1 flex-col', cP === 'exam-done' && 'overflow-y-auto')}>
                {cP === 'exam-done' && <header className="border-b border-line bg-surface"><div className="flex items-center gap-3 px-4 py-3 md:px-6 lg:px-8"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="badge-check" size={16} /></span><span className="text-[14px] font-semibold">VCS · Exam submission</span><button onClick={() => cgo({ page: 'my-exams' })} className={cx('ms-auto text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>My Exams</button></div></header>}
                {cP === 'take' ? <ExamRoom id={croute.id} /> : <ExamDone id={croute.id} />}
              </div>
            ) : (
              <CandidateShell crumbs={ccrumbs} notifs={[{ id: 1, icon: 'building', tone: 'text-info', title: `${org.name} assigned you Management Accountant – Full Mock`, time: '1 day ago', unread: true }]}>
                <div key={ckey}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 text-[13px]"><span className="flex items-center gap-2"><Icon name="user" size={15} className="text-brand-dark" />Candidate workspace · your own VCS account. {org.name} sees only the exams it assigned you.</span><button onClick={toCorporate} className={cx('font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Back to Corporate workspace</button></div>
                  {cP === 'dashboard' && <CDashboard />}
                  {(cP === 'explore' || cP === 'search') && <Explore />}
                  {cP === 'product' && <ProductDetails id={croute.id} />}
                  {cP === 'my-exams' && <MyExams />}
                  {cP === 'exam' && <ExamDetails id={croute.id} />}
                  {cP === 'instructions' && (profileByEnt(croute.id) ? <ExamStart id={croute.id} /> : <PreExam id={croute.id} />)}
                  {cP === 'exam-resume' && <ResumeScreen entId={croute.id ?? ''} reason={(croute.tab as ResumeReason) ?? 'reopen'} />}
                  {cP === 'performance' && <Performance />}
                  {cP === 'results' && <ResultsList />}
                  {cP === 'result' && <ResultDetails id={croute.id} />}
                  {cP === 'readiness' && <ReadinessReport id={croute.id} />}
                  {cP === 'profile' && <MyProfile />}
                  {!['dashboard', 'explore', 'search', 'product', 'my-exams', 'exam', 'instructions', 'exam-resume', 'performance', 'results', 'result', 'readiness', 'profile'].includes(cP) && <div className="rounded-card border border-line bg-surface p-6"><h1 className="text-[20px] font-semibold">Candidate workspace</h1><p className="mt-2 text-[14px] text-ink-2">This part of the Candidate Portal isn’t repeated in the corporate workspace.</p><button onClick={() => cgo({ page: 'my-exams' })} className={cx('mt-3 font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Go to My Exams</button></div>}
                </div>
              </CandidateShell>
            )}
            <ToastViewport toasts={toasts.slice(-3)} dismiss={dismiss} />
          </div>
        </ExCtx.Provider>
      </CpCtx.Provider>
    </CoCtx.Provider>
  );
};
