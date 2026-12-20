/* VCS · Milestone 14 · Corporate Portal — interactive prototype.
   A corporate workspace inside the existing VCS application: Harbor Logistics Group (ORG-2010) manages memberships that point to global VCS
   accounts, buys marketplace exams, assigns entitlements and follows results. The employee persona (Farah Siddiqui) switches to her own
   Candidate workspace (the approved Milestone 12 portal and Milestone 13 exam environment) with the same account; the assigned exam appears
   there once, marked as assigned by her organization. All state is local to the browser; nothing is sent, charged or stored. */
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/icons';
import { useKeep, type Embed } from '@/app/unified/embed';
import { ToastViewport, cx, focusRing, useToasts } from '@/components/ui';
import type { Notif } from '@/layouts/AppShell';
import { CANDIDATES, NOTIF_PREFS0, productOf as cpProduct, scoreOf, type Entitlement, type Order, type PlanId, type Session as StudySession, type Ticket } from '@/data/domain/candidate';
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
import { BulkImport, DeptDetails, DeptForm, Departments, EmployeeDetails, EmployeeForm, Employees, Roles } from '@/features/corporate/portal/people';
import { Cart, EntitlementDetails, Entitlements, Finance, InvoicePreview, Market, ProductPage, PurchaseDetails, Purchases } from '@/features/corporate/portal/commerce';
import { AssignWizard, AssignmentDetails, Assignments, BulkAssign, CampaignDetails, CampaignForm, Campaigns, Monitoring } from '@/features/corporate/portal/assign';
import { Analytics, ReportConfig, ReportPreview, Reports } from '@/features/corporate/portal/insight';
import { Settings } from '@/features/corporate/portal/settings';

/* The Milestone 13 exam engine runs Farah's organization-assigned exam with the same published exam profile as the CMA mock. */
if (!PROFILES.some((p) => p.entId === FARAH_ENT)) PROFILES.push({ ...PROFILES.find((p) => p.id === 'cma')!, entId: FARAH_ENT });

/* ---------------- demonstration fixtures ---------------- */
type Fx = 'register' | 'new' | 'pending' | 'noemp' | 'nopurch' | 'exhausted' | 'noassign';
type J = { g: string; label: string; p?: PersonaId; r: KRoute; fx?: Fx; mode?: DataMode; cand?: CRoute };
const JUMP: J[] = [
  { g: 'Onboarding', label: '1 · Corporate registration (existing VCS account)', p: 'amara', r: { page: 'register' }, fx: 'register' },
  { g: 'Onboarding', label: '2 · Organization details', p: 'amara', r: { page: 'register', step: 1, filter: { demo: '1' } }, fx: 'register' },
  { g: 'Onboarding', label: '3 · Corporate onboarding review', p: 'amara', r: { page: 'register', step: 4, filter: { demo: '1' } }, fx: 'register' },
  { g: 'Onboarding', label: '4 · Pending verification', p: 'amara', r: { page: 'dashboard' }, fx: 'pending' },
  { g: 'Dashboard', label: '5 · Corporate dashboard', r: { page: 'dashboard' } },
  { g: 'Dashboard', label: '6 · Dashboard – new organization', p: 'amara', r: { page: 'dashboard' }, fx: 'new' },
  { g: 'Employees', label: '7 · Employee list', r: { page: 'employees' } },
  { g: 'Employees', label: '8 · Add employee', r: { page: 'employee-new' } },
  { g: 'Employees', label: '9 · Bulk employee import', r: { page: 'import', step: 0 } },
  { g: 'Employees', label: '10 · CSV column mapping', r: { page: 'import', step: 1 } },
  { g: 'Employees', label: '11 · Import validation', r: { page: 'import', step: 2 } },
  { g: 'Employees', label: '12 · Import confirmation (summary follows)', r: { page: 'import', step: 4 } },
  { g: 'Employees', label: '13 · Employee details', r: { page: 'employee', id: 'CM-1004' } },
  { g: 'Employees', label: '14 · Edit employee', r: { page: 'employee-edit', id: 'CM-1013' } },
  { g: 'Employees', label: '15 · Employee assigned exams', r: { page: 'employee', id: 'CM-1006', tab: 'assigned' } },
  { g: 'Employees', label: '16 · Employee results', r: { page: 'employee', id: 'CM-1005', tab: 'results' } },
  { g: 'Employees', label: 'Employee – organization membership', r: { page: 'employee', id: 'CM-1020', tab: 'membership' } },
  { g: 'Employees', label: 'Remove from organization (account kept)', r: { page: 'employee', id: 'CM-1018', dialog: 'remove' } },
  { g: 'Employees', label: 'Last owner protected', r: { page: 'employee', id: 'CM-1001', dialog: 'remove' } },
  { g: 'Departments & roles', label: '17 · Department list', r: { page: 'departments' } },
  { g: 'Departments & roles', label: '18 · Create department', r: { page: 'dept-new' } },
  { g: 'Departments & roles', label: '19 · Department details', r: { page: 'department', id: 'D-OPS' } },
  { g: 'Departments & roles', label: 'Archive blocked by dependencies', r: { page: 'department', id: 'D-FIN', dialog: 'archive' } },
  { g: 'Departments & roles', label: '20 · Roles & permissions', r: { page: 'roles' } },
  { g: 'Departments & roles', label: 'Invite administrator', r: { page: 'roles', dialog: 'invite-admin' } },
  { g: 'Purchasing', label: '21 · Corporate marketplace', p: 'training', r: { page: 'market' } },
  { g: 'Purchasing', label: '22 · Corporate product details', p: 'training', r: { page: 'product', id: 'p-pdp' } },
  { g: 'Purchasing', label: 'Cart & simulated checkout', p: 'training', r: { page: 'cart' } },
  { g: 'Purchasing', label: '23 · Purchase history', r: { page: 'purchases' } },
  { g: 'Purchasing', label: '24 · Purchase details', r: { page: 'purchase', id: 'CO-ORD-7124' } },
  { g: 'Purchasing', label: 'Purchase details – awaiting payment', r: { page: 'purchase', id: 'CO-ORD-7152' } },
  { g: 'Purchasing', label: '25 · Entitlement inventory', r: { page: 'entitlements' } },
  { g: 'Purchasing', label: '26 · Entitlement details', r: { page: 'entitlement', id: 'CE-7124-05' } },
  { g: 'Assignments', label: '27 · Exam assignment dashboard', p: 'training', r: { page: 'assignments' } },
  { g: 'Assignments', label: '28 · Assign exam – select product', p: 'training', r: { page: 'assign', step: 0 } },
  { g: 'Assignments', label: '29 · Assign exam – select employees', p: 'training', r: { page: 'assign', step: 1, filter: { product: 'p-pdp' } } },
  { g: 'Assignments', label: 'Over-assignment blocked (department > balance)', p: 'training', r: { page: 'assign', step: 1, filter: { product: 'p-pdp', dept: 'D-OPS' } } },
  { g: 'Assignments', label: '32 · Bulk assignment', p: 'training', r: { page: 'bulk-assign' } },
  { g: 'Assignments', label: '33 · Assignment history', p: 'training', r: { page: 'assignments', tab: 'history' } },
  { g: 'Assignments', label: '34 · Assignment details (not started)', p: 'training', r: { page: 'assignment', id: 'ASG-5114' } },
  { g: 'Assignments', label: 'Assignment details – in progress (no control)', p: 'training', r: { page: 'assignment', id: 'ASG-5113' } },
  { g: 'Assignments', label: 'Assignment details – completed', p: 'training', r: { page: 'assignment', id: 'ASG-5111' } },
  { g: 'Campaigns & monitoring', label: '35 · Exam campaign dashboard', p: 'training', r: { page: 'campaigns' } },
  { g: 'Campaigns & monitoring', label: '36 · Create campaign', p: 'training', r: { page: 'campaign-new' } },
  { g: 'Campaigns & monitoring', label: '37 · Campaign details – active', p: 'training', r: { page: 'campaign', id: 'CMP-301' } },
  { g: 'Campaigns & monitoring', label: 'Campaign details – completed', p: 'training', r: { page: 'campaign', id: 'CMP-288' } },
  { g: 'Campaigns & monitoring', label: 'Campaign details – planned, no participants', p: 'training', r: { page: 'campaign', id: 'CMP-305' } },
  { g: 'Campaigns & monitoring', label: '38 · Employee exam monitoring', r: { page: 'monitoring' } },
  { g: 'Insights', label: '39 · Corporate analytics', r: { page: 'analytics' } },
  { g: 'Insights', label: '40 · Department performance', r: { page: 'analytics', tab: 'departments' } },
  { g: 'Insights', label: '41 · Certification coverage', r: { page: 'analytics', tab: 'coverage' } },
  { g: 'Insights', label: 'Readiness (aggregated, with disclaimer)', r: { page: 'analytics', tab: 'readiness' } },
  { g: 'Insights', label: '42 · Corporate reports', r: { page: 'reports' } },
  { g: 'Insights', label: '43 · Report configuration', r: { page: 'report-config', id: 'complete' } },
  { g: 'Insights', label: '44 · Report preview', r: { page: 'report', id: 'util' } },
  { g: 'Insights', label: 'Report preview – empty', r: { page: 'report', id: 'complete', filter: { from: '2026-12-19', to: '2026-12-31' } } },
  { g: 'Finance & settings', label: '45 · Corporate finance & billing', p: 'finance', r: { page: 'finance' } },
  { g: 'Finance & settings', label: 'Invoice preview', p: 'finance', r: { page: 'invoice', id: 'INV-HLG-2026-1121' } },
  { g: 'Finance & settings', label: 'Organization settings', r: { page: 'settings' } },
  { g: 'Finance & settings', label: 'Audit log', r: { page: 'settings', tab: 'audit' } },
  { g: 'Employee experience', label: 'Employee – my assigned exams', p: 'employee', r: { page: 'dashboard' } },
  { g: 'Employee experience', label: 'Candidate Portal – assigned exam in My Exams', p: 'employee', r: { page: 'dashboard' }, cand: { page: 'my-exams' } },
  { g: 'Employee experience', label: 'Candidate Portal – exam start (M13)', p: 'employee', r: { page: 'dashboard' }, cand: { page: 'instructions', id: FARAH_ENT } },
  { g: 'States', label: 'No employees yet', r: { page: 'employees' }, fx: 'noemp' },
  { g: 'States', label: 'Pending invitations', r: { page: 'employees', filter: { status: 'Invited' } } },
  { g: 'States', label: 'No purchases', r: { page: 'purchases' }, fx: 'nopurch' },
  { g: 'States', label: 'Entitlements exhausted', p: 'training', r: { page: 'entitlements' }, fx: 'exhausted' },
  { g: 'States', label: 'No assignments', p: 'training', r: { page: 'assignments' }, fx: 'noassign' },
  { g: 'States', label: 'No performance data', r: { page: 'analytics' }, fx: 'noassign' },
  { g: 'States', label: 'Department Manager – own department only', p: 'dept', r: { page: 'employees' } },
  { g: 'States', label: 'Permission denied (Finance Manager → employees)', p: 'finance', r: { page: 'employees' } },
  { g: 'States', label: 'Department Manager – other department denied', p: 'dept', r: { page: 'employee', id: 'CM-1003' } },
  { g: 'States', label: 'Loading', r: { page: 'employees' }, mode: 'loading' },
  { g: 'States', label: 'Error', r: { page: 'employees' }, mode: 'error' },
];
const GROUPS = [...new Set(JUMP.map((j) => j.g))];

const NOTIFS: Notif[] = [
  { id: 1, icon: 'check-circle', tone: 'text-success', title: 'Sofia Rossi completed Project Delivery Professional (71%)', time: '2 h ago', unread: true },
  { id: 2, icon: 'alert', tone: 'text-warning', title: 'Invoice INV-HLG-2026-1209 is due 08 Jan', time: 'Yesterday', unread: true },
  { id: 3, icon: 'mail', tone: 'text-info', title: '3 invitations are still pending', time: '2 days ago', unread: false },
];
const LABEL: Record<string, string> = { register: 'Register an organization', dashboard: 'Dashboard', 'my-assignments': 'My assigned exams', employees: 'Employees', employee: 'Employee', 'employee-new': 'Add employee', 'employee-edit': 'Edit employee', import: 'Bulk import', departments: 'Departments', department: 'Department', 'dept-new': 'Department form', roles: 'Roles & Permissions', market: 'Exam Marketplace', product: 'Product', cart: 'Cart', purchases: 'Purchases', purchase: 'Order', entitlements: 'Entitlements', entitlement: 'Entitlement', assignments: 'Assignments', assign: 'Assign exam', 'bulk-assign': 'Bulk assignment', assignment: 'Assignment', campaigns: 'Campaigns', campaign: 'Campaign', 'campaign-new': 'Campaign form', monitoring: 'Exam Monitoring', analytics: 'Analytics', reports: 'Reports', 'report-config': 'Configure report', report: 'Report preview', finance: 'Finance & Billing', invoice: 'Invoice', settings: 'Settings' };
const PARENT: Record<string, string> = { employee: 'employees', 'employee-new': 'employees', 'employee-edit': 'employees', import: 'employees', department: 'departments', 'dept-new': 'departments', product: 'market', cart: 'market', purchase: 'purchases', entitlement: 'entitlements', assign: 'assignments', 'bulk-assign': 'assignments', assignment: 'assignments', campaign: 'campaigns', 'campaign-new': 'campaigns', 'report-config': 'reports', report: 'reports', invoice: 'finance' };

const AMARA_ID = 'USR-10004';
const NEW_ORG: OrgInfo = { ...ORG0, id: 'ORG-2031', name: 'Lagos Port Services Ltd', legal: 'Lagos Port Services Ltd', country: 'Nigeria', website: 'lagosport.example', email: 'training@lagosport.example', phone: '+234 1 555 0190', size: '250 – 999 employees', address: '14 Wharf Road, Apapa, Lagos', regNo: 'Not provided', taxId: 'Not provided', contact: 'Amara Okafor', designation: 'Head of Learning', status: 'New', created: TODAY, initials: 'LP', logo: false, brandOnCertificates: false, brandInEmails: false };
const ownerOf = (o: OrgInfo): Member => ({ id: 'CM-3001', userId: AMARA_ID, first: 'Amara', last: 'Okafor', email: 'amara.okafor@example.com', empId: '—', deptId: '', title: o.designation || 'Corporate Owner', managerId: null, location: o.country, roleId: 'owner', employment: 'Full-time', status: 'Active', joined: TODAY, invited: TODAY, lastActive: NOW, accountSince: '2025-03-02' });

/** Farah's organization-assigned exams as entitlements in her own Candidate Portal (one entitlement per assignment, never duplicated). */
export const orgEnts = (as: Assignment[], orgName: string, prev: Entitlement[]): Entitlement[] => as.filter((a) => a.memberId === 'CM-1004' && a.entId && (a.status === 'Not started' || a.status === 'In progress' || a.status === 'Completed')).map((a) => {
  const old = prev.find((e) => e.id === a.entId);
  return { id: a.entId!, productId: a.productId, source: 'Organization', org: { name: orgName, assignment: a.id, deadline: a.deadline, instructions: a.instructions || undefined }, purchased: a.assigned, expires: a.accessEnd, version: a.version, attempts: a.attempts, history: old?.history ?? [], lastAccess: old?.lastAccess ?? a.assigned };
});

/** Attempt status flows back to the organization's assignment record (linked by entitlement id, never copied). */
export const assignmentsFromAttempts = (as: Assignment[], ents: Entitlement[]): Assignment[] => as.map((a) => { const e = ents.find((x) => x.id === a.entId); if (!e || a.status === 'Completed') return a; const open = e.history.find((h) => h.status === 'In progress'); const done = [...e.history].reverse().find((h) => h.status === 'Submitted');
      if (done) { const sc = scoreOf(cpProduct(a.productId), done); return sc ? { ...a, status: 'Completed', started: a.started ?? done.started.slice(0, 10), completed: (done.submitted ?? NOW).slice(0, 10), score: Math.round(sc.pct), domains: sc.domains.map((d) => Math.round(d.pct)), attemptId: done.id } : { ...a, status: 'In progress', started: a.started ?? done.started.slice(0, 10), attemptId: done.id }; }
      if (open) return { ...a, status: 'In progress', started: a.started ?? open.started.slice(0, 10), attemptId: open.id }; return a; });
export const unitsFromAttempts = (us: Unit[], assignments: Assignment[], ents: Entitlement[]): Unit[] => us.map((u) => { const a = assignments.find((x) => x.unitId === u.id); const e = a && ents.find((x) => x.id === a.entId); return e && e.history.length && u.status === 'Assigned' ? { ...u, status: 'In use' } : u; });

export type CorporateEmbed = Embed<KRoute, PersonaId> & { openCandidate: (r: CRoute) => void };
export const CorporateHost = ({ embed }: { embed?: CorporateEmbed } = {}) => {
  const inv0 = useMemo(() => buildInventory(), []);
  const [persona0, setPersona0] = useState<PersonaId>('owner');
  const persona = embed ? embed.persona : persona0; const setPersona = embed ? embed.setPersona : setPersona0;
  const [route0, setRoute0] = useState<KRoute>({ page: 'dashboard' });
  const route = embed ? embed.route : route0; const setRoute = embed ? embed.setRoute : setRoute0;
  const [dataMode, setDataMode] = useKeep<DataMode>('dataMode', 'ready');
  const [jump, setJump] = useState('');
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
  const [cart, setCart] = useKeep<CartLine[]>('cart', [{ productId: 'p-aml', qty: 4 }]);
  const [nonce, setNonce] = useState(0);
  // Candidate workspace (Farah's own VCS account)
  const [ws, setWs] = useState<'corporate' | 'candidate'>('corporate');
  const [croute, setCroute] = useState<CRoute>({ page: 'my-exams' });
  const [ents, setEnts] = useKeep<Entitlement[]>('ents', []);
  const [corders, setCorders] = useKeep<Order[]>('corders', []);
  const [wish, setWish] = useKeep<{ productId: string; added: string }[]>('wish', []);
  const [sessions, setSessions] = useKeep<StudySession[]>('sessions', []);
  const [ex, setEx] = useKeep<Record<string, Session>>('ex', {});
  const [cprofile, setCprofile] = useKeep<Profile>('cprofile', () => { const x = CANDIDATES.farah; return { first: x.user.first, last: x.user.last, display: x.display, email: x.user.email, phone: x.phone, country: x.user.country, tz: x.tz, lang: 'English', title: 'Finance Analyst', org: 'Harbor Logistics Group', industry: x.industry, level: x.level, interests: x.interests, photo: false }; });
  const [prefs, setPrefs] = useKeep<Prefs>('prefs', { lang: 'English', currency: 'USD', tz: CANDIDATES.farah.tz, dateFmt: 'DD MMM YYYY', theme: 'Light', reduceMotion: false, largeText: false, highContrast: false, captions: true });
  const [cnotif, setCnotif] = useKeep('cnotif', NOTIF_PREFS0);
  const [tickets, setTickets] = useKeep<Ticket[]>('tickets', []);
  const [plan, setPlan] = useKeep<PlanId>('plan', 'free');
  const { toasts, push, dismiss } = useToasts();
  const top = useRef<HTMLDivElement>(null);

  const pdef = PERSONAS.find((p) => p.id === persona)!;
  const me = pdef.memberId ? members.find((m) => m.id === pdef.memberId) ?? null : members.find((m) => m.userId === AMARA_ID) ?? null;
  const go = (r: KRoute) => { setRoute(r); setJump(''); top.current?.scrollIntoView({ block: 'start' }); };
  const log: CoCtxT['log'] = (a, au) => {
    const actor = me ? nameOf(me) : 'Amara Okafor';
    setActs((xs) => [{ ...a, id: `A-${Date.now()}-${xs.length}`, at: NOW, actor }, ...xs]);
    if (au) setAudit((xs) => [{ id: `AU-${9930 + xs.length}`, at: NOW, actor, action: au.action, target: au.target, result: 'Success', ip: '145.53.x.x' }, ...xs]);
  };
  const resetAll = () => { const i = buildInventory(); setOrg(ORG0); setOrgMode('harbor'); setMembers(MEMBERS0); setDepts(DEPTS0); setUnits(i.units); setAssignments(i.assignments); setCampaigns(CAMPAIGNS0); setOrders(ORDERS0); setActs(ACTS0); setAudit(AUDIT0); setNotif(NOTIF_SETTINGS0); setCart([{ productId: 'p-aml', qty: 4 }]); setEnts([]); setEx({}); setWs('corporate'); return i; };
  const createOrg = (o: OrgInfo, verified: boolean) => { setOrg(o); setOrgMode(verified ? 'new' : 'pending'); setMembers([ownerOf(o)]); setDepts([]); setUnits([]); setAssignments([]); setCampaigns([]); setOrders([]); setActs([{ id: 'A-NEW', at: NOW, actor: 'Amara Okafor', text: `registered ${o.name}`, icon: 'building', tone: 'brand', kind: 'other' }]); setAudit([{ id: 'AU-1', at: NOW, actor: 'Amara Okafor', action: 'Registered organization', target: `${o.name} (${o.id})`, result: 'Success', ip: '102.89.x.x' }]); setCart([]); setPersona('amara'); go({ page: 'dashboard' }); };
  const activate = () => { setOrg((o) => ({ ...o, status: 'New' })); setOrgMode('new'); push({ tone: 'success', title: 'Organization verified (prototype)', body: 'The workspace is active. No verification service was called.' }); };

  /* ---- workspace switch: corporate ⇄ Farah's own Candidate workspace ---- */
  const toCandidate = (r: CRoute = { page: 'my-exams' }) => {
    if (persona !== 'employee') { push({ tone: 'info', title: 'Candidate workspace', body: 'In this prototype the switch is demonstrated with the employee persona, Farah Siddiqui.' }); return; }
    if (embed) { embed.openCandidate(r); return; }
    setEnts((prev) => orgEnts(assignments, org.name, prev)); setCroute(r); setWs('candidate'); top.current?.scrollIntoView({ block: 'start' });
  };
  const toCorporate = () => {
    // Attempt status flows back to the organization's assignment record (linked by entitlement id, never copied).
    setAssignments((as) => assignmentsFromAttempts(as, ents));
    setUnits((us) => unitsFromAttempts(us, assignments, ents));
    setWs('corporate'); go({ page: 'dashboard' });
  };

  const applyFx = (fx: Fx | undefined, i: { units: Unit[]; assignments: Assignment[] }) => {
    if (fx === 'register') { setMembers((ms) => ms); }
    if (fx === 'new') { setOrg(NEW_ORG); setOrgMode('new'); setMembers([ownerOf(NEW_ORG)]); setDepts([]); setUnits([]); setAssignments([]); setCampaigns([]); setOrders([]); setCart([]); setActs([{ id: 'A-NEW', at: NOW, actor: 'Amara Okafor', text: 'registered Lagos Port Services Ltd', icon: 'building', tone: 'brand', kind: 'other' }]); }
    if (fx === 'pending') { const o = { ...NEW_ORG, name: 'Abuja Transit Authority', legal: 'Abuja Transit Authority', type: 'Government Organization', industry: 'Public Sector', initials: 'AT', status: 'Pending verification' as const }; setOrg(o); setOrgMode('pending'); setMembers([ownerOf(o)]); setDepts([]); setUnits([]); setAssignments([]); setCampaigns([]); setOrders([]); setCart([]); }
    if (fx === 'noemp') setMembers(MEMBERS0.filter((m) => m.id === 'CM-1001'));
    if (fx === 'nopurch') { setOrders([]); setUnits([]); setAssignments([]); setCampaigns(CAMPAIGNS0.map((c) => ({ ...c, participants: [] }))); setCart([]); }
    if (fx === 'noassign') { setAssignments([]); setUnits(i.units.map((u) => (u.status === 'Awaiting payment' ? u : { ...u, assignmentId: null, status: u.expires < TODAY ? 'Expired' : 'Available' }))); setCampaigns(CAMPAIGNS0.map((c) => ({ ...c, participants: [] }))); }
    if (fx === 'exhausted') {
      const us = i.units.map((u) => ({ ...u })); const as = [...i.assignments]; const pool = MEMBERS0.filter((m) => m.status !== 'Deactivated');
      us.filter((u) => u.status === 'Available').forEach((u, k) => { const m = pool.find((x) => !as.some((a) => a.memberId === x.id && a.productId === u.productId)); if (!m) return; const id = `ASG-${5600 + k}`; const p = productOf(u.productId);
        as.push({ id, unitId: u.id, memberId: m.id, productId: u.productId, version: u.version, assigned: '2026-12-16', by: 'Lotte Mulder', accessStart: '2026-12-16', accessEnd: addDays('2026-12-16', p.accessDays), deadline: '2027-02-15', attempts: Math.min(2, p.attempts), notify: 'email-app', instructions: '', status: m.status === 'Invited' ? 'Awaiting acceptance' : 'Not started', entId: m.userId ? `ENT-${31800 + k}` : undefined }); u.status = 'Assigned'; u.assignmentId = id; });
      setUnits(us); setAssignments(as);
    }
  };
  const doJump = (label: string) => {
    const j = JUMP.find((x) => x.label === label); if (!j) return;
    const i = resetAll(); applyFx(j.fx, i); setPersona(j.p ?? 'owner'); setDataMode(j.mode ?? 'ready'); setRoute(j.r); setJump(label); setNonce((n) => n + 1);
    if (j.cand && embed) { embed.openCandidate(j.cand); return; }
    if (j.cand) { setEnts(orgEnts(i.assignments, ORG0.name, [])); setCroute(j.cand); setWs('candidate'); }
  };
  const switchPersona = (p: PersonaId) => { setPersona(p); setWs('corporate'); setDataMode('ready'); if (orgMode !== 'harbor' && p !== 'amara') resetAll(); go({ page: p === 'amara' && orgMode === 'harbor' ? 'register' : 'dashboard' }); setNonce((n) => n + 1); };

  const ctx: CoCtxT = { persona, me, route, go, toast: push, dataMode, org, setOrg, members, setMembers, depts, setDepts, units, setUnits, assignments, setAssignments, campaigns, setCampaigns, orders, setOrders, acts, log, audit, notif, setNotif, cart, setCart, toCandidate: () => toCandidate(), orgMode, createOrg, activate };
  const cgo = (r: CRoute) => { setCroute(r); top.current?.scrollIntoView({ block: 'start' }); };
  const cpCtx: CpCtxT = { cid: 'farah', route: croute, go: cgo, toast: push, dataMode: 'ready', ents, setEnts, orders: corders, setOrders: setCorders, wish, setWish, sessions, setSessions, goal: null, setGoal: () => undefined, certGoals: { certs: [], date: '', vendors: [], priorities: '', career: '' }, setCertGoals: () => undefined, profile: cprofile, setProfile: setCprofile, prefs, setPrefs, notif: cnotif, setNotif: setCnotif, tickets, setTickets, plan, setPlan, subUsed: 0, workspace: 'candidate', setWorkspace: () => undefined, extraWorkspaces: [{ label: `Corporate workspace · ${org.name}`, onSelect: toCorporate }] };
  const exCtx = { sessions: ex, setS: (id: string, f: (s: Session) => Session) => setEx((m) => (m[id] ? { ...m, [id]: f(m[id]) } : m)), putS: (s: Session) => setEx((m) => ({ ...m, [s.entId]: s })) };

  const r = route; const P = me ? r.page : 'register';
  const crumbs = useMemo(() => {
    const root = { label: org.name, onClick: () => go({ page: 'dashboard' }) };
    if (P === 'dashboard') return [root, { label: 'Dashboard' }];
    const parent = PARENT[P];
    const detail = P === 'employee' || P === 'employee-edit' ? (members.find((m) => m.id === r.id) ? nameOf(members.find((m) => m.id === r.id)!) : r.id) : P === 'product' ? productOf(r.id ?? '')?.title : P === 'department' ? depts.find((d) => d.id === r.id)?.name : ['purchase', 'entitlement', 'assignment', 'invoice'].includes(P) ? r.id : P === 'campaign' ? campaigns.find((c) => c.id === r.id)?.name : undefined;
    return [root, ...(parent ? [{ label: LABEL[parent], onClick: () => go({ page: parent }) }] : []), { label: detail ?? LABEL[P] ?? P }];
  }, [r, org, members, depts, campaigns]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = 'h-7 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
  const keyOf = `${P}-${r.id ?? ''}-${r.tab ?? ''}-${r.dialog ?? ''}-${P === 'assign' || P === 'import' ? '' : JSON.stringify(r.filter ?? {})}-${persona}-${dataMode}-${nonce}`;
  const cP = croute.page; const focused = ws === 'candidate' && (cP === 'take' || cP === 'exam-done');
  const ckey = `${cP}-${croute.id ?? ''}-${croute.tab ?? ''}-${croute.dialog ?? ''}-${nonce}`;
  const ccrumbs = [{ label: 'Candidate workspace', onClick: () => cgo({ page: 'dashboard' }) }, { label: cP === 'my-exams' ? 'My Exams' : cP === 'instructions' ? 'Exam start' : cP === 'exam' ? 'Exam details' : cP === 'result' ? 'Result' : cP === 'results' ? 'Results & Reports' : cP.charAt(0).toUpperCase() + cP.slice(1) }];

  const page = (() => {
    if (P === 'register') return <Register />;
    switch (P) {
      case 'dashboard': return <Dashboard />;
      case 'my-assignments': return <MyAssignments />;
      case 'pending': return <PendingVerification />;
      case 'employees': return <Employees />;
      case 'employee-new': return <EmployeeForm />;
      case 'employee-edit': return <EmployeeForm id={r.id} />;
      case 'import': return <BulkImport />;
      case 'employee': return <EmployeeDetails id={r.id} />;
      case 'departments': return <Departments />;
      case 'dept-new': return <DeptForm id={r.id} />;
      case 'department': return <DeptDetails id={r.id} />;
      case 'roles': return <Roles />;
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
            {(() => { const bar = (<>
                {!embed && <><span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="briefcase" size={13} /><span className="hidden sm:inline">VCS Corporate Portal prototype</span><span className="sm:hidden">Prototype</span></span>
                <span className="hidden text-white/70 2xl:inline">Milestone 14 · sample data · nothing is sent, charged or stored</span></>}
                <label className="ms-auto flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Jump to</span>
                  <select aria-label="Jump to prototype screen" value={jump} onChange={(e) => doJump(e.target.value)} className={cx(sel, 'max-w-[120px] sm:max-w-[280px]')}>
                    <option value="">Current screen</option>
                    {GROUPS.map((g) => <optgroup key={g} label={g}>{JUMP.filter((j) => j.g === g).map((j) => <option key={j.label} value={j.label}>{j.label}</option>)}</optgroup>)}
                  </select></label>
                {!embed && <>{!focused && <label className="flex items-center gap-1.5"><span className="hidden text-white/70 2xl:inline">Signed in as</span>
                  <select aria-label="Signed-in person and corporate role" value={persona} onChange={(e) => switchPersona(e.target.value as PersonaId)} className={cx(sel, 'max-w-[120px] sm:max-w-[260px]')}>{PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
                <button onClick={() => doJump('5 · Corporate dashboard')} className={cx('rounded-md px-2 py-1 text-white/80 hover:bg-white/10 hover:text-white cursor-pointer', focusRing)}>Reset</button></>}
            </>); return embed ? (embed.tools ? createPortal(<div className="flex flex-wrap items-center gap-2">{bar}</div>, embed.tools) : null) : <div className="bg-brand-dark text-white"><div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-[12px] md:px-6">{bar}</div></div>; })()}
            {ws === 'corporate' ? (
              <CorpShell crumbs={crumbs} notifs={P === 'register' ? [] : NOTIFS}><div key={keyOf}>{page}</div></CorpShell>
            ) : focused ? (
              <div key={ckey} className={cx('flex min-h-0 flex-1 flex-col', cP === 'exam-done' && 'overflow-y-auto')}>
                {cP === 'exam-done' && <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-dark text-white"><Icon name="badge-check" size={16} /></span><span className="text-[14px] font-semibold">VCS · Exam submission</span><button onClick={() => cgo({ page: 'my-exams' })} className={cx('ms-auto text-[13px] font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>My Exams</button></div></header>}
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
                  {!['dashboard', 'explore', 'search', 'product', 'my-exams', 'exam', 'instructions', 'exam-resume', 'performance', 'results', 'result', 'readiness', 'profile'].includes(cP) && <div className="rounded-card border border-line bg-surface p-6"><h1 className="text-[20px] font-semibold">Candidate workspace</h1><p className="mt-2 text-[14px] text-ink-2">This part of the Candidate Portal is unchanged from Milestone 12 and isn’t repeated in the corporate prototype.</p><button onClick={() => cgo({ page: 'my-exams' })} className={cx('mt-3 font-medium text-brand-dark hover:underline cursor-pointer', focusRing)}>Go to My Exams</button></div>}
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
