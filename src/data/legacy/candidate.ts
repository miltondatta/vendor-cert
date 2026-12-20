/* VCS · M12 · Candidate Portal — data layer.
   Catalogue: the Milestone 2 public marketplace (PRODUCTS, VENDORS, CERTS, TAXONOMY). Identity: Milestone 7 global users.
   Everything here is fictional sample data for one candidate's own account. No payment, attempt or result is real. */
import { CERTS, PRODUCTS, TAXONOMY, VENDORS, certOf, findPath, productOf, vendorOf, type Product } from '@/data/legacy/marketplace';
import { GLOBAL_USERS, MEMBERS0, ORGS0, type GUser } from '@/data/legacy/vendorIdentity';

export const TODAY = '2026-12-18';
export const NOW = '2026-12-18T10:30';
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso.slice(0, 10)}T00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export const fmtD = (iso?: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
export const fmtDT = (iso?: string | null) => (iso ? `${fmtD(iso)}${iso.length > 10 ? ` · ${iso.slice(11, 16)}` : ''}` : '—');
export const usd = (n: number) => (n === 0 ? 'Free' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n));
export const usd0 = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
export const mins = (m: number) => (m === 0 ? 'Untimed' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

/* ---------------- catalogue helpers ---------------- */
export { CERTS, PRODUCTS, TAXONOMY, VENDORS, certOf, productOf, vendorOf, findPath };
export type { Product };
export const industryOf = (p: Product) => findPath(certOf(p.certId).categoryId)?.[0]?.name ?? '—';
export const categoryOf = (p: Product) => { const t = findPath(certOf(p.certId).categoryId) ?? []; return t[1]?.name ?? t[0]?.name ?? '—'; };
export const subcategoryOf = (p: Product) => { const t = findPath(certOf(p.certId).categoryId) ?? []; return t.length > 2 ? t[t.length - 1].name : '—'; };
/** Section names for products whose Milestone 2 record only has generic "Domain n" labels. Weights are unchanged. */
const COVER: Record<string, string[]> = {
  'p-cma': ['Financial planning & analysis', 'Performance management', 'Cost management & internal controls'],
  'p-aml': ['AML/CFT frameworks', 'Customer due diligence', 'Monitoring & reporting'],
  'p-hrp': ['Talent acquisition & workforce planning', 'Employee relations & compliance', 'Learning & development'],
  'p-idp': ['Needs analysis & design', 'Development & delivery', 'Evaluation & improvement'],
  'p-fsm': ['Food safety hazards', 'HACCP & controls', 'Hygiene & sanitation'],
  'p-pdp': ['Initiating & planning', 'Executing & monitoring', 'Agile & hybrid delivery'],
};
export const sectionsOf = (p: Product) => p.sections.map((s, i) => ({ name: s.name.startsWith('Domain ') && COVER[p.id] ? COVER[p.id][i] ?? s.name : s.name, weight: s.weight }));
export const isGenericSections = (p: Product) => p.sections.some((s) => s.name.startsWith('Domain '));
/** Published examination version each product currently delivers. Northwind versions are the Milestone 9 records. */
export const VERSION: Record<string, { id: string; v: number; published: string }> = {
  'p-csa-mock': { id: 'EX-NW-01', v: 2, published: '2026-09-14' }, 'p-csa-bundle': { id: 'EX-NW-02', v: 1, published: '2026-10-20' },
  'p-cma': { id: 'EX-HF-03', v: 2, published: '2026-10-01' }, 'p-aml': { id: 'EX-HF-07', v: 1, published: '2026-12-12' },
  'p-hrp': { id: 'EX-LL-02', v: 1, published: '2026-09-01' }, 'p-idp': { id: 'EX-LL-05', v: 1, published: '2026-11-15' }, 'p-fsm': { id: 'EX-LL-09', v: 1, published: '2026-12-16' },
};
export const versionOf = (pid: string) => VERSION[pid] ?? { id: `EX-${pid.slice(2, 6).toUpperCase()}-01`, v: 1, published: productOf(pid).added };
export const EVAL: Record<Product['type'], string> = {
  'Mock examination': 'Percentage score: each section’s percentage × its published weight. Pass mark applies.',
  'Practice bundle': 'Percentage score per simulation, weighted by section. Pass mark applies to each simulation.',
  'Readiness assessment': 'Percentage score weighted by section, reported with a readiness band. Pass mark applies.',
  'Question set': 'Untimed practice. Percentage correct only — no pass mark.',
};
/** Vendor answer-review settings (Milestone 9 evaluation configuration). */
export type ReviewPolicy = { mode: 'after-submit' | 'after-final' | 'none'; duringAccessOnly: boolean; restricted: number; label: string };
export const REVIEW: Record<string, ReviewPolicy> = {
  'p-cma': { mode: 'after-submit', duringAccessOnly: true, restricted: 2, label: 'Answers and explanations after each submitted attempt, while access is valid. Secure scenario items are never shown.' },
  'p-hrp': { mode: 'after-submit', duringAccessOnly: true, restricted: 0, label: 'Answers and explanations after each submitted attempt, while access is valid.' },
  'p-idp': { mode: 'after-final', duringAccessOnly: true, restricted: 0, label: 'Answer review opens after your final attempt (readiness assessment setting). Domain feedback is shown after every attempt.' },
  'p-fsm': { mode: 'after-submit', duringAccessOnly: true, restricted: 0, label: 'Instant explanations after each practice session.' },
};
export const reviewOf = (pid: string): ReviewPolicy => REVIEW[pid] ?? { mode: 'after-submit', duringAccessOnly: true, restricted: 0, label: 'Explanations unlock after submission.' };
export const RECENT = ['p-fsm', 'p-asp', 'p-aml', 'p-pccn', 'p-ees'];

/* ---------------- accounts (one global identity per person) ---------------- */
export type CandidateId = 'amara' | 'farah';
const FARAH: GUser = { id: 'USR-10240', first: 'Farah', last: 'Siddiqui', email: 'farah.siddiqui@example.com', country: 'Bangladesh', status: 'Active', mfa: false, since: '2026-12-17' };
export const CANDIDATES: Record<CandidateId, { user: GUser; display: string; title: string; org: string; industry: string; level: string; tz: string; phone: string; interests: string[]; plan: PlanId; streak: number; goal: string }> = {
  amara: { user: GLOBAL_USERS.find((u) => u.id === 'USR-10004')!, display: 'Amara', title: 'Learning & assessment specialist', org: 'Northwind Certification Co.', industry: 'Information Technology', level: 'Mid-career', tz: 'Africa/Lagos (UTC+01:00)', phone: '+234 80• ••• ••21', interests: ['Management accounting', 'Instructional design', 'Compliance'], plan: 'plus', streak: 6, goal: 'Reach 75% on the Management Accountant Part 1 mock by 15 Jan 2027' },
  farah: { user: FARAH, display: 'Farah', title: '', org: '', industry: '', level: '', tz: 'Asia/Dhaka (UTC+06:00)', phone: '', interests: [], plan: 'free', streak: 0, goal: '' },
};
/** Vendor memberships come from the Milestone 7 organization records for the same global user. */
export const vendorWorkspacesOf = (userId: string) => MEMBERS0.filter((m) => m.userId === userId && m.status === 'Active').map((m) => ({ orgId: m.orgId, org: ORGS0.find((o) => o.id === m.orgId)?.name ?? m.orgId, role: m.roleId, title: m.title }));

/* ---------------- subscription ---------------- */
export type PlanId = 'free' | 'plus' | 'pro';
export const PLANS: { id: PlanId; name: string; price: number; blurb: string; benefits: string[]; allowance: number; limits: [string, string][] }[] = [
  { id: 'free', name: 'Free', price: 0, blurb: 'Buy individual exams as you need them.', allowance: 0, benefits: ['Buy individual mock exams', 'Results and readiness reports', 'Basic study planner'], limits: [['Study planner sessions', '10 per month'], ['Performance history', 'Last 90 days'], ['Included question sets', 'None']] },
  { id: 'plus', name: 'Practice Plus', price: 9, blurb: 'More insight and one included practice set a month.', allowance: 1, benefits: ['Everything in Free', 'Full performance history and attempt comparison', 'Unlimited study sessions and reminders', '1 participating question set per month'], limits: [['Study planner sessions', 'Unlimited'], ['Performance history', 'Full'], ['Included question sets', '1 per month']] },
  { id: 'pro', name: 'Practice Pro', price: 19, blurb: 'For candidates preparing for several certifications.', allowance: 3, benefits: ['Everything in Plus', '3 participating question sets per month', 'Printable readiness reports', 'Priority support'], limits: [['Study planner sessions', 'Unlimited'], ['Performance history', 'Full'], ['Included question sets', '3 per month']] },
];
export const SUBSCRIPTION = { plan: 'plus' as PlanId, status: 'Active', since: '2026-11-01', renews: '2027-01-01', used: 1, method: 'Card ending •• 42 (held by the payment provider)' };

/* ---------------- entitlements, attempts, orders ---------------- */
export type Source = 'Purchase' | 'Subscription' | 'Vendor access code' | 'Organization';
export type Attempt = { id: string; n: number; started: string; submitted?: string; minutes: number; answered: number; correct: number[]; status: 'Submitted' | 'In progress'; /** Set by the exam environment (M13) while a submitted attempt awaits manual review or is held. */ review?: 'pending' | 'failed' };
export type Entitlement = { id: string; productId: string; orderId?: string; source: Source; /** Set when an organization assigned this entitlement (Milestone 14): the employer's name, assignment and deadline. */ org?: { name: string; assignment: string; deadline: string; instructions?: string }; purchased: string; expires: string; version: { id: string; v: number }; attempts: number; history: Attempt[]; lastAccess: string; scheduled?: { date: string; from: string; to: string } };
export type OrderLine = { productId: string; qty: number; price: number };
export type Order = { id: string; at: string; lines: OrderLine[]; subtotal: number; discount: number; discountNote?: string; tax: number; taxNote: string; total: number; status: 'Paid' | 'Free' | 'Refunded' | 'Pending' | 'Failed'; method: string; ref: string; invoice?: string };

/** Section question counts: largest-remainder split of the question total by published weight. */
export function sectionCounts(p: Product) {
  const sec = sectionsOf(p); const raw = sec.map((s) => (p.questions * s.weight) / 100); const base = raw.map(Math.floor);
  let left = p.questions - base.reduce((a, b) => a + b, 0);
  raw.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f).forEach(({ i }) => { if (left > 0) { base[i]++; left--; } });
  return base;
}
const A = (id: string, n: number, started: string, minutes: number, correct: number[], answered: number, submitted?: string): Attempt => ({ id, n, started, submitted, minutes, correct, answered, status: submitted ? 'Submitted' : 'In progress' });
export const ENTITLEMENTS0: Record<CandidateId, Entitlement[]> = {
  amara: [
    { id: 'ENT-30418', productId: 'p-cma', orderId: 'ORD-C-610051', source: 'Purchase', purchased: '2026-10-05', expires: '2027-01-03', version: { id: 'EX-HF-03', v: 2 }, attempts: 3, lastAccess: '2026-12-16T19:40',
      history: [A('ATT-71102', 1, '2026-10-19T09:02', 221, [22, 21, 15], 96, '2026-10-19T12:43'), A('ATT-71877', 2, '2026-11-23T18:10', 209, [28, 24, 17], 99, '2026-11-23T21:39')] },
    { id: 'ENT-30642', productId: 'p-aml', orderId: 'ORD-C-612131', source: 'Purchase', purchased: '2026-12-13', expires: '2027-03-13', version: { id: 'EX-HF-07', v: 1 }, attempts: 3, lastAccess: '2026-12-13T20:15', history: [], scheduled: { date: '2026-12-22', from: '09:00', to: '21:00' } },
    { id: 'ENT-30107', productId: 'p-hrp', orderId: 'ORD-C-609031', source: 'Purchase', purchased: '2026-09-03', expires: '2026-12-02', version: { id: 'EX-LL-02', v: 1 }, attempts: 3, lastAccess: '2026-10-28T21:05',
      history: [A('ATT-70655', 1, '2026-10-28T18:20', 158, [31, 27, 18], 112, '2026-10-28T20:58')] },
    { id: 'ENT-30533', productId: 'p-idp', orderId: 'ORD-C-611161', source: 'Vendor access code', purchased: '2026-11-16', expires: '2027-02-14', version: { id: 'EX-LL-05', v: 1 }, attempts: 3, lastAccess: '2026-12-17T20:41',
      history: [A('ATT-71950', 1, '2026-11-30T19:00', 84, [20, 16, 14], 70, '2026-11-30T20:24'), A('ATT-72311', 2, '2026-12-17T20:00', 41, [], 34)] },
    { id: 'ENT-30690', productId: 'p-fsm', source: 'Subscription', purchased: '2026-12-01', expires: '2027-01-01', version: { id: 'EX-LL-09', v: 1 }, attempts: 3, lastAccess: '2026-12-14T07:30',
      history: [A('ATT-72104', 1, '2026-12-14T06:45', 44, [72, 66, 43], 250, '2026-12-14T07:29')] },
  ],
  farah: [],
};
export const ORDERS0: Record<CandidateId, Order[]> = {
  amara: [
    { id: 'ORD-C-612131', at: '2026-12-13T20:11', lines: [{ productId: 'p-aml', qty: 1, price: 36 }], subtotal: 36, discount: 3.6, discountNote: 'SAMPLE10 coupon', tax: 0, taxNote: 'No tax applies (Nigeria)', total: 32.4, status: 'Paid', method: 'Card •• 42', ref: 'PAY-8F2K-1131', invoice: 'INV-C-2026-0412' },
    { id: 'ORD-C-611161', at: '2026-11-16T10:02', lines: [{ productId: 'p-idp', qty: 1, price: 25 }], subtotal: 25, discount: 25, discountNote: 'Lumen workshop access code (vendor-issued)', tax: 0, taxNote: 'No tax applies (Nigeria)', total: 0, status: 'Free', method: 'Vendor access code', ref: '—', invoice: 'INV-C-2026-0377' },
    { id: 'ORD-C-610051', at: '2026-10-05T08:47', lines: [{ productId: 'p-cma', qty: 1, price: 42 }], subtotal: 42, discount: 0, tax: 0, taxNote: 'No tax applies (Nigeria)', total: 42, status: 'Paid', method: 'Card •• 42', ref: 'PAY-3Q9D-0005', invoice: 'INV-C-2026-0298' },
    { id: 'ORD-C-609031', at: '2026-09-03T21:30', lines: [{ productId: 'p-hrp', qty: 1, price: 32 }], subtotal: 32, discount: 0, tax: 0, taxNote: 'No tax applies (Nigeria)', total: 32, status: 'Paid', method: 'Digital wallet', ref: 'PAY-7M1C-0903', invoice: 'INV-C-2026-0231' },
    { id: 'ORD-C-608220', at: '2026-08-22T14:05', lines: [{ productId: 'p-cma', qty: 1, price: 42 }], subtotal: 42, discount: 0, tax: 0, taxNote: 'No tax applies (Nigeria)', total: 42, status: 'Refunded', method: 'Card •• 42', ref: 'PAY-2B6H-0822', invoice: 'INV-C-2026-0197' },
  ],
  farah: [],
};
export const SUB_INVOICES: Record<CandidateId, { id: string; at: string; amount: number; period: string; status: 'Paid' }[]> = {
  amara: [{ id: 'INV-S-2026-1201', at: '2026-12-01', amount: 9, period: 'Dec 2026', status: 'Paid' }, { id: 'INV-S-2026-1101', at: '2026-11-01', amount: 9, period: 'Nov 2026', status: 'Paid' }],
  farah: [],
};
export const REFUND_NOTE: Record<string, string> = { 'ORD-C-608220': 'Duplicate purchase — refunded by VCS on 24 Aug 2026 before any attempt. Access was removed.' };

/* ---------------- scoring ---------------- */
export const STRONG = 75, MODERATE = 60;
export const band = (pct: number) => (pct >= STRONG ? 'Strong' : pct >= MODERATE ? 'Moderate' : 'Needs improvement');
export function scoreOf(p: Product, a: Attempt) {
  const counts = sectionCounts(p); const sec = sectionsOf(p);
  if (a.status !== 'Submitted' || a.review) return null;
  const domains = sec.map((s, i) => ({ name: s.name, weight: s.weight, total: counts[i], correct: a.correct[i], pct: r1((a.correct[i] / counts[i]) * 100) }));
  const pct = r1(domains.reduce((x, d) => x + (d.pct * d.weight) / 100, 0));
  const correct = a.correct.reduce((x, y) => x + y, 0);
  const pass = p.passMark != null && p.type !== 'Question set' ? pct >= p.passMark : null;
  return { domains, pct, correct, incorrect: a.answered - correct, unanswered: p.questions - a.answered, pass };
}
export type EStatus = 'Not started' | 'In progress' | 'Completed' | 'Expired';
export function statusOf(e: Entitlement): EStatus {
  if (e.expires < TODAY) return 'Expired';
  if (e.history.some((a) => a.status === 'In progress')) return 'In progress';
  return e.history.length ? 'Completed' : 'Not started';
}
export const usedOf = (e: Entitlement) => e.history.length;
export const leftOf = (e: Entitlement) => Math.max(0, e.attempts - e.history.length);
/** Indicative readiness: 60% latest submitted score + 40% mean of earlier submitted scores (latest only if just one). */
export function readinessOf(p: Product, e: Entitlement) {
  const s = e.history.map((a) => scoreOf(p, a)).filter(Boolean) as NonNullable<ReturnType<typeof scoreOf>>[];
  if (!s.length || p.type === 'Question set') return null;
  const last = s[s.length - 1].pct; const prev = s.slice(0, -1);
  const v = prev.length ? r1(0.6 * last + 0.4 * (prev.reduce((a, x) => a + x.pct, 0) / prev.length)) : last;
  return { value: v, label: v >= 80 ? 'Well prepared' : v >= 70 ? 'Approaching target' : v >= 60 ? 'Developing' : 'Early stage' };
}
export const READINESS_DISCLAIMER = 'This readiness estimate is based on your performance in VCS mock examinations. It is an indicative practice assessment and does not guarantee passing an official certification examination.';

/* ---------------- question review samples (original practice items) ---------------- */
export type QItem = { n: number; domain: number; text: string; options: string[]; answer: number; response: number | null; explanation: string; restricted?: boolean };
export const QUESTIONS: Record<string, QItem[]> = {
  'p-cma': [
    { n: 3, domain: 0, text: 'A company prepares a flexible budget. Which statement best describes it?', options: ['A budget fixed at the start of the year', 'A budget adjusted to the actual level of activity', 'A budget prepared only for capital projects', 'A budget that excludes variable costs'], answer: 1, response: 1, explanation: 'A flexible budget restates planned costs at the actual activity level, so variances compare like with like.' },
    { n: 17, domain: 0, text: 'Which forecasting approach relies mainly on past sales patterns?', options: ['Delphi method', 'Time-series analysis', 'Market survey', 'Zero-based budgeting'], answer: 1, response: 2, explanation: 'Time-series analysis projects future values from historical patterns such as trend and seasonality.' },
    { n: 41, domain: 1, text: 'A favourable sales volume variance indicates that…', options: ['Selling prices were higher than planned', 'More units were sold than budgeted', 'Costs were lower than budgeted', 'Inventory levels increased'], answer: 1, response: 1, explanation: 'Volume variances isolate the effect of selling more or fewer units than planned at the standard margin.' },
    { n: 52, domain: 1, text: 'Return on investment is calculated as…', options: ['Operating profit ÷ capital employed', 'Revenue ÷ total assets', 'Net profit ÷ revenue', 'Cash flow ÷ debt'], answer: 0, response: null, explanation: 'ROI relates the profit a division generates to the capital it uses.' },
    { n: 66, domain: 2, text: 'Scenario item — secure content', options: [], answer: 0, response: 0, explanation: '', restricted: true },
    { n: 78, domain: 2, text: 'Which control best prevents one employee from both approving and paying invoices?', options: ['Physical controls', 'Segregation of duties', 'Budgetary control', 'Internal audit sampling'], answer: 1, response: 1, explanation: 'Segregation of duties splits incompatible tasks so no single person controls a whole transaction.' },
    { n: 91, domain: 2, text: 'Scenario item — secure content', options: [], answer: 0, response: 2, explanation: '', restricted: true },
  ],
  'p-hrp': [
    { n: 8, domain: 0, text: 'Which method forecasts future staffing needs from expected workload?', options: ['Ratio analysis', 'Exit interviews', 'Job rotation', 'Benchmarking pay'], answer: 0, response: 0, explanation: 'Ratio analysis links staffing to a driver such as sales volume or caseload.' },
  ],
  'p-idp': [
    { n: 5, domain: 0, text: 'What is the first step of a needs analysis?', options: ['Choose a delivery platform', 'Identify the performance gap', 'Write assessment items', 'Schedule sessions'], answer: 1, response: 1, explanation: 'A needs analysis starts by defining the gap between current and desired performance.' },
  ],
  'p-fsm': [
    { n: 12, domain: 0, text: 'Which temperature range is commonly described as the “danger zone” for bacterial growth?', options: ['0–4 °C', '5–60 °C', '65–75 °C', 'Below −18 °C'], answer: 1, response: 1, explanation: 'Most food-safety guidance treats roughly 5–60 °C as the range where bacteria multiply fastest.' },
    { n: 47, domain: 1, text: 'In HACCP, a critical limit is…', options: ['A cleaning schedule', 'The maximum or minimum value that must be met at a control point', 'A list of suppliers', 'An annual audit'], answer: 1, response: 3, explanation: 'Critical limits separate acceptable from unacceptable at each critical control point.' },
    { n: 203, domain: 2, text: 'Why should hand-wash basins be used only for hand washing?', options: ['To save water', 'To prevent cross-contamination with food or equipment', 'Because they are smaller', 'To reduce soap use'], answer: 1, response: 1, explanation: 'Dedicated basins stop food residue and pathogens moving between hands, food and equipment.' },
  ],
};

/* ---------------- reviews (Milestone 2 rating summaries; reviewer names shortened for privacy) ---------------- */
export const REVIEWS: Record<string, { dist: number[]; items: { by: string; at: string; stars: number; text: string; attempts: number }[] }> = {
  'p-csa-mock': { dist: [79, 34, 10, 3, 2], items: [{ by: 'Rahul K.', at: '2026-12-02', stars: 5, text: 'Scenario questions felt realistic and the domain report showed exactly where to revise.', attempts: 2 }, { by: 'Claire D.', at: '2026-11-21', stars: 4, text: 'Good coverage of identity topics. I’d like more drag-and-drop items.', attempts: 3 }, { by: 'Tunde A.', at: '2026-10-30', stars: 5, text: 'Explanations were clear. Timing matched what I expected.', attempts: 1 }] },
  'p-pdp': { dist: [47, 26, 9, 3, 1], items: [{ by: 'María G.', at: '2026-12-05', stars: 5, text: 'Long but worth it — the agile section was the most useful.', attempts: 2 }, { by: 'Sam P.', at: '2026-11-09', stars: 4, text: 'Solid practice. Some questions were wordy.', attempts: 1 }] },
};

/* ---------------- study planner ---------------- */
export type Session = { id: string; title: string; productId: string | ''; domain: string; date: string; start: string; minutes: number; notes: string; reminder: string; done: boolean; actual?: number };
export const SESSIONS0: Record<CandidateId, Session[]> = {
  amara: [
    { id: 'SS-501', title: 'Variance analysis drill', productId: 'p-cma', domain: 'Performance management', date: '2026-12-14', start: '07:00', minutes: 60, notes: 'Redo sales volume and mix variances.', reminder: '30 min before', done: true, actual: 55 },
    { id: 'SS-502', title: 'Food safety practice set', productId: 'p-fsm', domain: 'HACCP & controls', date: '2026-12-14', start: '06:45', minutes: 45, notes: '', reminder: 'None', done: true, actual: 44 },
    { id: 'SS-503', title: 'Internal controls revision', productId: 'p-cma', domain: 'Cost management & internal controls', date: '2026-12-16', start: '19:00', minutes: 90, notes: 'Focus on segregation of duties examples.', reminder: '1 hour before', done: true, actual: 80 },
    { id: 'SS-504', title: 'Instructional design — evaluation models', productId: 'p-idp', domain: 'Evaluation & improvement', date: '2026-12-18', start: '19:30', minutes: 60, notes: 'Kirkpatrick levels and when to use each.', reminder: '30 min before', done: false },
    { id: 'SS-505', title: 'Forecasting methods', productId: 'p-cma', domain: 'Financial planning & analysis', date: '2026-12-19', start: '07:00', minutes: 60, notes: '', reminder: '30 min before', done: false },
    { id: 'SS-506', title: 'AML frameworks overview', productId: 'p-aml', domain: 'AML/CFT frameworks', date: '2026-12-20', start: '10:00', minutes: 90, notes: 'Read the risk-based approach summary before the scheduled mock.', reminder: '1 day before', done: false },
    { id: 'SS-507', title: 'Customer due diligence cases', productId: 'p-aml', domain: 'Customer due diligence', date: '2026-12-21', start: '18:00', minutes: 60, notes: '', reminder: '30 min before', done: false },
    { id: 'SS-508', title: 'Full mock — Management Accountant (attempt 3)', productId: 'p-cma', domain: 'All sections', date: '2026-12-27', start: '09:00', minutes: 240, notes: 'Final attempt before access ends on 03 Jan.', reminder: '1 day before', done: false },
    { id: 'SS-509', title: 'Budgeting techniques recap', productId: 'p-cma', domain: 'Financial planning & analysis', date: '2026-12-09', start: '07:00', minutes: 60, notes: '', reminder: 'None', done: true, actual: 60 },
    { id: 'SS-510', title: 'ROI and residual income', productId: 'p-cma', domain: 'Performance management', date: '2026-12-11', start: '19:00', minutes: 45, notes: '', reminder: 'None', done: false },
  ],
  farah: [],
};
export type Goal = { examId: string; date: string; hours: number; target: number; domains: string[] };
export const GOAL0: Record<CandidateId, Goal | null> = { amara: { examId: 'p-cma', date: '2027-01-15', hours: 6, target: 75, domains: ['Cost management & internal controls', 'Financial planning & analysis'] }, farah: null };
export const CERT_GOALS0: Record<CandidateId, { certs: string[]; date: string; vendors: string[]; priorities: string; career: string }> = {
  amara: { certs: ['c-cma', 'c-idp'], date: '2027-02-20', vendors: ['v-harbor', 'v-lumen'], priorities: 'Cost management and controls; evaluation models', career: 'Move into a finance-focused assessment design role within two years.' },
  farah: { certs: [], date: '', vendors: [], priorities: '', career: '' },
};
export const WISHLIST0: Record<CandidateId, { productId: string; added: string }[]> = { amara: [{ productId: 'p-pdp', added: '2026-12-10' }, { productId: 'p-pccn', added: '2026-12-11' }, { productId: 'p-asp', added: '2026-12-15' }], farah: [] };

/* ---------------- notifications, security, support ---------------- */
export const NOTIF_PREFS0 = [
  { key: 'exam', label: 'Exam reminders', desc: 'Scheduled mock exams and expiring access', email: true, inApp: true },
  { key: 'study', label: 'Study session reminders', desc: 'Before planned study sessions', email: false, inApp: true },
  { key: 'purchase', label: 'Purchase confirmations', desc: 'Orders, receipts and refunds', email: true, inApp: true, locked: true },
  { key: 'results', label: 'Result notifications', desc: 'When a result or report is ready', email: true, inApp: true },
  { key: 'sub', label: 'Subscription notifications', desc: 'Renewals and plan changes', email: true, inApp: true },
  { key: 'reco', label: 'Product recommendations', desc: 'Exams that match your goals', email: false, inApp: true },
  { key: 'news', label: 'Platform announcements', desc: 'New features and policy updates', email: false, inApp: false },
];
export const SESSIONS_SEC = [
  { id: 's1', device: 'Chrome on Windows', where: 'Lagos, Nigeria', last: 'Active now', current: true },
  { id: 's2', device: 'VCS on Android phone', where: 'Lagos, Nigeria', last: '17 Dec 2026 · 20:41', current: false },
  { id: 's3', device: 'Safari on iPad', where: 'Abuja, Nigeria', last: '02 Dec 2026 · 08:15', current: false },
];
export const LOGINS = [
  { at: '2026-12-18T08:02', device: 'Chrome on Windows', where: 'Lagos, Nigeria', result: 'Success (2-step)' },
  { at: '2026-12-17T19:58', device: 'VCS on Android phone', where: 'Lagos, Nigeria', result: 'Success (trusted device)' },
  { at: '2026-12-11T06:40', device: 'Unknown browser', where: 'Accra, Ghana', result: 'Blocked — wrong password ×3' },
  { at: '2026-12-02T08:13', device: 'Safari on iPad', where: 'Abuja, Nigeria', result: 'Success (2-step)' },
];
export type Ticket = { id: string; subject: string; category: string; related: string; status: 'Open' | 'Awaiting your reply' | 'Resolved'; opened: string; updated: string; desc: string };
export const TICKETS0: Record<CandidateId, Ticket[]> = {
  amara: [
    { id: 'SUP-48213', subject: 'Duplicate charge for Management Accountant mock', category: 'Purchases & refunds', related: 'ORD-C-608220', status: 'Resolved', opened: '2026-08-22', updated: '2026-08-24', desc: 'I was charged twice for the same product.' },
    { id: 'SUP-49702', subject: 'Attempt 2 timer paused after network drop', category: 'Taking an exam', related: 'ENT-30533 · ATT-72311', status: 'Awaiting your reply', opened: '2026-12-17', updated: '2026-12-18', desc: 'My connection dropped during attempt 2 — will my answers be kept?' },
  ],
  farah: [],
};
export const FAQ = [
  { cat: 'Exams', q: 'Is a VCS mock exam the official certification exam?', a: 'No. VCS products are independent practice exams created by vendors on the marketplace. They don’t award certifications, and practice results don’t guarantee an official result.' },
  { cat: 'Exams', q: 'What happens if my connection drops during an attempt?', a: 'Answers are saved as you go. Reopen the exam from My Exams to continue while the attempt time remains.' },
  { cat: 'Exams', q: 'Why can’t I see the answers for some questions?', a: 'Each vendor decides when answers and explanations are shown. Some secure items are never shown.' },
  { cat: 'Purchases', q: 'How long does access last?', a: 'Each product shows its access period and number of attempts. Access starts on the purchase date.' },
  { cat: 'Purchases', q: 'Can I get a refund?', a: 'Refunds are reviewed by VCS. Requests are usually accepted within 14 days if no attempt has been started. Vendor-specific terms are shown on each product.' },
  { cat: 'Subscription', q: 'Do I need a subscription to buy exams?', a: 'No. You can buy any exam individually. A subscription adds analytics and, on some plans, included practice sets.' },
];
export const EMPTY_NOTIFS = [] as { id: number; icon: string; tone: string; title: string; time: string; unread: boolean }[];
export const vendorOfProduct = (pid: string) => vendorOf(productOf(pid).vendorId);
export const PRICES_NOTE = 'Prices are set by vendors in USD.';
export { TAXONOMY as TAX };
